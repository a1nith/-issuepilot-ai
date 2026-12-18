import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  GitHubIssue,
  HumanReview,
  ISSUE_CATEGORIES,
  ISSUE_PRIORITIES,
  IssueCategory,
  IssuePriority,
  ReviewStatus,
  TriageItemState,
} from '../types';
import {
  CategoryBadge,
  ConfidenceIndicator,
  PriorityBadge,
  ReviewStatusBadge,
} from './TriageBadges';

interface IssueDetailDrawerProps {
  issue: GitHubIssue | null;
  triageState?: TriageItemState;
  review?: HumanReview;
  isQueueRunning: boolean;
  onClose: () => void;
  onSaveReview: (issueNumber: number, review: HumanReview) => void;
  onResetReview: (issueNumber: number) => void;
  onAnalyseSingleIssue: (issue: GitHubIssue, forceReanalyse?: boolean) => void;
}

export function IssueDetailDrawer({
  issue,
  triageState,
  review,
  isQueueRunning,
  onClose,
  onSaveReview,
  onResetReview,
  onAnalyseSingleIssue,
}: IssueDetailDrawerProps) {
  const analysis = triageState?.analysis;

  const [selectedStatus, setSelectedStatus] = useState<ReviewStatus>('accepted');
  const [correctedCategory, setCorrectedCategory] = useState<IssueCategory>('Bug');
  const [correctedPriority, setCorrectedPriority] = useState<IssuePriority>('Medium');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!issue) return;
    setSelectedStatus(
      review?.status && review.status !== 'pending' ? review.status : 'accepted'
    );
    setCorrectedCategory(
      review?.correctedCategory ?? analysis?.category ?? 'Bug'
    );
    setCorrectedPriority(
      review?.correctedPriority ?? analysis?.priority ?? 'Medium'
    );
    setNote(review?.note ?? '');
  }, [issue?.number, review, analysis?.category, analysis?.priority]);

  useEffect(() => {
    if (!issue) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [issue, onClose]);

  if (!issue) return null;

  const handleApplyReview = () => {
    onSaveReview(issue.number, {
      status: selectedStatus,
      correctedCategory:
        selectedStatus === 'needs_correction' ? correctedCategory : undefined,
      correctedPriority:
        selectedStatus === 'needs_correction' ? correctedPriority : undefined,
      note: note.trim() || undefined,
      reviewedAt: new Date().toISOString(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-issue-title"
    >
      <div
        className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl border-l border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Sticky Drawer Bar */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                Issue #{issue.number}
              </span>
              <span aria-hidden="true">·</span>
              <span>Opened by @{issue.author}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {issue.comments} {issue.comments === 1 ? 'comment' : 'comments'}
              </span>
            </div>
            <h2
              id="drawer-issue-title"
              className="mt-1 font-display text-lg font-semibold text-slate-900 leading-snug"
            >
              {issue.title}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={issue.html_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <span>View on GitHub</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close issue details"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-8">
          {/* SECTION 1: Verified GitHub Data */}
          <section aria-label="Verified GitHub Data" className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Verified GitHub Data
              </h3>
              <span className="text-xs text-slate-500">
                Retrieved directly from GitHub REST API
              </span>
            </div>

            <div>
              <p className="text-xs font-medium text-slate-500">Existing Repository Labels</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {issue.labels.length === 0 ? (
                  <span className="text-xs text-slate-400">
                    No labels applied on GitHub
                  </span>
                ) : (
                  issue.labels.map((label) => (
                    <span
                      key={label.name}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs text-slate-700"
                    >
                      {label.name}
                    </span>
                  ))
                )}
              </div>
            </div>

            <div>
              <p className="text-xs font-medium text-slate-500">Issue Description</p>
              <div className="mt-1.5 max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-xs leading-relaxed text-slate-800 whitespace-pre-wrap break-words">
                {issue.body.trim()
                  ? issue.body
                  : 'No description was provided by the issue author.'}
              </div>
            </div>
          </section>

          {/* SECTION 2: AI Triage Recommendation */}
          <section aria-label="AI Triage Recommendation" className="space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                AI Triage Recommendation
              </h3>
              <span className="text-xs text-slate-500">
                Advisory estimate · Maintainer holds final authority
              </span>
            </div>

            {(!triageState || triageState.status === 'idle') && (
              <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-semibold text-slate-900">
                    This issue has not been analysed yet
                  </p>
                  <p className="mt-0.5 text-slate-600">
                    You can run Gemini triage on this individual issue without re-analysing the rest of the repository.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isQueueRunning}
                  onClick={() => onAnalyseSingleIssue(issue, false)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                  <span>Analyse Issue</span>
                </button>
              </div>
            )}

            {triageState?.status === 'loading' && (
              <div className="flex items-center gap-2.5 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-800">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Gemini is analysing this issue&apos;s title and description...</span>
              </div>
            )}

            {triageState?.status === 'error' && (
              <div className="space-y-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="font-semibold">
                      {triageState.errorCode === 'quota_exhausted'
                        ? 'Daily Gemini API quota exhausted'
                        : triageState.errorCode === 'rate_limit_temporary'
                          ? 'Temporary rate limit reached'
                          : triageState.errorCode === 'auth_error'
                            ? 'Gemini API authentication failed'
                            : 'AI analysis failed for this issue'}
                    </p>
                    <p className="mt-0.5 text-rose-800">
                      {triageState.error || 'Unable to generate AI triage right now.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isQueueRunning}
                    onClick={() => onAnalyseSingleIssue(issue, true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-rose-300 bg-white px-3 py-1.5 font-medium text-rose-900 hover:bg-rose-100 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Retry This Issue</span>
                  </button>
                </div>

                {triageState.apiErrorDetail && (
                  <p className="rounded border border-rose-200 bg-white/80 px-2.5 py-1.5 font-mono text-[11px] text-rose-900 break-words">
                    API response: {triageState.apiErrorDetail}
                  </p>
                )}
              </div>
            )}

            {analysis && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <CategoryBadge category={analysis.category} />
                    <PriorityBadge priority={analysis.priority} />
                    <ConfidenceIndicator confidence={analysis.confidence} />
                  </div>
                  <button
                    type="button"
                    disabled={isQueueRunning}
                    onClick={() => onAnalyseSingleIssue(issue, true)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    <span>Re-analyse</span>
                  </button>
                </div>

                {analysis.flaggedForReview && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                    <span>
                      Flagged for human review: AI confidence is{' '}
                      <strong>{analysis.confidence}</strong>. Verify impact, scope, and reproduction details before triaging.
                    </span>
                  </div>
                )}

                <div>
                  <p className="text-xs font-medium text-slate-500">AI Summary</p>
                  <p className="mt-1 text-sm leading-relaxed text-slate-900">
                    {analysis.summary}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-500">AI Reasoning</p>
                  <p className="mt-1 text-sm leading-relaxed text-slate-700">
                    {analysis.reasoning}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      Suggested Repository Labels
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {analysis.suggested_labels.length === 0 ? (
                        <span className="text-xs text-slate-400">
                          No matching existing labels in repository
                        </span>
                      ) : (
                        analysis.suggested_labels.map((lbl) => (
                          <span
                            key={lbl}
                            className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-xs text-blue-800"
                          >
                            {lbl}
                          </span>
                        ))
                      )}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      Missing Information for Investigation
                    </p>
                    {analysis.missing_information.length === 0 ? (
                      <p className="mt-1.5 text-xs text-slate-400">
                        No critical missing details flagged
                      </p>
                    ) : (
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-slate-700">
                        {analysis.missing_information.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* SECTION 3: Maintainer Human Review */}
          <section aria-label="Maintainer Human Review" className="space-y-4 pb-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <div className="flex items-center gap-2.5">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Maintainer Human Decision
                </h3>
                <ReviewStatusBadge status={review?.status ?? 'pending'} />
              </div>
              {review && review.status !== 'pending' && (
                <button
                  type="button"
                  onClick={() => onResetReview(issue.number)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setSelectedStatus('accepted')}
                className={`flex items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                  selectedStatus === 'accepted'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>Accept AI Recommendation</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedStatus('needs_correction')}
                className={`flex items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                  selectedStatus === 'needs_correction'
                    ? 'border-amber-600 bg-amber-50 text-amber-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                <span>Needs Correction / Override</span>
              </button>
            </div>

            {selectedStatus === 'needs_correction' && (
              <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="human-category-override"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Corrected Category
                  </label>
                  <select
                    id="human-category-override"
                    value={correctedCategory}
                    onChange={(e) =>
                      setCorrectedCategory(e.target.value as IssueCategory)
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    {ISSUE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="human-priority-override"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Corrected Priority
                  </label>
                  <select
                    id="human-priority-override"
                    value={correctedPriority}
                    onChange={(e) =>
                      setCorrectedPriority(e.target.value as IssuePriority)
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    {ISSUE_PRIORITIES.map((pri) => (
                      <option key={pri} value={pri}>
                        {pri}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="maintainer-note"
                className="block text-xs font-medium text-slate-700"
              >
                Maintainer Review Note (Optional)
              </label>
              <textarea
                id="maintainer-note"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Record context for your team (e.g., reproduced on Node 22, duplicate of #412, waiting for logs)..."
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[11px] text-slate-500">
                Saved locally in your browser. GitHub issues and labels are never modified automatically.
              </p>
              <button
                type="button"
                onClick={handleApplyReview}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Save Human Decision
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
