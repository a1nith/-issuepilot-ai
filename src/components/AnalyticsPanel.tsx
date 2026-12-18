import {
  GitHubIssue,
  HumanReview,
  ISSUE_CATEGORIES,
  ISSUE_PRIORITIES,
  IssueCategory,
  IssuePriority,
  TriageItemState,
} from '../types';

interface AnalyticsPanelProps {
  issues: GitHubIssue[];
  triageByNumber: Record<number, TriageItemState>;
  reviewsByNumber: Record<number, HumanReview>;
}

const CATEGORY_COLORS: Record<IssueCategory, string> = {
  Bug: 'bg-rose-600',
  'Feature Request': 'bg-blue-600',
  Documentation: 'bg-amber-500',
  Question: 'bg-slate-500',
  Enhancement: 'bg-emerald-600',
  Other: 'bg-zinc-400',
};

const PRIORITY_COLORS: Record<IssuePriority, string> = {
  Critical: 'bg-red-600',
  High: 'bg-orange-500',
  Medium: 'bg-amber-400',
  Low: 'bg-slate-400',
};

export function AnalyticsPanel({
  issues,
  triageByNumber,
  reviewsByNumber,
}: AnalyticsPanelProps) {
  const totalRetrieved = issues.length;

  let analysedCount = 0;
  let loadingCount = 0;
  let errorCount = 0;
  let flaggedCount = 0;
  let acceptedCount = 0;
  let correctedCount = 0;

  const categoryCounts: Record<IssueCategory, number> = {
    Bug: 0,
    'Feature Request': 0,
    Documentation: 0,
    Question: 0,
    Enhancement: 0,
    Other: 0,
  };

  const priorityCounts: Record<IssuePriority, number> = {
    Critical: 0,
    High: 0,
    Medium: 0,
    Low: 0,
  };

  const confidenceCounts = { High: 0, Medium: 0, Low: 0 };

  for (const issue of issues) {
    const state = triageByNumber[issue.number];
    const review = reviewsByNumber[issue.number];

    if (review?.status === 'accepted') acceptedCount += 1;
    if (review?.status === 'needs_correction') correctedCount += 1;

    if (!state || state.status === 'loading' || state.status === 'idle') {
      loadingCount += 1;
      continue;
    }

    if (state.status === 'error' || !state.analysis) {
      errorCount += 1;
      continue;
    }

    analysedCount += 1;
    const analysis = state.analysis;

    const effectiveCategory =
      review?.status === 'needs_correction' && review.correctedCategory
        ? review.correctedCategory
        : analysis.category;

    const effectivePriority =
      review?.status === 'needs_correction' && review.correctedPriority
        ? review.correctedPriority
        : analysis.priority;

    categoryCounts[effectiveCategory] += 1;
    priorityCounts[effectivePriority] += 1;
    confidenceCounts[analysis.confidence] += 1;

    if (analysis.flaggedForReview && (!review || review.status === 'pending')) {
      flaggedCount += 1;
    }
  }

  const maxCategoryCount = Math.max(1, ...Object.values(categoryCounts));
  const urgentCount = priorityCounts.Critical + priorityCounts.High;
  const reviewedCount = acceptedCount + correctedCount;

  return (
    <section id="analytics" aria-label="Triage Analytics" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-lg font-semibold text-slate-900">
          Triage Analytics
        </h2>
        <p className="text-xs text-slate-500 tabular-nums">
          {analysedCount} of {totalRetrieved} issues analysed
          {loadingCount > 0 ? ` · ${loadingCount} pending` : ''}
          {errorCount > 0 ? ` · ${errorCount} failed` : ''}
          {correctedCount > 0 ? ` · reflects ${correctedCount} human override${correctedCount === 1 ? '' : 's'}` : ''}
        </p>
      </div>

      {/* Primary KPI Row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Issues Analysed</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {analysedCount}
            <span className="text-sm font-normal text-slate-400"> / {totalRetrieved}</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Open non-PR issues retrieved
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Critical &amp; High Priority</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {urgentCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {priorityCounts.Critical} Critical · {priorityCounts.High} High
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Bugs Identified</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {categoryCounts.Bug}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {categoryCounts['Feature Request']} Features · {categoryCounts.Enhancement} Enhancements
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Human Review Progress</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {reviewedCount}
            <span className="text-sm font-normal text-slate-400"> / {totalRetrieved}</span>
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {acceptedCount} accepted · {correctedCount} corrected · {flaggedCount} flagged
          </p>
        </div>
      </div>

      {/* Category & Priority Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Category Breakdown */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Category Distribution
            </h3>
            <span className="text-xs text-slate-500 tabular-nums">
              {analysedCount} classified
            </span>
          </div>

          <div className="mt-4 space-y-3">
            {ISSUE_CATEGORIES.map((category) => {
              const count = categoryCounts[category];
              const pctOfAnalysed =
                analysedCount > 0 ? Math.round((count / analysedCount) * 100) : 0;
              const barWidth =
                analysedCount > 0 ? Math.max(count > 0 ? 4 : 0, (count / maxCategoryCount) * 100) : 0;

              return (
                <div key={category} className="grid grid-cols-12 items-center gap-3 text-xs">
                  <div className="col-span-4 sm:col-span-3 font-medium text-slate-700 truncate">
                    {category}
                  </div>
                  <div className="col-span-5 sm:col-span-7">
                    <div className="h-2.5 w-full overflow-hidden rounded-sm bg-slate-100">
                      <div
                        className={`h-full rounded-sm transition-all duration-300 ${CATEGORY_COLORS[category]}`}
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                  </div>
                  <div className="col-span-3 sm:col-span-2 text-right font-mono text-slate-700 tabular-nums">
                    {count}{' '}
                    <span className="text-slate-400">({pctOfAnalysed}%)</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Priority & Confidence Distribution */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Priority Distribution
              </h3>
              <span className="text-xs text-slate-500 tabular-nums">
                Critical to Low
              </span>
            </div>

            {/* Stacked Proportional Bar */}
            <div
              className="mt-4 flex h-3 w-full overflow-hidden rounded-sm bg-slate-100"
              aria-label="Priority distribution stacked bar"
            >
              {analysedCount > 0 &&
                ISSUE_PRIORITIES.map((priority) => {
                  const count = priorityCounts[priority];
                  const widthPct = (count / analysedCount) * 100;
                  if (count === 0) return null;
                  return (
                    <div
                      key={priority}
                      title={`${priority}: ${count}`}
                      className={`${PRIORITY_COLORS[priority]} transition-all duration-300`}
                      style={{ width: `${widthPct}%` }}
                    />
                  );
                })}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2">
              {ISSUE_PRIORITIES.map((priority) => {
                const count = priorityCounts[priority];
                const pct =
                  analysedCount > 0 ? Math.round((count / analysedCount) * 100) : 0;
                return (
                  <div
                    key={priority}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2"
                  >
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
                      <span
                        className={`h-2.5 w-2.5 rounded-xs ${PRIORITY_COLORS[priority]}`}
                        aria-hidden="true"
                      />
                      <span>{priority}</span>
                    </div>
                    <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {count} <span className="font-normal text-slate-400">({pct}%)</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="border-t border-slate-200 pt-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span className="font-medium text-slate-700">AI Confidence Breakdown</span>
            <span className="font-mono tabular-nums">
              {confidenceCounts.High} High · {confidenceCounts.Medium} Medium ·{' '}
              {confidenceCounts.Low} Low
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
