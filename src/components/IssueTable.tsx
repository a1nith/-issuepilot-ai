import {
  AlertCircle,
  AlertTriangle,
  ExternalLink,
  Filter,
  Loader2,
  Play,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Square,
} from 'lucide-react';
import type { AiBannerState } from '../App';
import {
  GitHubIssue,
  HumanReview,
  ISSUE_CATEGORIES,
  ISSUE_PRIORITIES,
  IssueCategory,
  IssuePriority,
  TriageItemState,
} from '../types';
import {
  CategoryBadge,
  ConfidenceIndicator,
  PriorityBadge,
  ReviewStatusBadge,
} from './TriageBadges';

export type ReviewFilterOption =
  | 'all'
  | 'pending'
  | 'flagged'
  | 'accepted'
  | 'needs_correction';

interface IssueTableProps {
  issues: GitHubIssue[];
  triageByNumber: Record<number, TriageItemState>;
  reviewsByNumber: Record<number, HumanReview>;
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  categoryFilter: IssueCategory | 'all';
  onCategoryFilterChange: (val: IssueCategory | 'all') => void;
  priorityFilter: IssuePriority | 'all';
  onPriorityFilterChange: (val: IssuePriority | 'all') => void;
  reviewFilter: ReviewFilterOption;
  onReviewFilterChange: (val: ReviewFilterOption) => void;
  onSelectIssue: (issueNumber: number) => void;
  isFetchingGitHub: boolean;
  isAnalysingAI: boolean;
  aiProgress: { completed: number; total: number; statusText: string };
  aiBanner: AiBannerState | null;
  onRunRemainingAI: () => void;
  onStopAI: () => void;
  onAnalyseSingleIssue: (issue: GitHubIssue) => void;
  onClearFilters: () => void;
}

function formatShortDate(iso: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function truncateText(text: string, maxLen: number): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen).trimEnd()}...`;
}

function getBannerTitle(banner: AiBannerState): string {
  switch (banner.errorCode) {
    case 'quota_exhausted':
      return 'Daily Gemini API Quota Exhausted — Sequential Queue Stopped';
    case 'rate_limit_temporary':
      return 'Temporary Rate Limit Reached (RPM / TPM)';
    case 'auth_error':
      return 'Gemini API Authentication Error — Queue Stopped';
    case 'service_unavailable':
      return 'Gemini Service Temporarily Unavailable (503)';
    case 'invalid_response':
      return 'AI Response Validation Issue';
    default:
      return 'Gemini API Error';
  }
}

export function IssueTable({
  issues,
  triageByNumber,
  reviewsByNumber,
  searchQuery,
  onSearchQueryChange,
  categoryFilter,
  onCategoryFilterChange,
  priorityFilter,
  onPriorityFilterChange,
  reviewFilter,
  onReviewFilterChange,
  onSelectIssue,
  isFetchingGitHub,
  isAnalysingAI,
  aiProgress,
  aiBanner,
  onRunRemainingAI,
  onStopAI,
  onAnalyseSingleIssue,
  onClearFilters,
}: IssueTableProps) {
  const filteredIssues = issues.filter((issue) => {
    const state = triageByNumber[issue.number];
    const analysis = state?.analysis;
    const review = reviewsByNumber[issue.number];

    const effectiveCategory =
      review?.status === 'needs_correction' && review.correctedCategory
        ? review.correctedCategory
        : analysis?.category;

    const effectivePriority =
      review?.status === 'needs_correction' && review.correctedPriority
        ? review.correctedPriority
        : analysis?.priority;

    if (categoryFilter !== 'all' && effectiveCategory !== categoryFilter) {
      return false;
    }

    if (priorityFilter !== 'all' && effectivePriority !== priorityFilter) {
      return false;
    }

    if (reviewFilter !== 'all') {
      const status = review?.status ?? 'pending';
      if (reviewFilter === 'pending' && status !== 'pending') return false;
      if (reviewFilter === 'accepted' && status !== 'accepted') return false;
      if (reviewFilter === 'needs_correction' && status !== 'needs_correction') return false;
      if (
        reviewFilter === 'flagged' &&
        (!analysis?.flaggedForReview || status !== 'pending')
      ) {
        return false;
      }
    }

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const matchesNumber = `#${issue.number}`.includes(q) || String(issue.number).includes(q);
      const matchesTitle = issue.title.toLowerCase().includes(q);
      const matchesBody = issue.body.toLowerCase().includes(q);
      const matchesLabel = issue.labels.some((l) => l.name.toLowerCase().includes(q));
      const matchesSummary = analysis?.summary?.toLowerCase().includes(q) ?? false;
      if (!matchesNumber && !matchesTitle && !matchesBody && !matchesLabel && !matchesSummary) {
        return false;
      }
    }

    return true;
  });

  const failedCount = issues.filter(
    (issue) => triageByNumber[issue.number]?.status === 'error'
  ).length;
  const pendingCount = issues.filter(
    (issue) => !triageByNumber[issue.number] || triageByNumber[issue.number].status === 'idle'
  ).length;
  const remainingCount = failedCount + pendingCount;

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    categoryFilter !== 'all' ||
    priorityFilter !== 'all' ||
    reviewFilter !== 'all';

  const isHardErrorBanner =
    aiBanner?.errorCode === 'quota_exhausted' || aiBanner?.errorCode === 'auth_error';

  return (
    <section
      id="issue-queue"
      aria-label="Issue Queue"
      className="rounded-xl border border-slate-200 bg-white"
    >
      {/* Header & AI Progress/Error Banner */}
      <div className="border-b border-slate-200 p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Issue Triage Queue
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              Showing {filteredIssues.length} of {issues.length} retrieved issues · Sequential analysis preserves completed results
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAnalysingAI && (
              <>
                <div className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-800 tabular-nums">
                  <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                  <span>{aiProgress.statusText || `Analysing (${aiProgress.completed}/${aiProgress.total})`}</span>
                </div>
                <button
                  type="button"
                  onClick={onStopAI}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                  <span>Stop</span>
                </button>
              </>
            )}

            {!isAnalysingAI && remainingCount > 0 && (
              <button
                type="button"
                onClick={onRunRemainingAI}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {failedCount > 0 && pendingCount === 0
                    ? `Retry Failed (${failedCount})`
                    : `Analyse Remaining (${remainingCount})`}
                </span>
              </button>
            )}
          </div>
        </div>

        {aiBanner && (
          <div
            role="status"
            className={`mt-4 flex flex-col gap-3 rounded-lg border px-4 py-3 text-xs ${
              isHardErrorBanner
                ? 'border-red-200 bg-red-50 text-red-900'
                : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-2.5">
                {isHardErrorBanner ? (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                )}
                <div className="space-y-1">
                  <p className="font-semibold">{getBannerTitle(aiBanner)}</p>
                  <p className={isHardErrorBanner ? 'text-red-800' : 'text-amber-800'}>
                    {aiBanner.message} Successfully analysed issues are preserved, and all verified GitHub issue data remains accessible below.
                  </p>
                  {aiBanner.apiErrorDetail && (
                    <p
                      className={`mt-1.5 rounded border px-2.5 py-1.5 font-mono text-[11px] break-words ${
                        isHardErrorBanner
                          ? 'border-red-200 bg-white/80 text-red-900'
                          : 'border-amber-200 bg-white/80 text-amber-900'
                      }`}
                    >
                      API response: {aiBanner.apiErrorDetail}
                    </p>
                  )}
                </div>
              </div>

              {!isAnalysingAI &&
                remainingCount > 0 &&
                aiBanner.errorCode !== 'quota_exhausted' &&
                aiBanner.errorCode !== 'auth_error' && (
                  <button
                    type="button"
                    onClick={onRunRemainingAI}
                    className="inline-flex items-center gap-1.5 self-start rounded-md border border-amber-300 bg-white px-3 py-1.5 font-medium text-amber-900 hover:bg-amber-100 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Resume Queue ({remainingCount})</span>
                  </button>
                )}
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="relative lg:col-span-5">
            <label htmlFor="issue-search" className="sr-only">
              Search issues
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="issue-search"
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Filter by #ID, title, description, or GitHub label..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="category-filter" className="sr-only">
              Filter by category
            </label>
            <div className="relative">
              <Filter
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <select
                id="category-filter"
                value={categoryFilter}
                onChange={(e) =>
                  onCategoryFilterChange(e.target.value as IssueCategory | 'all')
                }
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs text-slate-800 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="all">All Categories</option>
                {ISSUE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="priority-filter" className="sr-only">
              Filter by priority
            </label>
            <div className="relative">
              <SlidersHorizontal
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <select
                id="priority-filter"
                value={priorityFilter}
                onChange={(e) =>
                  onPriorityFilterChange(e.target.value as IssuePriority | 'all')
                }
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs text-slate-800 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="all">All Priorities</option>
                {ISSUE_PRIORITIES.map((pri) => (
                  <option key={pri} value={pri}>
                    {pri}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2 lg:col-span-3">
            <label htmlFor="review-filter" className="sr-only">
              Filter by review status
            </label>
            <select
              id="review-filter"
              value={reviewFilter}
              onChange={(e) =>
                onReviewFilterChange(e.target.value as ReviewFilterOption)
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            >
              <option value="all">All Review States</option>
              <option value="pending">Pending Review</option>
              <option value="flagged">Flagged (Uncertain AI)</option>
              <option value="accepted">Accepted by Human</option>
              <option value="needs_correction">Corrected by Human</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={onClearFilters}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Table */}
      {isFetchingGitHub ? (
        <div className="divide-y divide-slate-100 p-5">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="flex items-center gap-4 py-3.5 animate-pulse">
              <div className="h-4 w-14 rounded bg-slate-200" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-2/3 rounded bg-slate-200" />
                <div className="h-3 w-1/2 rounded bg-slate-100" />
              </div>
              <div className="h-5 w-20 rounded bg-slate-200" />
              <div className="h-5 w-16 rounded bg-slate-200" />
            </div>
          ))}
        </div>
      ) : filteredIssues.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="text-sm font-medium text-slate-900">
            {issues.length === 0
              ? 'No open issues found in this repository'
              : 'No issues match your current filters'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {issues.length === 0
              ? 'This repository currently has no open non-PR issues.'
              : 'Try clearing or adjusting your search, category, priority, or review filters.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="mt-4 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              Reset All Filters
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/75 text-xs font-semibold text-slate-600">
                <th scope="col" className="py-3 pl-5 pr-3 w-24">
                  Issue ID
                </th>
                <th scope="col" className="py-3 px-3 min-w-[280px]">
                  Title &amp; Description
                </th>
                <th scope="col" className="py-3 px-3 w-44">
                  GitHub Labels
                </th>
                <th scope="col" className="py-3 px-3 w-44">
                  Category
                </th>
                <th scope="col" className="py-3 px-3 w-40">
                  Priority &amp; Confidence
                </th>
                <th scope="col" className="py-3 px-3 w-36">
                  Human Review
                </th>
                <th scope="col" className="py-3 pl-3 pr-5 text-right w-28">
                  GitHub URL
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredIssues.map((issue) => {
                const state = triageByNumber[issue.number];
                const analysis = state?.analysis;
                const review = reviewsByNumber[issue.number];
                const reviewStatus = review?.status ?? 'pending';

                const isOverridden = review?.status === 'needs_correction';
                const displayCategory =
                  isOverridden && review.correctedCategory
                    ? review.correctedCategory
                    : analysis?.category;
                const displayPriority =
                  isOverridden && review.correctedPriority
                    ? review.correctedPriority
                    : analysis?.priority;

                const descPreview = truncateText(issue.body, 120);

                return (
                  <tr
                    key={issue.id}
                    onClick={() => onSelectIssue(issue.number)}
                    className="group cursor-pointer transition-colors hover:bg-slate-50"
                  >
                    <td className="py-3.5 pl-5 pr-3 align-top font-mono text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                      #{issue.number}
                    </td>

                    <td className="py-3.5 px-3 align-top">
                      <p className="font-medium text-slate-900 group-hover:text-blue-700 transition-colors">
                        {issue.title}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-500">
                        {descPreview || 'No description provided by the author.'}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400 tabular-nums">
                        <span>@{issue.author}</span>
                        {issue.created_at && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{formatShortDate(issue.created_at)}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>
                          {issue.comments} {issue.comments === 1 ? 'comment' : 'comments'}
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 px-3 align-top">
                      {issue.labels.length === 0 ? (
                        <span className="text-xs text-slate-400">None</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {issue.labels.slice(0, 3).map((label) => (
                            <span
                              key={label.name}
                              className="inline-block rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-700"
                            >
                              {label.name}
                            </span>
                          ))}
                          {issue.labels.length > 3 && (
                            <span className="text-[11px] text-slate-400 tabular-nums">
                              +{issue.labels.length - 3}
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-3 align-top">
                      {state?.status === 'loading' ? (
                        <div className="inline-flex items-center gap-1.5 text-xs text-blue-700">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          <span>Analysing...</span>
                        </div>
                      ) : state?.status === 'error' ? (
                        <div className="space-y-1.5">
                          <p className="text-xs font-medium text-rose-700">
                            {state.errorCode === 'quota_exhausted'
                              ? 'Quota exhausted'
                              : state.errorCode === 'rate_limit_temporary'
                                ? 'Rate limited'
                                : 'AI failed'}
                          </p>
                          {!isAnalysingAI && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onAnalyseSingleIssue(issue);
                              }}
                              className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-800 hover:bg-rose-100 whitespace-nowrap cursor-pointer"
                            >
                              <RefreshCw className="h-3 w-3" aria-hidden="true" />
                              <span>Retry issue</span>
                            </button>
                          )}
                        </div>
                      ) : displayCategory ? (
                        <div className="space-y-1">
                          <CategoryBadge category={displayCategory} />
                          <p className="text-[11px] text-slate-400">
                            {isOverridden ? 'Human decision' : 'AI recommendation'}
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <span className="block text-xs text-slate-500">Not analysed</span>
                          {!isAnalysingAI && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onAnalyseSingleIssue(issue);
                              }}
                              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                            >
                              <Play className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                              <span>Analyse issue</span>
                            </button>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-3 align-top">
                      {state?.status === 'loading' ? (
                        <div className="space-y-1.5">
                          <div className="h-5 w-16 animate-pulse rounded bg-slate-200" />
                          <div className="h-3 w-20 animate-pulse rounded bg-slate-100" />
                        </div>
                      ) : state?.status === 'error' ? (
                        <span className="text-xs text-slate-400" title={state.apiErrorDetail}>
                          —
                        </span>
                      ) : displayPriority && analysis ? (
                        <div className="space-y-1">
                          <PriorityBadge priority={displayPriority} />
                          <div className="flex flex-wrap items-center gap-1.5">
                            <ConfidenceIndicator confidence={analysis.confidence} />
                            {analysis.flaggedForReview && reviewStatus === 'pending' && (
                              <span className="text-[11px] font-medium text-amber-700">
                                · Flagged
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Pending</span>
                      )}
                    </td>

                    <td className="py-3.5 px-3 align-top">
                      <div className="space-y-1.5">
                        <ReviewStatusBadge status={reviewStatus} />
                        <div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectIssue(issue.number);
                            }}
                            className="text-xs font-medium text-blue-600 hover:text-blue-800 hover:underline cursor-pointer"
                          >
                            Inspect &amp; Review
                          </button>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 pl-3 pr-5 align-top text-right whitespace-nowrap">
                      <a
                        href={issue.html_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
                      >
                        <span>GitHub</span>
                        <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
