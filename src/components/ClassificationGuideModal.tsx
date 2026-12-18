import { useEffect } from 'react';
import { X } from 'lucide-react';

interface ClassificationGuideModalProps {
  open: boolean;
  onClose: () => void;
}

export function ClassificationGuideModal({ open, onClose }: ClassificationGuideModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-modal-title"
    >
      <div
        className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 id="guide-modal-title" className="font-display text-lg font-bold text-slate-900">
              IssuePilot AI Classification &amp; Priority Framework
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Reference rules used by Gemini during triage and by maintainers during human review.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close classification guide"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-6 text-xs leading-relaxed text-slate-700">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              1. Issue Categories &amp; Key Distinctions
            </h3>
            <div className="mt-2.5 overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                    <th className="px-3 py-2">Category</th>
                    <th className="px-3 py-2">Meaning</th>
                    <th className="px-3 py-2">Example</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="px-3 py-2 font-medium text-slate-900">Bug</td>
                    <td className="px-3 py-2">Something isn&apos;t functioning correctly</td>
                    <td className="px-3 py-2 text-slate-500">Application crashes when uploading a file</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-medium text-slate-900">Feature Request</td>
                    <td className="px-3 py-2">Request for new functionality</td>
                    <td className="px-3 py-2 text-slate-500">Add Google authentication</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-medium text-slate-900">Documentation</td>
                    <td className="px-3 py-2">Problems with existing documentation</td>
                    <td className="px-3 py-2 text-slate-500">Installation instructions are incorrect</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-medium text-slate-900">Question</td>
                    <td className="px-3 py-2">General user query</td>
                    <td className="px-3 py-2 text-slate-500">How do I configure the API?</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-medium text-slate-900">Enhancement</td>
                    <td className="px-3 py-2">Improvement to existing functionality</td>
                    <td className="px-3 py-2 text-slate-500">Improve loading performance</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-medium text-slate-900">Other</td>
                    <td className="px-3 py-2">Does not fit the categories above</td>
                    <td className="px-3 py-2 text-slate-500">General feedback or unrelated submissions</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="font-semibold text-slate-900">Bug vs Enhancement</p>
                <p className="mt-1 text-slate-600">
                  Bug: something is broken. Enhancement: something works but could be improved.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="font-semibold text-slate-900">Feature vs Enhancement</p>
                <p className="mt-1 text-slate-600">
                  Feature Request: introducing something new. Enhancement: improving what already exists.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="font-semibold text-slate-900">Question vs Docs</p>
                <p className="mt-1 text-slate-600">
                  Question: user asking for info. Documentation: existing docs are wrong or incomplete.
                </p>
              </div>
            </div>
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              2. Priority Framework (Impact, Scope, Severity, Workaround, Urgency)
            </h3>
            <div className="mt-2.5 overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                    <th className="px-3 py-2">Priority</th>
                    <th className="px-3 py-2">Definition</th>
                    <th className="px-3 py-2">Example</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="px-3 py-2 font-semibold text-red-700">Critical</td>
                    <td className="px-3 py-2">Severe failure affecting essential operations or many users</td>
                    <td className="px-3 py-2 text-slate-500">Application completely unavailable</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-semibold text-orange-700">High</td>
                    <td className="px-3 py-2">Major functionality affected with no reasonable workaround</td>
                    <td className="px-3 py-2 text-slate-500">Users cannot upload files</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-semibold text-amber-700">Medium</td>
                    <td className="px-3 py-2">Limited functionality affected, or a workaround exists</td>
                    <td className="px-3 py-2 text-slate-500">PDF export fails, other formats work</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-semibold text-slate-700">Low</td>
                    <td className="px-3 py-2">Minor inconvenience or cosmetic issue</td>
                    <td className="px-3 py-2 text-slate-500">Navigation icon slightly misaligned</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
