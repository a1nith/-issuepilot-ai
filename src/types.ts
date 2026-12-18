export type IssueCategory =
  | 'Bug'
  | 'Feature Request'
  | 'Documentation'
  | 'Question'
  | 'Enhancement'
  | 'Other';

export type IssuePriority = 'Critical' | 'High' | 'Medium' | 'Low';

export type ConfidenceLevel = 'High' | 'Medium' | 'Low';

export type ReviewStatus = 'pending' | 'accepted' | 'needs_correction';

export type TriageErrorCode =
  | 'quota_exhausted'
  | 'rate_limit_temporary'
  | 'service_unavailable'
  | 'auth_error'
  | 'invalid_response'
  | 'api_error';

export const ISSUE_CATEGORIES: IssueCategory[] = [
  'Bug',
  'Feature Request',
  'Documentation',
  'Question',
  'Enhancement',
  'Other',
];

export const ISSUE_PRIORITIES: IssuePriority[] = [
  'Critical',
  'High',
  'Medium',
  'Low',
];

export const CONFIDENCE_LEVELS: ConfidenceLevel[] = ['High', 'Medium', 'Low'];

export interface GitHubLabel {
  name: string;
  color: string;
  description?: string | null;
}

export interface GitHubIssue {
  id: number;
  number: number;
  title: string;
  body: string;
  html_url: string;
  state: string;
  created_at: string;
  updated_at: string;
  comments: number;
  author: string;
  labels: GitHubLabel[];
}

export interface RepoMetadata {
  owner: string;
  repo: string;
  fullName: string;
  description: string | null;
  htmlUrl: string;
  stargazersCount: number;
  openIssuesCount: number;
  availableLabels: GitHubLabel[];
}

export interface GitHubIssuesResponse {
  repository: RepoMetadata;
  issues: GitHubIssue[];
  totalRetrieved: number;
  excludedPullRequests: number;
}

export interface TriageResult {
  issueNumber: number;
  category: IssueCategory;
  priority: IssuePriority;
  summary: string;
  reasoning: string;
  suggested_labels: string[];
  missing_information: string[];
  confidence: ConfidenceLevel;
  flaggedForReview: boolean;
  issueUpdatedAt?: string;
}

export interface TriageItemState {
  status: 'idle' | 'loading' | 'success' | 'error';
  analysis?: TriageResult;
  error?: string;
  errorCode?: TriageErrorCode;
  apiErrorDetail?: string;
}

export interface HumanReview {
  status: ReviewStatus;
  correctedCategory?: IssueCategory;
  correctedPriority?: IssuePriority;
  note?: string;
  reviewedAt?: string;
}

export interface TriageApiErrorResponse {
  error: string;
  errorCode: TriageErrorCode;
  apiErrorDetail?: string;
  retryable: boolean;
  retryAfterMs?: number;
}

export interface TriageBatchResponse {
  results: TriageResult[];
  errors: Array<{
    issueNumber: number;
    message: string;
    errorCode?: TriageErrorCode;
    apiErrorDetail?: string;
  }>;
}
