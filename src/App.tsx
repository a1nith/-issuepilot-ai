import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnalyticsPanel } from './components/AnalyticsPanel';
import { ClassificationGuideModal } from './components/ClassificationGuideModal';
import { Header } from './components/Header';
import { IssueDetailDrawer } from './components/IssueDetailDrawer';
import { IssueTable, ReviewFilterOption } from './components/IssueTable';
import { RepoSearchBar } from './components/RepoSearchBar';
import {
  GitHubIssue,
  GitHubIssuesResponse,
  HumanReview,
  IssueCategory,
  IssuePriority,
  RepoMetadata,
  TriageApiErrorResponse,
  TriageBatchResponse,
  TriageErrorCode,
  TriageItemState,
} from './types';

const REVIEWS_STORAGE_PREFIX = 'issuepilot_reviews_v1:';
const TRIAGE_STORAGE_PREFIX = 'issuepilot_triage_v1:';
const INTER_REQUEST_DELAY_MS = 1500;
const BASE_BACKOFF_MS = 2500;
const MAX_BACKOFF_ATTEMPTS = 3;

export interface AiBannerState {
  errorCode: TriageErrorCode | 'network_error';
  message: string;
  apiErrorDetail?: string;
  halted: boolean;
}

function loadStoredReviews(repoFullName: string): Record<number, HumanReview> {
  try {
    const raw = localStorage.getItem(
      `${REVIEWS_STORAGE_PREFIX}${repoFullName.toLowerCase()}`
    );
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, HumanReview>;
    const normalized: Record<number, HumanReview> = {};
    for (const [key, val] of Object.entries(parsed)) {
      const num = Number(key);
      if (Number.isInteger(num) && val && typeof val.status === 'string') {
        normalized[num] = val;
      }
    }
    return normalized;
  } catch {
    return {};
  }
}

function persistReviews(repoFullName: string, reviews: Record<number, HumanReview>) {
  try {
    localStorage.setItem(
      `${REVIEWS_STORAGE_PREFIX}${repoFullName.toLowerCase()}`,
      JSON.stringify(reviews)
    );
  } catch {
    // Ignore storage quota errors
  }
}

function loadStoredSuccessfulTriage(
  repoFullName: string,
  fetchedIssues: GitHubIssue[]
): Record<number, TriageItemState> {
  try {
    const raw = localStorage.getItem(
      `${TRIAGE_STORAGE_PREFIX}${repoFullName.toLowerCase()}`
    );
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, TriageItemState>;
    const issueMap = new Map(fetchedIssues.map((i) => [i.number, i]));
    const restored: Record<number, TriageItemState> = {};

    for (const [key, state] of Object.entries(parsed)) {
      const num = Number(key);
      const liveIssue = issueMap.get(num);
      if (!liveIssue || !state || state.status !== 'success' || !state.analysis) {
        continue;
      }
      // Preserve cached success only if the GitHub issue hasn't been updated since analysis
      if (
        !state.analysis.issueUpdatedAt ||
        state.analysis.issueUpdatedAt === liveIssue.updated_at
      ) {
        restored[num] = state;
      }
    }
    return restored;
  } catch {
    return {};
  }
}

function persistSuccessfulTriage(
  repoFullName: string,
  triageByNumber: Record<number, TriageItemState>
) {
  try {
    const successesOnly: Record<number, TriageItemState> = {};
    for (const [key, val] of Object.entries(triageByNumber)) {
      if (val?.status === 'success' && val.analysis) {
        successesOnly[Number(key)] = val;
      }
    }
    localStorage.setItem(
      `${TRIAGE_STORAGE_PREFIX}${repoFullName.toLowerCase()}`,
      JSON.stringify(successesOnly)
    );
  } catch {
    // Ignore storage quota errors
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default function App() {
  const [repoInput, setRepoInput] = useState('https://github.com/vitejs/vite');
  const [repository, setRepository] = useState<RepoMetadata | null>(null);
  const [issues, setIssues] = useState<GitHubIssue[]>([]);
  const [totalRetrieved, setTotalRetrieved] = useState(0);
  const [excludedPullRequests, setExcludedPullRequests] = useState(0);

  const [isFetchingGitHub, setIsFetchingGitHub] = useState(false);
  const [githubError, setGithubError] = useState<string | null>(null);

  const [triageByNumber, setTriageByNumber] = useState<Record<number, TriageItemState>>({});
  const [isAnalysingAI, setIsAnalysingAI] = useState(false);
  const [aiProgress, setAiProgress] = useState({
    completed: 0,
    total: 0,
    statusText: '',
  });
  const [aiBanner, setAiBanner] = useState<AiBannerState | null>(null);

  const [reviewsByNumber, setReviewsByNumber] = useState<Record<number, HumanReview>>({});

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<IssueCategory | 'all'>('all');
  const [priorityFilter, setPriorityFilter] = useState<IssuePriority | 'all'>('all');
  const [reviewFilter, setReviewFilter] = useState<ReviewFilterOption>('all');

  const [selectedIssueNumber, setSelectedIssueNumber] = useState<number | null>(null);
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  const activeRunIdRef = useRef(0);
  const triageStateRef = useRef<Record<number, TriageItemState>>({});
  triageStateRef.current = triageByNumber;

  const analyseSingleIssueWithBackoff = useCallback(
    async (
      issue: GitHubIssue,
      availableLabels: string[],
      runId: number,
      onAttemptStatus: (msg: string) => void
    ): Promise<
      | { ok: true; state: TriageItemState }
      | {
          ok: false;
          state: TriageItemState;
          errorCode: TriageErrorCode | 'network_error';
          haltQueue: boolean;
        }
    > => {
      for (let attempt = 1; attempt <= MAX_BACKOFF_ATTEMPTS; attempt++) {
        if (activeRunIdRef.current !== runId) {
          return {
            ok: false,
            state: { status: 'idle' },
            errorCode: 'api_error',
            haltQueue: true,
          };
        }

        try {
          const response = await fetch('/api/triage', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              issues: [
                {
                  number: issue.number,
                  title: issue.title,
                  body: issue.body,
                  labels: issue.labels.map((l) => l.name),
                  updated_at: issue.updated_at,
                },
              ],
              availableLabels,
            }),
          });

          if (activeRunIdRef.current !== runId) {
            return {
              ok: false,
              state: { status: 'idle' },
              errorCode: 'api_error',
              haltQueue: true,
            };
          }

          if (!response.ok) {
            const errPayload = (await response
              .json()
              .catch(() => ({}))) as Partial<TriageApiErrorResponse>;
            const errorCode: TriageErrorCode = errPayload.errorCode ?? 'api_error';
            const errorMessage =
              errPayload.error || `AI triage service returned status ${response.status}.`;
            const apiErrorDetail = errPayload.apiErrorDetail;

            // Never retry daily quota exhaustion or auth errors
            if (errorCode === 'quota_exhausted' || errorCode === 'auth_error') {
              return {
                ok: false,
                errorCode,
                haltQueue: true,
                state: {
                  status: 'error',
                  error: errorMessage,
                  errorCode,
                  apiErrorDetail,
                },
              };
            }

            // Exponential backoff ONLY for temporary rate limits / transient 503 / malformed output
            const isRetryable =
              Boolean(errPayload.retryable) && attempt < MAX_BACKOFF_ATTEMPTS;

            if (isRetryable) {
              const expDelay = BASE_BACKOFF_MS * Math.pow(2, attempt - 1);
              const waitMs = Math.max(expDelay, errPayload.retryAfterMs ?? 0);
              const waitSec = Math.ceil(waitMs / 1000);
              onAttemptStatus(
                `Temporary rate limit on #${issue.number}. Backing off ${waitSec}s before retry (${attempt + 1}/${MAX_BACKOFF_ATTEMPTS})...`
              );
              await sleep(waitMs);
              continue;
            }

            return {
              ok: false,
              errorCode,
              haltQueue: false,
              state: {
                status: 'error',
                error: errorMessage,
                errorCode,
                apiErrorDetail,
              },
            };
          }

          const payload = (await response.json()) as TriageBatchResponse;
          const result = payload.results.find((r) => r.issueNumber === issue.number);

          if (result) {
            return {
              ok: true,
              state: {
                status: 'success',
                analysis: result,
              },
            };
          }

          const itemErr = payload.errors.find((e) => e.issueNumber === issue.number);
          return {
            ok: false,
            errorCode: itemErr?.errorCode ?? 'invalid_response',
            haltQueue: false,
            state: {
              status: 'error',
              error:
                itemErr?.message ||
                'AI returned an incomplete or invalid classification for this issue.',
              errorCode: itemErr?.errorCode ?? 'invalid_response',
              apiErrorDetail: itemErr?.apiErrorDetail,
            },
          };
        } catch {
          if (activeRunIdRef.current !== runId) {
            return {
              ok: false,
              state: { status: 'idle' },
              errorCode: 'network_error',
              haltQueue: true,
            };
          }

          if (attempt < MAX_BACKOFF_ATTEMPTS) {
            const waitMs = BASE_BACKOFF_MS * Math.pow(2, attempt - 1);
            const waitSec = Math.ceil(waitMs / 1000);
            onAttemptStatus(
              `Network interruption on #${issue.number}. Retrying in ${waitSec}s (${attempt + 1}/${MAX_BACKOFF_ATTEMPTS})...`
            );
            await sleep(waitMs);
            continue;
          }

          return {
            ok: false,
            errorCode: 'network_error',
            haltQueue: true,
            state: {
              status: 'error',
              error: 'Network error communicating with the AI triage endpoint.',
              errorCode: 'api_error',
              apiErrorDetail: 'Fetch request to /api/triage failed.',
            },
          };
        }
      }

      return {
        ok: false,
        errorCode: 'api_error',
        haltQueue: false,
        state: {
          status: 'error',
          error: 'AI triage failed after maximum retry attempts.',
          errorCode: 'api_error',
        },
      };
    },
    []
  );

  const runSequentialTriage = useCallback(
    async (
      targetIssues: GitHubIssue[],
      availableLabels: string[],
      runId: number,
      options?: { forceReanalyse?: boolean; isSingleManual?: boolean }
    ) => {
      const queue = options?.forceReanalyse
        ? targetIssues
        : targetIssues.filter(
            (issue) => triageStateRef.current[issue.number]?.status !== 'success'
          );

      if (queue.length === 0) {
        setIsAnalysingAI(false);
        return;
      }

      setIsAnalysingAI(true);
      setAiBanner(null);
      setAiProgress({
        completed: 0,
        total: queue.length,
        statusText:
          queue.length > 1
            ? `Testing Gemini API with first issue (#${queue[0].number})...`
            : `Analysing issue #${queue[0].number}...`,
      });

      let consecutiveRateLimitFailures = 0;

      for (let idx = 0; idx < queue.length; idx++) {
        if (activeRunIdRef.current !== runId) return;

        const issue = queue[idx];
        const isPreflightTest = !options?.isSingleManual && idx === 0 && queue.length > 1;

        setAiProgress({
          completed: idx,
          total: queue.length,
          statusText: isPreflightTest
            ? `Testing Gemini API with #${issue.number} (1/${queue.length})...`
            : `Analysing #${issue.number} (${idx + 1}/${queue.length})...`,
        });

        setTriageByNumber((prev) => ({
          ...prev,
          [issue.number]: { status: 'loading' },
        }));

        const outcome = await analyseSingleIssueWithBackoff(
          issue,
          availableLabels,
          runId,
          (backoffText) => {
            if (activeRunIdRef.current === runId) {
              setAiProgress({
                completed: idx,
                total: queue.length,
                statusText: backoffText,
              });
            }
          }
        );

        if (activeRunIdRef.current !== runId) return;

        setTriageByNumber((prev) => ({
          ...prev,
          [issue.number]: outcome.state,
        }));

        if (outcome.ok) {
          consecutiveRateLimitFailures = 0;
          setAiProgress({
            completed: idx + 1,
            total: queue.length,
            statusText:
              idx + 1 < queue.length
                ? `Completed #${issue.number}. Waiting before next issue...`
                : `Completed ${queue.length} of ${queue.length} issues.`,
          });
        } else {
          // Stop immediately if quota exhausted or auth error
          if (outcome.haltQueue) {
            setAiBanner({
              errorCode: outcome.errorCode,
              message:
                outcome.state.error ||
                'AI analysis stopped due to an API quota or authentication error.',
              apiErrorDetail: outcome.state.apiErrorDetail,
              halted: true,
            });
            setIsAnalysingAI(false);
            return;
          }

          const isRateOrServiceErr =
            outcome.errorCode === 'rate_limit_temporary' ||
            outcome.errorCode === 'service_unavailable';

          if (isRateOrServiceErr) {
            consecutiveRateLimitFailures += 1;
          } else {
            consecutiveRateLimitFailures = 0;
          }

          // If the single-issue preflight test failed due to throttling, or 2 consecutive issues failed throttling, halt safely
          if (
            (isPreflightTest && isRateOrServiceErr) ||
            consecutiveRateLimitFailures >= 2
          ) {
            setAiBanner({
              errorCode: outcome.errorCode,
              message: isPreflightTest
                ? 'Initial single-issue test hit rate limits or temporary unavailability. Remaining issues were kept pending to protect your quota.'
                : 'Sequential analysis paused after repeated temporary rate-limit errors. Successfully analysed issues have been preserved.',
              apiErrorDetail: outcome.state.apiErrorDetail,
              halted: true,
            });
            setIsAnalysingAI(false);
            return;
          }

          // Non-halting single-issue error: surface banner and continue sequentially
          setAiBanner({
            errorCode: outcome.errorCode,
            message: outcome.state.error || 'One or more issues could not be analysed.',
            apiErrorDetail: outcome.state.apiErrorDetail,
            halted: false,
          });
        }

        // Gentle pacing delay between sequential requests
        if (idx < queue.length - 1) {
          await sleep(INTER_REQUEST_DELAY_MS);
        }
      }

      if (activeRunIdRef.current === runId) {
        setIsAnalysingAI(false);
      }
    },
    [analyseSingleIssueWithBackoff]
  );

  const handleAnalyseRepository = useCallback(
    async (repoOverride?: string) => {
      const targetRepo = (repoOverride ?? repoInput).trim();
      if (!targetRepo) {
        setGithubError(
          'Please enter a public GitHub repository URL (for example, https://github.com/facebook/react).'
        );
        return;
      }

      const runId = ++activeRunIdRef.current;

      setIsFetchingGitHub(true);
      setGithubError(null);
      setAiBanner(null);
      setIsAnalysingAI(false);
      setSelectedIssueNumber(null);

      try {
        const res = await fetch(
          `/api/github/issues?repo=${encodeURIComponent(targetRepo)}`
        );
        const data = (await res.json().catch(() => ({}))) as Partial<GitHubIssuesResponse> & {
          error?: string;
        };

        if (activeRunIdRef.current !== runId) return;

        if (!res.ok || !data.repository || !Array.isArray(data.issues)) {
          setRepository(null);
          setIssues([]);
          setTotalRetrieved(0);
          setExcludedPullRequests(0);
          setTriageByNumber({});
          setReviewsByNumber({});
          setGithubError(
            data.error || `Unable to fetch issues (HTTP ${res.status}).`
          );
          setIsFetchingGitHub(false);
          return;
        }

        const restoredTriage = loadStoredSuccessfulTriage(
          data.repository.fullName,
          data.issues
        );

        const initialTriageMap: Record<number, TriageItemState> = {};
        for (const issue of data.issues) {
          initialTriageMap[issue.number] = restoredTriage[issue.number] ?? {
            status: 'idle',
          };
        }

        triageStateRef.current = initialTriageMap;
        setRepository(data.repository);
        setIssues(data.issues);
        setTotalRetrieved(data.totalRetrieved ?? data.issues.length);
        setExcludedPullRequests(data.excludedPullRequests ?? 0);
        setReviewsByNumber(loadStoredReviews(data.repository.fullName));
        setSearchQuery('');
        setCategoryFilter('all');
        setPriorityFilter('all');
        setReviewFilter('all');
        setTriageByNumber(initialTriageMap);
        setIsFetchingGitHub(false);

        const unanalysedIssues = data.issues.filter(
          (issue) => initialTriageMap[issue.number]?.status !== 'success'
        );

        if (unanalysedIssues.length > 0) {
          const labelNames = data.repository.availableLabels.map((l) => l.name);
          void runSequentialTriage(unanalysedIssues, labelNames, runId);
        }
      } catch {
        if (activeRunIdRef.current !== runId) return;
        setGithubError(
          'Unable to connect to the server while retrieving GitHub issues. Please try again.'
        );
        setIsFetchingGitHub(false);
      }
    },
    [repoInput, runSequentialTriage]
  );

  // Sync human reviews and successful AI triage results to localStorage
  useEffect(() => {
    if (repository) {
      persistReviews(repository.fullName, reviewsByNumber);
    }
  }, [repository, reviewsByNumber]);

  useEffect(() => {
    if (repository) {
      persistSuccessfulTriage(repository.fullName, triageByNumber);
    }
  }, [repository, triageByNumber]);

  const handleStopAI = () => {
    activeRunIdRef.current += 1;
    setIsAnalysingAI(false);
    // Reset any in-flight loading items back to idle so they remain retryable
    setTriageByNumber((prev) => {
      const next = { ...prev };
      for (const [key, val] of Object.entries(next)) {
        if (val.status === 'loading') {
          next[Number(key)] = { status: 'idle' };
        }
      }
      return next;
    });
  };

  const handleSaveReview = (issueNumber: number, review: HumanReview) => {
    setReviewsByNumber((prev) => ({
      ...prev,
      [issueNumber]: review,
    }));
  };

  const handleResetReview = (issueNumber: number) => {
    setReviewsByNumber((prev) => {
      const next = { ...prev };
      delete next[issueNumber];
      return next;
    });
  };

  const handleRunRemainingAI = () => {
    if (!repository || issues.length === 0 || isAnalysingAI) return;
    const remainingIssues = issues.filter(
      (issue) => triageByNumber[issue.number]?.status !== 'success'
    );
    if (remainingIssues.length === 0) return;

    const runId = ++activeRunIdRef.current;
    const labelNames = repository.availableLabels.map((l) => l.name);
    void runSequentialTriage(remainingIssues, labelNames, runId);
  };

  const handleSingleIssueAnalyse = (
    issue: GitHubIssue,
    forceReanalyse = false
  ) => {
    if (!repository || isAnalysingAI) return;
    const runId = ++activeRunIdRef.current;
    const labelNames = repository.availableLabels.map((l) => l.name);
    void runSequentialTriage([issue], labelNames, runId, {
      forceReanalyse,
      isSingleManual: true,
    });
  };

  const handleExportJson = () => {
    if (!repository) return;
    const exportPayload = {
      exportedAt: new Date().toISOString(),
      repository: repository.fullName,
      repositoryUrl: repository.htmlUrl,
      totalRetrieved,
      excludedPullRequests,
      issues: issues.map((issue) => ({
        issueNumber: issue.number,
        title: issue.title,
        url: issue.html_url,
        githubLabels: issue.labels.map((l) => l.name),
        aiRecommendation: triageByNumber[issue.number]?.analysis ?? null,
        humanReview: reviewsByNumber[issue.number] ?? { status: 'pending' },
      })),
    };

    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${repository.owner}-${repository.repo}-triage.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectedIssue = useMemo(
    () => issues.find((i) => i.number === selectedIssueNumber) ?? null,
    [issues, selectedIssueNumber]
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Header
        hasIssues={issues.length > 0}
        onExportJson={handleExportJson}
        onOpenGuide={() => setIsGuideOpen(true)}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <RepoSearchBar
          repoInput={repoInput}
          onRepoInputChange={setRepoInput}
          onSubmit={handleAnalyseRepository}
          isFetchingGitHub={isFetchingGitHub}
          githubError={githubError}
          repository={repository}
          totalRetrieved={totalRetrieved}
          excludedPullRequests={excludedPullRequests}
        />

        {!repository && !isFetchingGitHub && !githubError && (
          <section className="rounded-xl border border-slate-200 bg-white p-8 text-center">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Ready to triage a public GitHub repository
            </h2>
            <p className="mx-auto mt-1.5 max-w-xl text-sm text-slate-600">
              Enter any public repository URL above and select <strong>Analyse Repository</strong> to retrieve up to 30 open issues, run sequential Gemini triage starting with a single-issue check, and review priorities.
            </p>
            <div className="mx-auto mt-6 grid max-w-3xl grid-cols-1 gap-4 text-left sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 p-4">
                <p className="text-xs font-semibold text-slate-900">
                  01. Verified GitHub Data
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Fetches real open issues via the GitHub REST API while filtering out pull requests.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-4">
                <p className="text-xs font-semibold text-slate-900">
                  02. Sequential AI Triage
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Tests one issue first, paces requests sequentially with backoff, and preserves completed results.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-4">
                <p className="text-xs font-semibold text-slate-900">
                  03. Maintainer Authority
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Review, accept, or override AI recommendations locally without altering GitHub.
                </p>
              </div>
            </div>
          </section>
        )}

        {(repository || isFetchingGitHub) && (
          <>
            {issues.length > 0 && (
              <AnalyticsPanel
                issues={issues}
                triageByNumber={triageByNumber}
                reviewsByNumber={reviewsByNumber}
              />
            )}

            <IssueTable
              issues={issues}
              triageByNumber={triageByNumber}
              reviewsByNumber={reviewsByNumber}
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              categoryFilter={categoryFilter}
              onCategoryFilterChange={setCategoryFilter}
              priorityFilter={priorityFilter}
              onPriorityFilterChange={setPriorityFilter}
              reviewFilter={reviewFilter}
              onReviewFilterChange={setReviewFilter}
              onSelectIssue={setSelectedIssueNumber}
              isFetchingGitHub={isFetchingGitHub}
              isAnalysingAI={isAnalysingAI}
              aiProgress={aiProgress}
              aiBanner={aiBanner}
              onRunRemainingAI={handleRunRemainingAI}
              onStopAI={handleStopAI}
              onAnalyseSingleIssue={(issue) => handleSingleIssueAnalyse(issue, false)}
              onClearFilters={() => {
                setSearchQuery('');
                setCategoryFilter('all');
                setPriorityFilter('all');
                setReviewFilter('all');
              }}
            />
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-4">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 text-xs text-slate-500 sm:px-6 lg:px-8">
          <span>IssuePilot AI · Read-only GitHub issue triage assistant</span>
          <button
            type="button"
            onClick={() => setIsGuideOpen(true)}
            className="hover:text-slate-900 hover:underline cursor-pointer"
          >
            View Classification &amp; Priority Rubric
          </button>
        </div>
      </footer>

      <IssueDetailDrawer
        issue={selectedIssue}
        triageState={selectedIssue ? triageByNumber[selectedIssue.number] : undefined}
        review={selectedIssue ? reviewsByNumber[selectedIssue.number] : undefined}
        isQueueRunning={isAnalysingAI}
        onClose={() => setSelectedIssueNumber(null)}
        onSaveReview={handleSaveReview}
        onResetReview={handleResetReview}
        onAnalyseSingleIssue={handleSingleIssueAnalyse}
      />

      <ClassificationGuideModal
        open={isGuideOpen}
        onClose={() => setIsGuideOpen(false)}
      />
    </div>
  );
}
