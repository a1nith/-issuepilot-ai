import { FormEvent } from 'react';
import { AlertCircle, ExternalLink, Loader2, Search } from 'lucide-react';
import { RepoMetadata } from '../types';

interface RepoSearchBarProps {
  repoInput: string;
  onRepoInputChange: (val: string) => void;
  onSubmit: (repoOverride?: string) => void;
  isFetchingGitHub: boolean;
  githubError: string | null;
  repository: RepoMetadata | null;
  totalRetrieved: number;
  excludedPullRequests: number;
}

const SAMPLE_REPOS = [
  'facebook/react',
  'vitejs/vite',
  'tailwindlabs/tailwindcss',
];

export function RepoSearchBar({
  repoInput,
  onRepoInputChange,
  onSubmit,
  isFetchingGitHub,
  githubError,
  repository,
  totalRetrieved,
  excludedPullRequests,
}: RepoSearchBarProps) {
  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit();
  };

  return (
    <section
      id="repository"
      className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <h1
            className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
            style={{ textWrap: 'balance' }}
          >
            GitHub Issue Triage &amp; Prioritization
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            Fetch up to 30 open issues from any public GitHub repository, exclude pull requests automatically, and review AI-assisted category and priority recommendations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span>Try a repository:</span>
          {SAMPLE_REPOS.map((sample) => (
            <button
              key={sample}
              type="button"
              disabled={isFetchingGitHub}
              onClick={() => {
                onRepoInputChange(`https://github.com/${sample}`);
                onSubmit(`https://github.com/${sample}`);
              }}
              className="font-mono rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {sample}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleFormSubmit} className="mt-5 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <label htmlFor="github-repo-url" className="sr-only">
            Public GitHub repository URL
          </label>
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="github-repo-url"
            type="text"
            value={repoInput}
            onChange={(e) => onRepoInputChange(e.target.value)}
            placeholder="https://github.com/owner/repository or owner/repository"
            disabled={isFetchingGitHub}
            className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:bg-slate-50"
          />
        </div>
        <button
          type="submit"
          disabled={isFetchingGitHub}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isFetchingGitHub ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Fetching Issues...</span>
            </>
          ) : (
            <span>Analyse Repository</span>
          )}
        </button>
      </form>

      {githubError && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
          <div>
            <p className="font-medium">Unable to retrieve repository issues</p>
            <p className="mt-0.5 text-red-700">{githubError}</p>
          </div>
        </div>
      )}

      {repository && !githubError && (
        <div className="mt-5 flex flex-col gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <a
                href={repository.htmlUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-mono font-semibold text-slate-900 hover:text-blue-600 hover:underline"
              >
                <span>{repository.fullName}</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </a>
              {repository.description && (
                <>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="truncate text-slate-600 max-w-xl">
                    {repository.description}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 tabular-nums shrink-0">
            <span className="font-medium text-slate-900">
              {totalRetrieved} open {totalRetrieved === 1 ? 'issue' : 'issues'} retrieved
            </span>
            <span aria-hidden="true">·</span>
            <span>{excludedPullRequests} pull requests excluded</span>
            <span aria-hidden="true">·</span>
            <span>{repository.availableLabels.length} repository labels loaded</span>
          </div>
        </div>
      )}
    </section>
  );
}
