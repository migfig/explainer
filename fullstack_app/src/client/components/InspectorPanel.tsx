import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Code2,
  Compass,
  ExternalLink,
  RefreshCw,
  Star,
} from 'lucide-react';
import type {
  ExplanationLevel,
  ExplanationRecord,
  RepoFileItem,
  RepoModel,
  Role,
} from '../../shared/types';
import { MarkdownProse } from './MarkdownProse';
import { PythonSourceViewer } from './PythonSourceViewer';

export type InspectorTab = ExplanationLevel | 'source';

interface InspectorPanelProps {
  repo: RepoModel;
  item: RepoFileItem | null;
  role: Role;
  activeTab: InspectorTab;
  canGoBack: boolean;
  historyCount: number;
  isFavorite: boolean;
  explanation: ExplanationRecord | null;
  isGenerating: boolean;
  generationError: string | null;
  sourceCode: string | null;
  isLoadingSource: boolean;
  sourceError: string | null;
  onGoBack: () => void;
  onSelectFile: (filePath: string) => void;
  onToggleFavorite: (filePath: string) => void;
  onChangeTab: (tab: InspectorTab) => void;
  onRetryExplain: () => void;
  onRetrySource: () => void;
  onIncludeOutsidePrefix: (filePath: string) => void;
}

const ROLE_LABELS: Record<Role, string> = {
  'non-technical': 'Non-technical',
  'junior-dev': 'Junior developer',
  'senior-eng': 'Senior engineer',
};

export function InspectorPanel({
  repo,
  item,
  role,
  activeTab,
  canGoBack,
  historyCount,
  isFavorite,
  explanation,
  isGenerating,
  generationError,
  sourceCode,
  isLoadingSource,
  sourceError,
  onGoBack,
  onSelectFile,
  onToggleFavorite,
  onChangeTab,
  onRetryExplain,
  onRetrySource,
  onIncludeOutsidePrefix,
}: InspectorPanelProps) {
  const [isSourceWide, setIsSourceWide] = useState(false);

  const widthClass =
    activeTab === 'source' && isSourceWide
      ? 'w-full lg:w-[680px] xl:w-[760px]'
      : 'w-full lg:w-[460px] xl:w-[500px]';

  if (!item) {
    return (
      <aside
        className={`${widthClass} shrink-0 bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex items-center justify-center p-8 text-center`}
      >
        <div>
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            No file selected
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 max-w-xs leading-relaxed">
            Click any source file in the canvas to inspect its connections, view its source code, and generate an explanation tailored to your chosen audience.
          </p>
        </div>
      </aside>
    );
  }

  return (
    <aside
      className={`${widthClass} shrink-0 bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col h-full overflow-hidden`}
    >
      {/* Inspector Header */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={!canGoBack}
            onClick={onGoBack}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              canGoBack
                ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                : 'border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-300 dark:text-slate-600 cursor-not-allowed'
            }`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
            {canGoBack && (
              <span className="tabular-nums text-slate-400 dark:text-slate-400">
                ({historyCount})
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onToggleFavorite(item.path)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              isFavorite
                ? 'border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <Star
              className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400"
              fill={isFavorite ? 'currentColor' : 'none'}
            />
            <span>{isFavorite ? 'Favorited' : 'Favorite'}</span>
          </button>
        </div>

        <div className="mt-3">
          <h2 className="font-mono text-[15px] font-semibold text-slate-950 dark:text-white break-all leading-snug">
            {item.path}
          </h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <span>{item.lineCount} lines</span>
            <span aria-hidden="true">·</span>
            <span>{item.usedBy.length} used by</span>
            <span aria-hidden="true">·</span>
            <span>{item.uses.length} uses</span>
            {item.isEntryPoint && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-medium text-amber-800 dark:text-amber-300">
                  <Compass className="w-3 h-3" />
                  Entry point ({item.entryReasons[0]})
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Scrollable Inspector Body */}
      <div className="flex-1 overflow-y-auto thin-scrollbar px-5 py-5 space-y-6">
        {/* Explanation Depth & Source Controls */}
        <section>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {activeTab === 'source' ? (
                <span>
                  Python source ·{' '}
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    Read-only
                  </span>
                </span>
              ) : (
                <>
                  Audience:{' '}
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {ROLE_LABELS[role]}
                  </span>
                </>
              )}
            </div>

            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700">
              <button
                type="button"
                onClick={() => onChangeTab('summary')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'summary'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Summary
              </button>
              <button
                type="button"
                onClick={() => onChangeTab('detailed')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'detailed'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Detailed
              </button>
              <button
                type="button"
                onClick={() => onChangeTab('source')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'source'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>Source</span>
              </button>
            </div>
          </div>

          {activeTab === 'source' ? (
            isLoadingSource && sourceCode === null ? (
              <div className="space-y-2.5 py-3" aria-busy="true">
                <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                  Loading source for {item.path}…
                </p>
                <div className="h-3.5 bg-slate-100 dark:bg-slate-800 rounded w-11/12 animate-pulse" />
                <div className="h-3.5 bg-slate-100 dark:bg-slate-800 rounded w-full animate-pulse" />
                <div className="h-3.5 bg-slate-100 dark:bg-slate-800 rounded w-4/5 animate-pulse" />
                <div className="h-3.5 bg-slate-100 dark:bg-slate-800 rounded w-9/12 animate-pulse" />
              </div>
            ) : sourceError && sourceCode === null ? (
              <div className="p-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/40">
                <p className="text-xs font-semibold text-red-900 dark:text-red-200">
                  Unable to load source code
                </p>
                <p className="mt-1 text-xs text-red-700 dark:text-red-300 leading-relaxed">
                  {sourceError}
                </p>
                <button
                  type="button"
                  onClick={onRetrySource}
                  className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 text-xs font-medium text-red-800 dark:text-red-200 hover:bg-red-50 dark:hover:bg-red-950/60"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
              </div>
            ) : sourceCode !== null ? (
              <PythonSourceViewer
                filePath={item.path}
                content={sourceCode}
                isExpanded={isSourceWide}
                onToggleExpand={() => setIsSourceWide((w) => !w)}
              />
            ) : null
          ) : isGenerating && !explanation ? (
            <div className="space-y-3 py-2" aria-busy="true">
              <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                Generating {activeTab} explanation for {ROLE_LABELS[role]}…
              </p>
              <div className="h-3.5 bg-slate-100 dark:bg-slate-800 rounded w-11/12 animate-pulse" />
              <div className="h-3.5 bg-slate-100 dark:bg-slate-800 rounded w-full animate-pulse" />
              <div className="h-3.5 bg-slate-100 dark:bg-slate-800 rounded w-4/5 animate-pulse" />
              {activeTab === 'detailed' && (
                <>
                  <div className="h-3.5 bg-slate-100 dark:bg-slate-800 rounded w-10/12 animate-pulse mt-3" />
                  <div className="h-3.5 bg-slate-100 dark:bg-slate-800 rounded w-full animate-pulse" />
                </>
              )}
            </div>
          ) : generationError && !explanation ? (
            <div className="p-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/40">
              <p className="text-xs font-semibold text-red-900 dark:text-red-200">
                Explanation generation failed
              </p>
              <p className="mt-1 text-xs text-red-700 dark:text-red-300 leading-relaxed">
                {generationError}
              </p>
              <button
                type="button"
                onClick={onRetryExplain}
                className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 text-xs font-medium text-red-800 dark:text-red-200 hover:bg-red-50 dark:hover:bg-red-950/60"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry generation</span>
              </button>
            </div>
          ) : explanation ? (
            <div>
              <MarkdownProse content={explanation.text} />

              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px] text-slate-400 dark:text-slate-500">
                <span>
                  Cached · {explanation.provider === 'gemini' ? 'Gemini' : 'Local LLM'} ·{' '}
                  <span className="font-mono">{explanation.model}</span>
                </span>
                {activeTab === 'summary' && (
                  <button
                    type="button"
                    onClick={() => onChangeTab('detailed')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 whitespace-nowrap"
                  >
                    <span>Read detailed</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          ) : null}
        </section>

        <hr className="border-slate-200 dark:border-slate-800" />

        {/* Used By List */}
        <section>
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
              Used by
            </h3>
            <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
              {item.usedBy.length}
            </span>
          </div>
          {item.usedBy.length === 0 ? (
            <p className="text-xs text-slate-400 dark:text-slate-500">
              No internal files import this module.
            </p>
          ) : (
            <div className="space-y-1">
              {item.usedBy.map((callerPath) => {
                const caller = repo.items[callerPath];
                return (
                  <button
                    key={callerPath}
                    type="button"
                    onClick={() => onSelectFile(callerPath)}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-slate-200/80 dark:border-slate-800 hover:border-teal-400 dark:hover:border-teal-600 hover:bg-teal-50/40 dark:hover:bg-teal-950/35 text-left transition-colors group"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {caller?.isEntryPoint && (
                        <Compass className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                      )}
                      <span className="font-mono text-xs text-slate-800 dark:text-slate-200 group-hover:text-teal-900 dark:group-hover:text-teal-200 truncate">
                        {callerPath}
                      </span>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 group-hover:text-teal-600 dark:group-hover:text-teal-400 shrink-0" />
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Uses List */}
        <section>
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
              Uses
            </h3>
            <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
              {item.uses.length}
            </span>
          </div>
          {item.uses.length === 0 ? (
            <p className="text-xs text-slate-400 dark:text-slate-500">
              Does not import any other files in scope.
            </p>
          ) : (
            <div className="space-y-1">
              {item.uses.map((depPath) => {
                const dep = repo.items[depPath];
                return (
                  <button
                    key={depPath}
                    type="button"
                    onClick={() => onSelectFile(depPath)}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-slate-200/80 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 hover:bg-blue-50/40 dark:hover:bg-blue-950/35 text-left transition-colors group"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {dep?.isEntryPoint && (
                        <Compass className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                      )}
                      <span className="font-mono text-xs text-slate-800 dark:text-slate-200 group-hover:text-blue-900 dark:group-hover:text-blue-200 truncate">
                        {depPath}
                      </span>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 group-hover:text-blue-600 dark:group-hover:text-blue-400 shrink-0" />
                  </button>
                );
              })}
            </div>
          )}

          {/* Boundary-crossing dependencies when a subset filter is active */}
          {item.outsideSubsetUses.length > 0 && (
            <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Crosses subset boundary ({item.outsideSubsetUses.length})
              </p>
              <div className="space-y-1">
                {item.outsideSubsetUses.map((extPath) => (
                  <div
                    key={extPath}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 text-xs"
                  >
                    <span className="font-mono text-slate-600 dark:text-slate-300 truncate">
                      {extPath}
                    </span>
                    <button
                      type="button"
                      onClick={() => onIncludeOutsidePrefix(extPath)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 shrink-0 whitespace-nowrap"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Include</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Extracted Symbols & External Dependencies Metadata */}
        <section className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-3 text-xs">
          {item.externalPackages.length > 0 && (
            <div>
              <span className="font-medium text-slate-700 dark:text-slate-300">
                External packages:{' '}
              </span>
              <span className="font-mono text-slate-500 dark:text-slate-400">
                {item.externalPackages.join(' · ')}
              </span>
            </div>
          )}
          {item.symbols.classes.length > 0 && (
            <div>
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Classes:{' '}
              </span>
              <span className="font-mono text-slate-500 dark:text-slate-400">
                {item.symbols.classes.join(' · ')}
              </span>
            </div>
          )}
          {item.symbols.functions.length > 0 && (
            <div>
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Functions:{' '}
              </span>
              <span className="font-mono text-slate-500 dark:text-slate-400">
                {item.symbols.functions.join(' · ')}
              </span>
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
