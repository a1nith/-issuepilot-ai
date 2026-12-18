import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Bug,
  CheckCircle2,
  Clock,
  HelpCircle,
  Info,
  Layers,
  Minus,
  Sparkles,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  ConfidenceLevel,
  IssueCategory,
  IssuePriority,
  ReviewStatus,
} from '../types';

export function CategoryBadge({ category }: { category: IssueCategory }) {
  const styles: Record<IssueCategory, { cls: string; Icon: typeof Bug }> = {
    Bug: {
      cls: 'bg-rose-50 text-rose-800 border-rose-200',
      Icon: Bug,
    },
    'Feature Request': {
      cls: 'bg-blue-50 text-blue-800 border-blue-200',
      Icon: Sparkles,
    },
    Documentation: {
      cls: 'bg-amber-50 text-amber-800 border-amber-200',
      Icon: BookOpen,
    },
    Question: {
      cls: 'bg-slate-100 text-slate-800 border-slate-300',
      Icon: HelpCircle,
    },
    Enhancement: {
      cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      Icon: Wrench,
    },
    Other: {
      cls: 'bg-zinc-100 text-zinc-700 border-zinc-300',
      Icon: Layers,
    },
  };

  const { cls, Icon } = styles[category];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${cls}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{category}</span>
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: IssuePriority }) {
  const styles: Record<IssuePriority, { cls: string; Icon: typeof AlertCircle }> = {
    Critical: {
      cls: 'bg-red-600 text-white border-red-700',
      Icon: AlertCircle,
    },
    High: {
      cls: 'bg-orange-50 text-orange-800 border-orange-300',
      Icon: AlertTriangle,
    },
    Medium: {
      cls: 'bg-amber-50 text-amber-800 border-amber-200',
      Icon: Info,
    },
    Low: {
      cls: 'bg-slate-100 text-slate-700 border-slate-200',
      Icon: Minus,
    },
  };

  const { cls, Icon } = styles[priority];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${cls}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{priority}</span>
    </span>
  );
}

export function ConfidenceIndicator({ confidence }: { confidence: ConfidenceLevel }) {
  const colorMap: Record<ConfidenceLevel, string> = {
    High: 'text-emerald-700',
    Medium: 'text-amber-700',
    Low: 'text-rose-700',
  };

  return (
    <span className={`text-xs font-medium whitespace-nowrap ${colorMap[confidence]}`}>
      {confidence} confidence
    </span>
  );
}

export function ReviewStatusBadge({ status }: { status: ReviewStatus }) {
  if (status === 'accepted') {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Accepted</span>
      </span>
    );
  }

  if (status === 'needs_correction') {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900 whitespace-nowrap">
        <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Corrected</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-600 whitespace-nowrap">
      <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Pending</span>
    </span>
  );
}
