import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  FolderGit2,
  GitFork,
  ListTree,
  Moon,
  Search,
  Sparkles,
  Square,
  Star,
  Sun,
  X,
} from 'lucide-react';
import {
  fetchFileSource,
  fetchOrGenerateExplanation,
  fetchReposIndex,
  fetchThemePreference,
  loadRepoById,
  openSampleRepo,
  patchRepoUiState,
  updateRepoSubset,
  updateThemePreference,
} from './client/api';
import { CanvasViewport } from './client/components/CanvasViewport';
import {
  InspectorPanel,
  type InspectorTab,
} from './client/components/InspectorPanel';
import { OpenRepoModal } from './client/components/OpenRepoModal';
import { ProviderModal } from './client/components/ProviderModal';
import { SubsetModal } from './client/components/SubsetModal';
import { UnsupportedModal } from './client/components/UnsupportedModal';
import type {
  CanvasMode,
  ExplanationLevel,
  ExplanationRecord,
  RepoModel,
  RepoStateResponse,
  RepoSummary,
  RepoUiState,
  Role,
  ThemeMode,
} from './shared/types';

const LAST_REPO_STORAGE_KEY = 'explainer:lastRepoId';
const THEME_STORAGE_KEY = 'explainer:theme';

function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'dark';
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [repo, setRepo] = useState<RepoModel | null>(null);
  const [uiState, setUiState] = useState<RepoUiState | null>(null);
  const [cachedExplanations, setCachedExplanations] = useState<
    Record<string, ExplanationRecord>
  >({});
  const [recentRepos, setRecentRepos] = useState<RepoSummary[]>([]);

  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  // On-demand explanation request tracking
  const [generatingKeys, setGeneratingKeys] = useState<Record<string, boolean>>({});
  const [generationErrors, setGenerationErrors] = useState<Record<string, string>>({});

  // Inspector tab ('summary' | 'detailed' | 'source') & on-demand source code cache
  const [showSource, setShowSource] = useState(false);
  const [cachedSources, setCachedSources] = useState<Record<string, string>>({});
  const [loadingSourceKeys, setLoadingSourceKeys] = useState<Record<string, boolean>>({});
  const [sourceErrors, setSourceErrors] = useState<Record<string, string>>({});

  // Non-blocking background summary batch state
  const [batchStatus, setBatchStatus] = useState<{
    running: boolean;
    repoId: string;
    role: Role;
    total: number;
    completed: number;
    currentFile: string | null;
    error: string | null;
  } | null>(null);

  // Modals
  const [showOpenModal, setShowOpenModal] = useState(false);
  const [showProviderModal, setShowProviderModal] = useState(false);
  const [showSubsetModal, setShowSubsetModal] = useState(false);
  const [showUnsupportedModal, setShowUnsupportedModal] = useState(false);

  const persistTimerRef = useRef<number | null>(null);
  const batchRunIdRef = useRef(0);
  const cachedExplanationsRef = useRef(cachedExplanations);
  cachedExplanationsRef.current = cachedExplanations;

  // Apply theme class to <html> and persist to localStorage
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage quota errors
    }
  }, [theme]);

  const handleSetTheme = useCallback((nextTheme: ThemeMode) => {
    setTheme(nextTheme);
    updateThemePreference(nextTheme).catch(() => {
      // localStorage already persisted immediately
    });
  }, []);

  const refreshReposIndex = useCallback(async () => {
    try {
      const idx = await fetchReposIndex();
      setRecentRepos(idx.repos);
      return idx;
    } catch {
      return { lastOpenedRepoId: null, repos: [] };
    }
  }, []);

  const applyRepoState = useCallback((data: RepoStateResponse) => {
    batchRunIdRef.current += 1;
    setBatchStatus(null);
    setRepo(data.repo);
    setUiState(data.uiState);
    setCachedExplanations(data.cachedExplanations);
    setGenerationErrors({});
    setCachedSources({});
    setSourceErrors({});
    setShowSource(false);
    setSearchQuery('');
    try {
      localStorage.setItem(LAST_REPO_STORAGE_KEY, data.repo.repoId);
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  // Restore last opened repository & server theme preference on launch
  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        const [idx, serverThemeRes] = await Promise.all([
          fetchReposIndex(),
          fetchThemePreference().catch(() => null),
        ]);
        if (cancelled) return;
        setRecentRepos(idx.repos);

        // Adopt server-persisted theme if localStorage did not already hold an explicit preference
        if (serverThemeRes) {
          let hasLocal = false;
          try {
            const local = localStorage.getItem(THEME_STORAGE_KEY);
            hasLocal = local === 'light' || local === 'dark';
          } catch {
            hasLocal = false;
          }
          if (!hasLocal) {
            setTheme(serverThemeRes.theme);
          }
        }

        const storedId = (() => {
          try {
            return localStorage.getItem(LAST_REPO_STORAGE_KEY);
          } catch {
            return null;
          }
        })();

        const targetId = storedId || idx.lastOpenedRepoId;
        if (targetId) {
          try {
            const loaded = await loadRepoById(targetId);
            if (!cancelled) {
              applyRepoState(loaded);
            }
          } catch {
            // Cached repo might have been deleted from disk
          }
        }
      } catch (err) {
        if (!cancelled) {
          setBootstrapError(
            err instanceof Error ? err.message : 'Failed to initialize workspace',
          );
        }
      } finally {
        if (!cancelled) {
          setIsBootstrapping(false);
        }
      }
    }

    init();
    return () => {
      cancelled = true;
    };
  }, [applyRepoState]);

  const schedulePersistUiState = useCallback(
    (repoId: string, nextState: RepoUiState) => {
      if (persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
      }
      persistTimerRef.current = window.setTimeout(() => {
        patchRepoUiState(repoId, nextState).catch(() => {
          // Non-fatal background persistence retry on next change
        });
      }, 150);
    },
    [],
  );

  const updateUiState = useCallback(
    (updater: (prev: RepoUiState) => RepoUiState) => {
      setUiState((prev) => {
        if (!prev || !repo) return prev;
        const next = updater(prev);
        schedulePersistUiState(repo.repoId, next);
        return next;
      });
    },
    [repo, schedulePersistUiState],
  );

  // On-demand explanation trigger when (selectedPath, role, level) changes
  const selectedPath = uiState?.lastSelectedPath ?? null;
  const activeRole = uiState?.role ?? 'junior-dev';
  const activeLevel = uiState?.level ?? 'summary';
  const activeTab: InspectorTab = showSource ? 'source' : activeLevel;
  const activeExpKey = selectedPath
    ? `${selectedPath}::${activeRole}::${activeLevel}`
    : null;
  const selectedItem = repo && selectedPath ? repo.items[selectedPath] ?? null : null;
  const activeSourceKey =
    repo && selectedItem ? `${repo.repoId}::${selectedItem.path}::${selectedItem.contentHash}` : null;

  const triggerLoadSource = useCallback(
    async (
      targetRepoId: string,
      filePath: string,
      contentHash: string,
      forceRetry = false,
    ) => {
      const key = `${targetRepoId}::${filePath}::${contentHash}`;
      if (!forceRetry && cachedSources[key] !== undefined) return;
      if (loadingSourceKeys[key]) return;

      setLoadingSourceKeys((prev) => ({ ...prev, [key]: true }));
      setSourceErrors((prev) => {
        if (!prev[key]) return prev;
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });

      try {
        const res = await fetchFileSource(targetRepoId, filePath);
        setCachedSources((prev) => ({
          ...prev,
          [key]: res.content,
        }));
      } catch (err) {
        setSourceErrors((prev) => ({
          ...prev,
          [key]: err instanceof Error ? err.message : 'Failed to load file source',
        }));
      } finally {
        setLoadingSourceKeys((prev) => {
          const copy = { ...prev };
          delete copy[key];
          return copy;
        });
      }
    },
    [cachedSources, loadingSourceKeys],
  );

  useEffect(() => {
    if (!showSource || !repo || !selectedItem || !activeSourceKey) return;
    if (cachedSources[activeSourceKey] !== undefined) return;
    if (loadingSourceKeys[activeSourceKey]) return;
    if (sourceErrors[activeSourceKey]) return;

    triggerLoadSource(repo.repoId, selectedItem.path, selectedItem.contentHash);
  }, [
    showSource,
    repo,
    selectedItem,
    activeSourceKey,
    cachedSources,
    loadingSourceKeys,
    sourceErrors,
    triggerLoadSource,
  ]);

  const triggerExplainIfNeeded = useCallback(
    async (
      targetRepoId: string,
      filePath: string,
      role: Role,
      level: ExplanationLevel,
      forceRetry = false,
    ) => {
      const key = `${filePath}::${role}::${level}`;
      if (!forceRetry && cachedExplanations[key]) return;
      if (generatingKeys[key]) return;

      setGeneratingKeys((prev) => ({ ...prev, [key]: true }));
      setGenerationErrors((prev) => {
        if (!prev[key]) return prev;
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });

      try {
        const res = await fetchOrGenerateExplanation(
          targetRepoId,
          filePath,
          role,
          level,
        );
        setCachedExplanations((prev) => ({
          ...prev,
          [key]: res.explanation,
        }));
      } catch (err) {
        setGenerationErrors((prev) => ({
          ...prev,
          [key]: err instanceof Error ? err.message : 'Failed to generate explanation',
        }));
      } finally {
        setGeneratingKeys((prev) => {
          const copy = { ...prev };
          delete copy[key];
          return copy;
        });
      }
    },
    [cachedExplanations, generatingKeys],
  );

  useEffect(() => {
    if (!repo || !selectedPath || !activeExpKey) return;
    if (cachedExplanations[activeExpKey]) return;
    if (generatingKeys[activeExpKey]) return;
    if (generationErrors[activeExpKey]) return;

    triggerExplainIfNeeded(repo.repoId, selectedPath, activeRole, activeLevel);
  }, [
    repo,
    selectedPath,
    activeRole,
    activeLevel,
    activeExpKey,
    cachedExplanations,
    generatingKeys,
    generationErrors,
    triggerExplainIfNeeded,
  ]);

  const handleSelectFile = useCallback(
    (filePath: string) => {
      updateUiState((prev) => {
        if (prev.lastSelectedPath === filePath) return prev;
        const baseHistory = prev.historyStack.slice(0, prev.historyIndex + 1);
        const nextHistory = [...baseHistory, filePath];
        return {
          ...prev,
          lastSelectedPath: filePath,
          historyStack: nextHistory,
          historyIndex: nextHistory.length - 1,
        };
      });
    },
    [updateUiState],
  );

  const handleGoBack = useCallback(() => {
    updateUiState((prev) => {
      if (prev.historyIndex <= 0) return prev;
      const nextIndex = prev.historyIndex - 1;
      const targetPath = prev.historyStack[nextIndex] ?? null;
      return {
        ...prev,
        historyIndex: nextIndex,
        lastSelectedPath: targetPath,
      };
    });
  }, [updateUiState]);

  const handleToggleFavorite = useCallback(
    (filePath: string) => {
      updateUiState((prev) => {
        const exists = prev.favorites.includes(filePath);
        const nextFavs = exists
          ? prev.favorites.filter((f) => f !== filePath)
          : [...prev.favorites, filePath];
        return { ...prev, favorites: nextFavs };
      });
    },
    [updateUiState],
  );

  const handleToggleDir = useCallback(
    (dirPath: string) => {
      updateUiState((prev) => {
        const exists = prev.collapsedDirs.includes(dirPath);
        const nextDirs = exists
          ? prev.collapsedDirs.filter((d) => d !== dirPath)
          : [...prev.collapsedDirs, dirPath];
        return { ...prev, collapsedDirs: nextDirs };
      });
    },
    [updateUiState],
  );

  const handleChangeViewMode = (viewMode: CanvasMode) => {
    updateUiState((prev) => ({ ...prev, viewMode }));
  };

  const handleChangeRole = (role: Role) => {
    setShowSource(false);
    updateUiState((prev) => ({ ...prev, role }));
  };

  const handleChangeTab = (tab: InspectorTab) => {
    if (tab === 'source') {
      setShowSource(true);
    } else {
      setShowSource(false);
      updateUiState((prev) => ({ ...prev, level: tab }));
    }
  };

  const handleToggleFavoritesOnly = () => {
    updateUiState((prev) => ({ ...prev, favoritesOnly: !prev.favoritesOnly }));
  };

  const handleApplySubset = async (prefixes: string[]) => {
    if (!repo) return;
    const updated = await updateRepoSubset(repo.repoId, prefixes);
    applyRepoState(updated);
    refreshReposIndex();
  };

  const handleIncludeOutsideFile = async (outsidePath: string) => {
    if (!repo) return;
    const dir = outsidePath.includes('/')
      ? outsidePath.split('/').slice(0, -1).join('/')
      : outsidePath;
    const nextPrefixes = Array.from(new Set([...repo.subsetPrefixes, dir]));
    await handleApplySubset(nextPrefixes);
  };

  const handleLoadSampleDirect = async () => {
    setBootstrapError(null);
    setIsBootstrapping(true);
    try {
      const state = await openSampleRepo();
      applyRepoState(state);
      refreshReposIndex();
    } catch (err) {
      setBootstrapError(
        err instanceof Error ? err.message : 'Failed to open sample repository',
      );
    } finally {
      setIsBootstrapping(false);
    }
  };

  const searchMatches = useMemo(() => {
    if (!repo || !searchQuery.trim()) return [];
    const q = searchQuery.trim().toLowerCase();
    return Object.values(repo.items)
      .filter((item) => item.path.toLowerCase().includes(q))
      .sort((a, b) => a.path.localeCompare(b.path))
      .slice(0, 12);
  }, [repo, searchQuery]);

  const uncachedSummaryPaths = useMemo(() => {
    if (!repo) return [];
    return Object.values(repo.items)
      .filter((item) => !cachedExplanations[`${item.path}::${activeRole}::summary`])
      .sort((a, b) => {
        if (a.isEntryPoint !== b.isEntryPoint) return a.isEntryPoint ? -1 : 1;
        return a.path.localeCompare(b.path);
      })
      .map((item) => item.path);
  }, [repo, activeRole, cachedExplanations]);

  const handleStopBackgroundSummaries = useCallback(() => {
    batchRunIdRef.current += 1;
    setBatchStatus((prev) =>
      prev ? { ...prev, running: false, currentFile: null } : null,
    );
  }, []);

  const handleStartBackgroundSummaries = useCallback(async () => {
    if (!repo || uncachedSummaryPaths.length === 0) return;

    const runId = ++batchRunIdRef.current;
    const targetRepoId = repo.repoId;
    const targetRole = activeRole;
    const queue = [...uncachedSummaryPaths];
    const total = queue.length;

    setBatchStatus({
      running: true,
      repoId: targetRepoId,
      role: targetRole,
      total,
      completed: 0,
      currentFile: queue[0] ?? null,
      error: null,
    });

    let completed = 0;

    for (const filePath of queue) {
      if (batchRunIdRef.current !== runId) return;

      const cacheKey = `${filePath}::${targetRole}::summary`;
      if (cachedExplanationsRef.current[cacheKey]) {
        completed += 1;
        setBatchStatus((prev) =>
          prev && batchRunIdRef.current === runId
            ? { ...prev, completed }
            : prev,
        );
        continue;
      }

      setBatchStatus((prev) =>
        prev && batchRunIdRef.current === runId
          ? { ...prev, currentFile: filePath }
          : prev,
      );

      try {
        const res = await fetchOrGenerateExplanation(
          targetRepoId,
          filePath,
          targetRole,
          'summary',
        );
        if (batchRunIdRef.current !== runId) return;

        setCachedExplanations((prev) => ({
          ...prev,
          [cacheKey]: res.explanation,
        }));
        completed += 1;
        setBatchStatus((prev) =>
          prev && batchRunIdRef.current === runId
            ? { ...prev, completed }
            : prev,
        );
      } catch (err) {
        if (batchRunIdRef.current !== runId) return;
        const msg = err instanceof Error ? err.message : 'Generation failed';
        setBatchStatus((prev) =>
          prev && batchRunIdRef.current === runId
            ? {
                ...prev,
                running: false,
                currentFile: null,
                error: msg,
              }
            : prev,
        );
        return;
      }
    }

    if (batchRunIdRef.current === runId) {
      setBatchStatus((prev) =>
        prev
          ? {
              ...prev,
              running: false,
              currentFile: null,
              completed: total,
            }
          : null,
      );
    }
  }, [repo, activeRole, uncachedSummaryPaths]);

  const activeExplanation = activeExpKey ? cachedExplanations[activeExpKey] ?? null : null;
  const activeIsGenerating = activeExpKey ? Boolean(generatingKeys[activeExpKey]) : false;
  const activeGenError = activeExpKey ? generationErrors[activeExpKey] ?? null : null;
  const activeSourceCode = activeSourceKey ? cachedSources[activeSourceKey] ?? null : null;
  const activeIsLoadingSource = activeSourceKey ? Boolean(loadingSourceKeys[activeSourceKey]) : false;
  const activeSourceError = activeSourceKey ? sourceErrors[activeSourceKey] ?? null : null;

  const canGoBack = Boolean(uiState && uiState.historyIndex > 0);
  const historyCount = uiState ? Math.max(0, uiState.historyIndex) : 0;

  const renderThemeSwitch = () => (
    <div
      role="group"
      aria-label="Color theme"
      className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700"
    >
      <button
        type="button"
        onClick={() => handleSetTheme('dark')}
        aria-pressed={theme === 'dark'}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
          theme === 'dark'
            ? 'bg-slate-900 text-white shadow-sm'
            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
        }`}
      >
        <Moon className="w-3.5 h-3.5" />
        <span>Dark</span>
      </button>
      <button
        type="button"
        onClick={() => handleSetTheme('light')}
        aria-pressed={theme === 'light'}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
          theme === 'light'
            ? 'bg-white text-slate-950 shadow-sm'
            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
        }`}
      >
        <Sun className="w-3.5 h-3.5" />
        <span>Light</span>
      </button>
    </div>
  );

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Top Bar (Strict 3-zone contract) */}
      <header className="h-14 px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-8 shrink-0">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
          }}
          className="text-lg font-bold tracking-tight text-slate-950 dark:text-white whitespace-nowrap shrink-0"
        >
          Explainer
        </a>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
          {repo && (
            <>
              <button
                type="button"
                onClick={() => setShowSubsetModal(true)}
                className="hover:text-slate-950 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                Subset Scope
              </button>
              <button
                type="button"
                onClick={() => setShowUnsupportedModal(true)}
                className="hover:text-slate-950 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                Skipped Files
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setShowProviderModal(true)}
            className="hover:text-slate-950 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Model Provider
          </button>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setShowOpenModal(true)}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 rounded-lg hover:bg-slate-800 dark:hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          >
            Open Repository
          </button>
        </div>
      </header>

      {/* Main Content */}
      {isBootstrapping ? (
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="text-center space-y-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Restoring workspace…
            </p>
          </div>
        </div>
      ) : !repo || !uiState ? (
        /* Initial Onboarding Screen when no repository is currently active */
        <main className="flex-1 overflow-y-auto flex items-center justify-center p-6">
          <div className="w-full max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 md:p-10 shadow-sm space-y-8">
            <div className="flex items-start justify-between gap-6">
              <div className="max-w-xl">
                <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-950 dark:text-white text-balance">
                  Understand any Python codebase at three levels of depth
                </h1>
                <p className="mt-3 text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
                  Point Explainer at a local repository to map its modules, entry points, and dependencies onto a navigable canvas—then generate on-demand explanations calibrated for non-technical readers, junior developers, or senior engineers.
                </p>
              </div>
              <div className="shrink-0">{renderThemeSwitch()}</div>
            </div>

            {bootstrapError && (
              <div className="p-3.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-800 dark:text-red-200">
                {bootstrapError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setShowOpenModal(true)}
                className="px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <FolderGit2 className="w-4 h-4" />
                <span>Open Repository</span>
              </button>

              <button
                type="button"
                onClick={handleLoadSampleDirect}
                className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>Explore Sample ML Repo</span>
              </button>
            </div>

            {recentRepos.length > 0 && (
              <div className="pt-6 border-t border-slate-200 dark:border-slate-800">
                <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
                  Cached repositories
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {recentRepos.slice(0, 4).map((r) => (
                    <button
                      key={r.repoId}
                      type="button"
                      onClick={async () => {
                        const loaded = await loadRepoById(r.repoId);
                        applyRepoState(loaded);
                      }}
                      className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-left transition-colors"
                    >
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {r.name}
                      </div>
                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                        {r.supportedFileCount} files · {r.entryPointCount} entry points
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </main>
      ) : (
        <>
          {/* Workspace Toolbar */}
          <div className="px-5 py-2.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 shrink-0">
            {/* Repo Name + Clean Unboxed Metadata */}
            <div className="flex items-center gap-3 min-w-0">
              <span className="text-sm font-semibold text-slate-950 dark:text-white truncate max-w-[200px]">
                {repo.name}
              </span>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                /
              </span>
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap overflow-hidden">
                <span>{repo.supportedFileCount} Python files</span>
                <span aria-hidden="true">·</span>
                <span>{repo.entryPoints.length} entry points</span>
                {repo.unsupportedFileCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => setShowUnsupportedModal(true)}
                      className="hover:text-slate-800 dark:hover:text-slate-200 underline decoration-slate-300 dark:decoration-slate-700 underline-offset-2"
                    >
                      {repo.unsupportedFileCount} skipped
                    </button>
                  </>
                )}
                {repo.subsetPrefixes.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => setShowSubsetModal(true)}
                      className="font-mono text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      Subset: {repo.subsetPrefixes.join(', ')}
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Canvas, Role & Theme Controls */}
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Quick Jump Search */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Jump to file…"
                  aria-label="Filter or jump to file"
                  className="w-44 pl-8 pr-7 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}

                {searchFocused && searchMatches.length > 0 && (
                  <div className="absolute right-0 mt-1 w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg z-40 py-1 max-h-64 overflow-y-auto thin-scrollbar">
                    {searchMatches.map((m) => (
                      <button
                        key={m.path}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSelectFile(m.path);
                          setSearchFocused(false);
                        }}
                        className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-mono text-slate-800 dark:text-slate-200 truncate">
                          {m.path}
                        </span>
                        <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                          {m.lineCount}L
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* View Mode Switcher */}
              <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => handleChangeViewMode('tree')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    uiState.viewMode === 'tree'
                      ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <ListTree className="w-3.5 h-3.5" />
                  <span>Tree</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleChangeViewMode('graph')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    uiState.viewMode === 'graph'
                      ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <GitFork className="w-3.5 h-3.5" />
                  <span>Graph</span>
                </button>
              </div>

              {/* Favorites Filter Toggle */}
              <button
                type="button"
                onClick={handleToggleFavoritesOnly}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  uiState.favoritesOnly
                    ? 'border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                <Star
                  className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400"
                  fill={uiState.favoritesOnly ? 'currentColor' : 'none'}
                />
                <span>Favorites</span>
                <span className="tabular-nums text-slate-500 dark:text-slate-400">
                  ({uiState.favorites.length})
                </span>
              </button>

              {/* Audience Role Switcher */}
              <div
                role="group"
                aria-label="Explanation audience role"
                className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700"
              >
                {(
                  [
                    ['non-technical', 'Non-technical'],
                    ['junior-dev', 'Junior dev'],
                    ['senior-eng', 'Senior engineer'],
                  ] as const
                ).map(([roleKey, label]) => (
                  <button
                    key={roleKey}
                    type="button"
                    onClick={() => handleChangeRole(roleKey)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      uiState.role === roleKey
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Background Summarize All Trigger */}
              {batchStatus?.running && batchStatus.repoId === repo.repoId ? (
                <button
                  type="button"
                  onClick={handleStopBackgroundSummaries}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200 text-xs font-medium hover:bg-blue-100 dark:hover:bg-blue-950 transition-colors whitespace-nowrap shrink-0 tabular-nums"
                  title="Stop background summary generation"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>
                    Stop ({Math.min(batchStatus.completed + 1, batchStatus.total)}/{batchStatus.total})
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={uncachedSummaryPaths.length === 0}
                  onClick={handleStartBackgroundSummaries}
                  title={
                    uncachedSummaryPaths.length === 0
                      ? 'All files already have cached summaries for this role'
                      : `Generate summaries in the background for ${uncachedSummaryPaths.length} uncached files`
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    uncachedSummaryPaths.length === 0
                      ? 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-400 dark:text-slate-500 cursor-default'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-blue-400 dark:hover:border-blue-600 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  {uncachedSummaryPaths.length === 0 ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>All summarized</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>Summarize all ({uncachedSummaryPaths.length})</span>
                    </>
                  )}
                </button>
              )}

              {/* Theme Switcher */}
              {renderThemeSwitch()}
            </div>
          </div>

          {/* Split Canvas + Inspector */}
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
            <div className="relative flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
              <CanvasViewport
                repo={repo}
                mode={uiState.viewMode}
                theme={theme}
                selectedPath={selectedPath}
                role={uiState.role}
                favorites={uiState.favorites}
                favoritesOnly={uiState.favoritesOnly}
                collapsedDirs={uiState.collapsedDirs}
                searchQuery={searchQuery}
                cachedExplanations={cachedExplanations}
                onSelectFile={handleSelectFile}
                onToggleFavorite={handleToggleFavorite}
                onToggleDir={handleToggleDir}
                onClearFilters={() => {
                  setSearchQuery('');
                  updateUiState((prev) => ({ ...prev, favoritesOnly: false }));
                }}
              />

              {/* Non-blocking Background Summary Progress HUD */}
              {batchStatus && batchStatus.repoId === repo.repoId && (
                <div
                  role="status"
                  aria-live="polite"
                  className="absolute bottom-4 right-4 z-30 w-80 max-w-[calc(100%-2rem)] bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700/90 rounded-lg shadow-lg p-3 backdrop-blur-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                        {batchStatus.running
                          ? `Generating summary ${Math.min(batchStatus.completed + 1, batchStatus.total)} of ${batchStatus.total}`
                          : batchStatus.error
                            ? `Stopped at ${batchStatus.completed} of ${batchStatus.total}`
                            : `Cached ${batchStatus.completed} summaries`}
                      </div>
                      {batchStatus.currentFile && (
                        <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {batchStatus.currentFile}
                        </div>
                      )}
                      {batchStatus.error && (
                        <div className="mt-1 text-[11px] text-red-700 dark:text-red-300 line-clamp-2">
                          {batchStatus.error}
                        </div>
                      )}
                    </div>

                    {batchStatus.running ? (
                      <button
                        type="button"
                        onClick={handleStopBackgroundSummaries}
                        className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                      >
                        Stop
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setBatchStatus(null)}
                        aria-label="Dismiss progress"
                        className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full origin-left transition-transform duration-200 ${
                        batchStatus.error
                          ? 'bg-red-500'
                          : batchStatus.running
                            ? 'bg-blue-600 dark:bg-blue-500'
                            : 'bg-emerald-600 dark:bg-emerald-500'
                      }`}
                      style={{
                        transform: `scaleX(${
                          batchStatus.total > 0
                            ? batchStatus.completed / batchStatus.total
                            : 1
                        })`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            <InspectorPanel
              repo={repo}
              item={selectedItem}
              role={uiState.role}
              activeTab={activeTab}
              canGoBack={canGoBack}
              historyCount={historyCount}
              isFavorite={Boolean(selectedPath && uiState.favorites.includes(selectedPath))}
              explanation={activeExplanation}
              isGenerating={activeIsGenerating}
              generationError={activeGenError}
              sourceCode={activeSourceCode}
              isLoadingSource={activeIsLoadingSource}
              sourceError={activeSourceError}
              onGoBack={handleGoBack}
              onSelectFile={handleSelectFile}
              onToggleFavorite={handleToggleFavorite}
              onChangeTab={handleChangeTab}
              onRetryExplain={() => {
                if (repo && selectedPath) {
                  triggerExplainIfNeeded(
                    repo.repoId,
                    selectedPath,
                    activeRole,
                    activeLevel,
                    true,
                  );
                }
              }}
              onRetrySource={() => {
                if (repo && selectedItem) {
                  triggerLoadSource(
                    repo.repoId,
                    selectedItem.path,
                    selectedItem.contentHash,
                    true,
                  );
                }
              }}
              onIncludeOutsidePrefix={handleIncludeOutsideFile}
            />
          </div>
        </>
      )}

      {/* Modals */}
      <OpenRepoModal
        isOpen={showOpenModal}
        canClose={true}
        recentRepos={recentRepos}
        onClose={() => setShowOpenModal(false)}
        onRepoLoaded={applyRepoState}
        onRecentReposChanged={() => {
          refreshReposIndex();
        }}
      />

      <ProviderModal
        isOpen={showProviderModal}
        onClose={() => setShowProviderModal(false)}
        onSaved={() => {}}
      />

      {repo && (
        <>
          <SubsetModal
            isOpen={showSubsetModal}
            currentPrefixes={repo.subsetPrefixes}
            onClose={() => setShowSubsetModal(false)}
            onApply={handleApplySubset}
          />
          <UnsupportedModal
            isOpen={showUnsupportedModal}
            files={repo.unsupportedFiles}
            totalCount={repo.unsupportedFileCount}
            onClose={() => setShowUnsupportedModal(false)}
          />
        </>
      )}
    </div>
  );
}
