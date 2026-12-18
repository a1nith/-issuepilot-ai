import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import {
  CONFIDENCE_LEVELS,
  ConfidenceLevel,
  GitHubIssue,
  GitHubLabel,
  ISSUE_CATEGORIES,
  ISSUE_PRIORITIES,
  IssueCategory,
  IssuePriority,
  TriageErrorCode,
  TriageResult,
} from './src/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const MAX_ISSUES = 30;
const OWNER_REPO_SEGMENT_REGEX = /^[a-zA-Z0-9._-]+$/;

const app = express();
app.use(express.json({ limit: '2mb' }));

function parseGitHubRepoInput(rawInput: unknown): { owner: string; repo: string } | null {
  if (typeof rawInput !== 'string') return null;
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 300) return null;

  let owner = '';
  let repo = '';

  if (trimmed.includes('://') || trimmed.toLowerCase().startsWith('github.com/')) {
    const normalized = trimmed.includes('://') ? trimmed : `https://${trimmed}`;
    let parsed: URL;
    try {
      parsed = new URL(normalized);
    } catch {
      return null;
    }

    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }

    const host = parsed.hostname.toLowerCase();
    if (host !== 'github.com' && host !== 'www.github.com') {
      return null;
    }

    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length < 2) {
      return null;
    }

    owner = parts[0];
    repo = parts[1].replace(/\.git$/i, '');
  } else {
    const parts = trimmed.replace(/^\/+|\/+$/g, '').split('/');
    if (parts.length !== 2) {
      return null;
    }
    owner = parts[0];
    repo = parts[1].replace(/\.git$/i, '');
  }

  if (
    !owner ||
    !repo ||
    owner === '.' ||
    owner === '..' ||
    repo === '.' ||
    repo === '..' ||
    !OWNER_REPO_SEGMENT_REGEX.test(owner) ||
    !OWNER_REPO_SEGMENT_REGEX.test(repo)
  ) {
    return null;
  }

  return { owner, repo };
}

function buildGitHubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'IssuePilot-AI/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  if (process.env.GITHUB_TOKEN && process.env.GITHUB_TOKEN.trim()) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN.trim()}`;
  }

  return headers;
}

function formatRateLimitMessage(headers: Headers): string {
  const remaining = headers.get('x-ratelimit-remaining');
  const resetHeader = headers.get('x-ratelimit-reset');
  if (remaining === '0' && resetHeader) {
    const resetMs = Number(resetHeader) * 1000;
    if (!Number.isNaN(resetMs)) {
      const minutes = Math.max(1, Math.ceil((resetMs - Date.now()) / 60000));
      return `GitHub API rate limit exceeded. Unauthenticated requests are capped per hour; try again in approximately ${minutes} minute${minutes === 1 ? '' : 's'}.`;
    }
  }
  return 'GitHub API rate limit exceeded. Please wait a few minutes before retrying.';
}

function sanitizeGitHubUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' && parsed.hostname.toLowerCase() === 'github.com') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.get('/api/github/issues', async (req: Request, res: Response) => {
  const repoParam = req.query.repo;
  const parsed = parseGitHubRepoInput(repoParam);

  if (!parsed) {
    res.status(400).json({
      error:
        'Invalid GitHub repository URL. Enter a public repository like https://github.com/owner/repo or owner/repo.',
    });
    return;
  }

  const { owner, repo } = parsed;
  const headers = buildGitHubHeaders();

  try {
    const repoUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
    const repoResponse = await fetch(repoUrl, {
      headers,
      signal: AbortSignal.timeout(12000),
    });

    if (repoResponse.status === 404) {
      res.status(404).json({
        error: `Repository "${owner}/${repo}" was not found or is private. Only public GitHub repositories can be analysed.`,
      });
      return;
    }

    if (repoResponse.status === 403 || repoResponse.status === 429) {
      const remaining = repoResponse.headers.get('x-ratelimit-remaining');
      if (remaining === '0' || repoResponse.status === 429) {
        res.status(429).json({ error: formatRateLimitMessage(repoResponse.headers) });
        return;
      }
      res.status(403).json({
        error: `Access denied when reading "${owner}/${repo}" from GitHub.`,
      });
      return;
    }

    if (!repoResponse.ok) {
      res.status(502).json({
        error: `GitHub API returned status ${repoResponse.status} while checking the repository.`,
      });
      return;
    }

    const repoData = (await repoResponse.json()) as {
      full_name?: string;
      description?: string | null;
      html_url?: string;
      stargazers_count?: number;
      open_issues_count?: number;
      private?: boolean;
    };

    if (repoData.private) {
      res.status(403).json({
        error: 'Private repositories are not supported. Please provide a public GitHub repository.',
      });
      return;
    }

    // Fetch open issues (excluding pull requests). GitHub's /issues endpoint includes PRs,
    // so we request 100 items per page and collect up to 30 real issues (max 3 pages).
    const collectedIssues: GitHubIssue[] = [];
    let excludedPullRequests = 0;

    for (let page = 1; page <= 3 && collectedIssues.length < MAX_ISSUES; page++) {
      const issuesUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues?state=open&per_page=100&page=${page}&sort=created&direction=desc`;
      const issuesResponse = await fetch(issuesUrl, {
        headers,
        signal: AbortSignal.timeout(15000),
      });

      if (issuesResponse.status === 403 || issuesResponse.status === 429) {
        res.status(429).json({ error: formatRateLimitMessage(issuesResponse.headers) });
        return;
      }

      if (!issuesResponse.ok) {
        res.status(502).json({
          error: `GitHub API returned status ${issuesResponse.status} while fetching issues.`,
        });
        return;
      }

      const rawItems = (await issuesResponse.json()) as Array<{
        id: number;
        number: number;
        title?: string;
        body?: string | null;
        html_url?: string;
        state?: string;
        created_at?: string;
        updated_at?: string;
        comments?: number;
        user?: { login?: string } | null;
        labels?: Array<string | { name?: string; color?: string; description?: string | null }>;
        pull_request?: unknown;
      }>;

      if (!Array.isArray(rawItems) || rawItems.length === 0) {
        break;
      }

      for (const item of rawItems) {
        if (item.pull_request) {
          excludedPullRequests += 1;
          continue;
        }
        if (collectedIssues.length >= MAX_ISSUES) {
          break;
        }

        const normalizedLabels: GitHubLabel[] = Array.isArray(item.labels)
          ? item.labels
              .map((lbl) => {
                if (typeof lbl === 'string') {
                  return { name: lbl, color: '64748b', description: null };
                }
                return {
                  name: typeof lbl.name === 'string' ? lbl.name : '',
                  color: typeof lbl.color === 'string' ? lbl.color : '64748b',
                  description: typeof lbl.description === 'string' ? lbl.description : null,
                };
              })
              .filter((lbl) => lbl.name.length > 0)
          : [];

        const safeUrl = sanitizeGitHubUrl(item.html_url);
        if (!safeUrl) continue;

        collectedIssues.push({
          id: Number(item.id),
          number: Number(item.number),
          title: typeof item.title === 'string' ? item.title : '(Untitled issue)',
          body: typeof item.body === 'string' ? item.body : '',
          html_url: safeUrl,
          state: typeof item.state === 'string' ? item.state : 'open',
          created_at: typeof item.created_at === 'string' ? item.created_at : '',
          updated_at: typeof item.updated_at === 'string' ? item.updated_at : '',
          comments: typeof item.comments === 'number' ? item.comments : 0,
          author: typeof item.user?.login === 'string' ? item.user.login : 'unknown',
          labels: normalizedLabels,
        });
      }

      if (rawItems.length < 100) {
        break;
      }
    }

    // Fetch existing repository labels so AI can only suggest real repository labels
    let availableLabels: GitHubLabel[] = [];
    try {
      const labelsUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/labels?per_page=100`;
      const labelsResponse = await fetch(labelsUrl, {
        headers,
        signal: AbortSignal.timeout(10000),
      });
      if (labelsResponse.ok) {
        const rawLabels = (await labelsResponse.json()) as Array<{
          name?: string;
          color?: string;
          description?: string | null;
        }>;
        if (Array.isArray(rawLabels)) {
          availableLabels = rawLabels
            .filter((l) => typeof l.name === 'string' && l.name.trim().length > 0)
            .map((l) => ({
              name: l.name!.trim(),
              color: typeof l.color === 'string' ? l.color : '64748b',
              description: typeof l.description === 'string' ? l.description : null,
            }));
        }
      }
    } catch {
      // Non-fatal; fallback to labels observed on issues below
    }

    if (availableLabels.length === 0) {
      const labelMap = new Map<string, GitHubLabel>();
      for (const issue of collectedIssues) {
        for (const lbl of issue.labels) {
          if (!labelMap.has(lbl.name.toLowerCase())) {
            labelMap.set(lbl.name.toLowerCase(), lbl);
          }
        }
      }
      availableLabels = Array.from(labelMap.values());
    }

    res.json({
      repository: {
        owner,
        repo,
        fullName: repoData.full_name || `${owner}/${repo}`,
        description: repoData.description ?? null,
        htmlUrl:
          sanitizeGitHubUrl(repoData.html_url) ||
          `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
        stargazersCount:
          typeof repoData.stargazers_count === 'number' ? repoData.stargazers_count : 0,
        openIssuesCount:
          typeof repoData.open_issues_count === 'number' ? repoData.open_issues_count : 0,
        availableLabels,
      },
      issues: collectedIssues,
      totalRetrieved: collectedIssues.length,
      excludedPullRequests,
    });
  } catch (err) {
    const message =
      err instanceof Error && err.name === 'TimeoutError'
        ? 'Request to GitHub timed out. Please try again.'
        : 'Unable to reach GitHub right now. Please check your connection and try again.';
    res.status(502).json({ error: message });
  }
});

const TRIAGE_SYSTEM_INSTRUCTION = `You are IssuePilot AI, an expert open-source maintainer triage assistant.
Analyse each GitHub issue strictly from its title and description. Never fabricate or invent technical details that are not present in the issue.

1. CATEGORY (choose exactly one):
- Bug: Something isn't functioning correctly (something is broken).
- Feature Request: Request for new functionality (introducing something new).
- Documentation: Problems with documentation (existing docs are incorrect, incomplete, or need improvement).
- Question: General user queries (asking for information or how to do something).
- Enhancement: Improvements to existing functionality (something works but could be improved).
- Other: Anything that doesn't fit the categories above.

Key distinctions:
- Bug vs Enhancement: Bug = something is broken; Enhancement = something works but could be improved.
- Feature Request vs Enhancement: Feature Request = introducing something new; Enhancement = improving something that already exists.
- Question vs Documentation: Question = user asking for info; Documentation = existing docs incorrect, incomplete, or need improvement.

2. PRIORITY (choose exactly one):
Evaluate actual Impact, Scope, Severity, Workaround, and Urgency. Do not react blindly to keywords like "crash" or "urgent", do not assume all users are affected unless supported by evidence, and never assign Critical merely because information is missing.
- Critical: Severe functionality failure affecting essential operations or many users with no workaround.
- High: Major functionality affected, with no reasonable workaround.
- Medium: Limited functionality affected, or a reasonable workaround exists.
- Low: Minor inconvenience, cosmetic issue, or low-impact request.

3. SUMMARY:
Write a concise, neutral 1-2 sentence explanation of what the issue reports based strictly on the text.

4. REASONING:
Briefly explain why the chosen category and priority were assigned. Explicitly distinguish between facts stated in the issue and reasonable inferences, and note any uncertainty.

5. SUGGESTED LABELS:
Select ONLY from the repository's existing labels list provided in the prompt. NEVER invent a label that is not in the repository's existing labels list. If none of the existing repository labels fit, return an empty array [].

6. MISSING INFORMATION:
List specific technical details that are absent from the issue and would help a maintainer investigate (e.g., "Reproduction steps", "Runtime / library version", "Operating system", "Error logs or stack trace", "Expected vs actual behavior"). If the issue already provides comprehensive details, return an empty array or minimal items.

7. CONFIDENCE (choose exactly one):
- High: Title and description provide clear, unambiguous evidence for both category and priority.
- Medium: Category or priority is reasonably clear, though some scope/impact details are unstated.
- Low: Issue is vague, ambiguous, or lacks key details; needs close human review.`;

function normalizeCategory(value: unknown): IssueCategory | null {
  if (typeof value !== 'string') return null;
  const match = ISSUE_CATEGORIES.find((c) => c.toLowerCase() === value.trim().toLowerCase());
  return match ?? null;
}

function normalizePriority(value: unknown): IssuePriority | null {
  if (typeof value !== 'string') return null;
  const match = ISSUE_PRIORITIES.find((p) => p.toLowerCase() === value.trim().toLowerCase());
  return match ?? null;
}

function normalizeConfidence(value: unknown): ConfidenceLevel | null {
  if (typeof value !== 'string') return null;
  const match = CONFIDENCE_LEVELS.find((c) => c.toLowerCase() === value.trim().toLowerCase());
  return match ?? null;
}

let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return geminiClient;
}

function sanitizeApiErrorDetail(raw: string): string {
  const redacted = raw
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/\s+/g, ' ')
    .trim();
  return redacted.slice(0, 420);
}

function extractRetryAfterMs(err: unknown, detail: string): number | undefined {
  const anyErr = err as { headers?: Headers | { get?: (k: string) => string | null } };
  const retryHeader = anyErr?.headers?.get?.('retry-after');
  if (retryHeader) {
    const seconds = Number(retryHeader);
    if (!Number.isNaN(seconds) && seconds > 0) {
      return Math.min(seconds * 1000, 60000);
    }
  }
  const match = detail.match(/retry\s+(?:after|in)\s+(\d+(?:\.\d+)?)\s*s/i);
  if (match) {
    const seconds = Number(match[1]);
    if (!Number.isNaN(seconds) && seconds > 0) {
      return Math.min(Math.ceil(seconds * 1000), 60000);
    }
  }
  return undefined;
}

function classifyGeminiError(err: unknown): {
  statusCode: number;
  errorCode: TriageErrorCode;
  retryable: boolean;
  retryAfterMs?: number;
  error: string;
  apiErrorDetail: string;
} {
  const anyErr = err as {
    statusCode?: number;
    status?: number;
    message?: string;
    body?: string;
    error?: {
      code?: string | number;
      message?: string;
      error?: { message?: string; code?: string | number; status?: string };
    };
  };

  const status = Number(anyErr?.statusCode ?? anyErr?.status ?? 0);
  let extractedMessage =
    anyErr?.error?.error?.message ||
    anyErr?.error?.message ||
    anyErr?.message ||
    'Unknown Gemini API error.';

  if (typeof anyErr?.body === 'string' && anyErr.body.trim().startsWith('{')) {
    try {
      const parsedBody = JSON.parse(anyErr.body) as {
        error?: { message?: string; code?: string | number; status?: string };
      };
      if (parsedBody?.error?.message) {
        extractedMessage = parsedBody.error.message;
      }
    } catch {
      // Keep extractedMessage as-is
    }
  }

  const apiErrorDetail = sanitizeApiErrorDetail(extractedMessage);
  const combined = `${status} ${String(anyErr?.error?.code ?? '')} ${String(anyErr?.error?.error?.status ?? '')} ${apiErrorDetail}`.toLowerCase();

  // 1. Auth / API key errors (non-retryable)
  if (
    status === 401 ||
    status === 403 ||
    combined.includes('api_key_invalid') ||
    combined.includes('api key not valid') ||
    combined.includes('permission_denied') ||
    combined.includes('unauthorized')
  ) {
    return {
      statusCode: 403,
      errorCode: 'auth_error',
      retryable: false,
      error: 'Gemini API authentication failed. Check GEMINI_API_KEY in Settings > Secrets.',
      apiErrorDetail,
    };
  }

  // 2. Distinguish Daily Quota Exhaustion vs Temporary Rate Limit (429 / RESOURCE_EXHAUSTED)
  const isDailyOrHardQuota =
    combined.includes('perday') ||
    combined.includes('requestsperday') ||
    combined.includes('tokensperday') ||
    combined.includes('daily') ||
    combined.includes('limit: 0') ||
    combined.includes('billing') ||
    (combined.includes('exceeded your current quota') && !combined.includes('per minute'));

  const isRateLimit =
    status === 429 ||
    combined.includes('resource_exhausted') ||
    combined.includes('rate limit') ||
    combined.includes('too many requests') ||
    combined.includes('perminute') ||
    combined.includes('per minute') ||
    combined.includes('requestsperminute');

  if (isDailyOrHardQuota) {
    return {
      statusCode: 429,
      errorCode: 'quota_exhausted',
      retryable: false,
      error:
        'Gemini daily API quota is exhausted. Automatic analysis has been stopped to avoid wasted requests.',
      apiErrorDetail,
    };
  }

  if (isRateLimit) {
    const retryAfterMs = extractRetryAfterMs(err, apiErrorDetail);
    return {
      statusCode: 429,
      errorCode: 'rate_limit_temporary',
      retryable: true,
      retryAfterMs,
      error:
        'Temporary Gemini rate limit reached (requests per minute). Eligible for automatic backoff retry.',
      apiErrorDetail,
    };
  }

  // 3. Temporary upstream overload / 503
  if (
    status === 503 ||
    status === 500 ||
    combined.includes('service_unavailable') ||
    combined.includes('unavailable') ||
    combined.includes('high demand') ||
    combined.includes('overloaded')
  ) {
    const retryAfterMs = extractRetryAfterMs(err, apiErrorDetail);
    return {
      statusCode: 503,
      errorCode: 'service_unavailable',
      retryable: true,
      retryAfterMs,
      error:
        'Gemini API is temporarily overloaded (503). Eligible for automatic backoff retry.',
      apiErrorDetail,
    };
  }

  // 4. Other API errors (non-retryable by default)
  return {
    statusCode: status >= 400 && status < 600 ? status : 502,
    errorCode: 'api_error',
    retryable: false,
    error: 'Gemini API returned an error while analysing this issue.',
    apiErrorDetail,
  };
}

app.post('/api/triage', async (req: Request, res: Response) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable AI triage.',
      errorCode: 'auth_error',
      apiErrorDetail: 'Missing GEMINI_API_KEY environment variable on server.',
      retryable: false,
    });
    return;
  }

  const body = req.body as {
    issues?: Array<{
      number?: number;
      title?: string;
      body?: string;
      labels?: string[];
      updated_at?: string;
    }>;
    availableLabels?: string[];
  };

  if (!Array.isArray(body?.issues) || body.issues.length === 0) {
    res.status(400).json({
      error: 'At least one issue is required for triage analysis.',
      errorCode: 'api_error',
      retryable: false,
    });
    return;
  }

  const batch = body.issues.slice(0, 10);
  const availableLabels = Array.isArray(body.availableLabels)
    ? body.availableLabels
        .filter((l): l is string => typeof l === 'string' && l.trim().length > 0)
        .map((l) => l.trim())
    : [];

  const canonicalLabelMap = new Map<string, string>();
  for (const label of availableLabels) {
    canonicalLabelMap.set(label.toLowerCase(), label);
  }

  const updatedAtByNumber = new Map<number, string | undefined>();
  const sanitizedIssues = batch.map((issue) => {
    const num = Number(issue.number);
    updatedAtByNumber.set(
      num,
      typeof issue.updated_at === 'string' ? issue.updated_at : undefined
    );
    return {
      issue_number: num,
      title: typeof issue.title === 'string' ? issue.title.slice(0, 500) : '',
      description:
        typeof issue.body === 'string' && issue.body.trim().length > 0
          ? issue.body.slice(0, 3500)
          : '(No description provided by the issue author.)',
      current_labels: Array.isArray(issue.labels)
        ? issue.labels.filter((l): l is string => typeof l === 'string').slice(0, 20)
        : [],
    };
  });

  const promptPayload = {
    repository_existing_labels: availableLabels,
    issues_to_analyse: sanitizedIssues,
  };

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction: TRIAGE_SYSTEM_INSTRUCTION,
      input: `Analyse every issue in the JSON payload below and return one structured analysis object per issue_number.\n\n${JSON.stringify(promptPayload)}`,
      store: false,
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            analyses: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  issue_number: {
                    type: 'integer',
                    description: 'The exact issue_number from the input.',
                  },
                  category: {
                    type: 'string',
                    enum: ISSUE_CATEGORIES,
                    description:
                      'Exactly one of: Bug, Feature Request, Documentation, Question, Enhancement, Other.',
                  },
                  priority: {
                    type: 'string',
                    enum: ISSUE_PRIORITIES,
                    description: 'Exactly one of: Critical, High, Medium, Low.',
                  },
                  summary: {
                    type: 'string',
                    description: 'Concise 1-2 sentence explanation of the issue.',
                  },
                  reasoning: {
                    type: 'string',
                    description:
                      'Explanation for the category and priority, distinguishing stated facts from inferences.',
                  },
                  suggested_labels: {
                    type: 'array',
                    items: { type: 'string' },
                    description:
                      'Subset of repository_existing_labels that apply. Never invent new labels.',
                  },
                  missing_information: {
                    type: 'array',
                    items: { type: 'string' },
                    description:
                      'Specific details missing from the issue that would help investigation.',
                  },
                  confidence: {
                    type: 'string',
                    enum: CONFIDENCE_LEVELS,
                    description: 'Qualitative estimate: High, Medium, or Low.',
                  },
                },
                required: [
                  'issue_number',
                  'category',
                  'priority',
                  'summary',
                  'reasoning',
                  'suggested_labels',
                  'missing_information',
                  'confidence',
                ],
              },
            },
          },
          required: ['analyses'],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({
        error: 'Gemini returned an empty response for this issue.',
        errorCode: 'invalid_response',
        apiErrorDetail: 'Empty interaction.output_text received from Gemini.',
        retryable: true,
      });
      return;
    }

    let parsedJson: { analyses?: Array<Record<string, unknown>> };
    try {
      parsedJson = JSON.parse(rawText) as {
        analyses?: Array<Record<string, unknown>>;
      };
    } catch {
      res.status(502).json({
        error: 'Gemini returned malformed JSON that failed schema validation.',
        errorCode: 'invalid_response',
        apiErrorDetail: sanitizeApiErrorDetail(rawText),
        retryable: true,
      });
      return;
    }

    if (!parsedJson || !Array.isArray(parsedJson.analyses)) {
      res.status(502).json({
        error: 'Gemini response did not match the expected JSON structure.',
        errorCode: 'invalid_response',
        apiErrorDetail: 'Missing analyses array in JSON payload.',
        retryable: true,
      });
      return;
    }

    const resultByNumber = new Map<number, TriageResult>();

    for (const item of parsedJson.analyses) {
      const issueNumber = Number(item.issue_number);
      const category = normalizeCategory(item.category);
      const priority = normalizePriority(item.priority);
      const confidence = normalizeConfidence(item.confidence);
      const summary = typeof item.summary === 'string' ? item.summary.trim() : '';
      const reasoning = typeof item.reasoning === 'string' ? item.reasoning.trim() : '';

      if (
        !Number.isInteger(issueNumber) ||
        !category ||
        !priority ||
        !confidence ||
        !summary ||
        !reasoning
      ) {
        continue;
      }

      const rawSuggested = Array.isArray(item.suggested_labels) ? item.suggested_labels : [];
      const validatedSuggestedLabels = Array.from(
        new Set(
          rawSuggested
            .filter((lbl): lbl is string => typeof lbl === 'string')
            .map((lbl) => canonicalLabelMap.get(lbl.trim().toLowerCase()))
            .filter((lbl): lbl is string => Boolean(lbl))
        )
      );

      const missingInformation = Array.isArray(item.missing_information)
        ? item.missing_information
            .filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
            .map((m) => m.trim())
            .slice(0, 8)
        : [];

      resultByNumber.set(issueNumber, {
        issueNumber,
        category,
        priority,
        summary,
        reasoning,
        suggested_labels: validatedSuggestedLabels,
        missing_information: missingInformation,
        confidence,
        flaggedForReview: confidence !== 'High',
        issueUpdatedAt: updatedAtByNumber.get(issueNumber),
      });
    }

    const results: TriageResult[] = [];
    const errors: Array<{
      issueNumber: number;
      message: string;
      errorCode?: TriageErrorCode;
      apiErrorDetail?: string;
    }> = [];

    for (const inputIssue of sanitizedIssues) {
      const valid = resultByNumber.get(inputIssue.issue_number);
      if (valid) {
        results.push(valid);
      } else {
        errors.push({
          issueNumber: inputIssue.issue_number,
          message: 'AI returned an incomplete or invalid classification for this issue.',
          errorCode: 'invalid_response',
          apiErrorDetail: 'Response failed required enum/field validation.',
        });
      }
    }

    res.json({ results, errors });
  } catch (err) {
    const classified = classifyGeminiError(err);
    res.status(classified.statusCode).json({
      error: classified.error,
      errorCode: classified.errorCode,
      apiErrorDetail: classified.apiErrorDetail,
      retryable: classified.retryable,
      retryAfterMs: classified.retryAfterMs,
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`IssuePilot AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
