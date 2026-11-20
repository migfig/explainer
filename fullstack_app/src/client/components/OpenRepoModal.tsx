import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Folder,
  FolderOpen,
  HardDrive,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { BrowseResponse, RepoStateResponse, RepoSummary } from '../../shared/types';
import {
  browseFsPath,
  deleteRepoById,
  loadRepoById,
  openDiskRepo,
  openSampleRepo,
  uploadFolderRepo,
} from '../api';

interface OpenRepoModalProps {
  isOpen: boolean;
  canClose: boolean;
  recentRepos: RepoSummary[];
  onClose: () => void;
  onRepoLoaded: (state: RepoStateResponse) => void;
  onRecentReposChanged: () => void;
}

const SKIP_UPLOAD_DIRS = new Set([
  '.git',
  'node_modules',
  '__pycache__',
  '.venv',
  'venv',
  'dist',
  'build',
  '.mypy_cache',
  '.pytest_cache',
]);

export function OpenRepoModal({
  isOpen,
  canClose,
  recentRepos,
  onClose,
  onRepoLoaded,
  onRecentReposChanged,
}: OpenRepoModalProps) {
  const [diskPath, setDiskPath] = useState('');
  const [subsetText, setSubsetText] = useState('');
  const [showBrowser, setShowBrowser] = useState(false);
  const [browseData, setBrowseData] = useState<BrowseResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setError(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const parseSubsets = (): string[] =>
    subsetText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const handleOpenDisk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!diskPath.trim()) {
      setError('Enter a repository directory path or browse to select one.');
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const state = await openDiskRepo(diskPath.trim(), parseSubsets());
      onRepoLoaded(state);
      onRecentReposChanged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open repository');
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenSample = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const state = await openSampleRepo();
      onRepoLoaded(state);
      onRecentReposChanged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open sample repository');
    } finally {
      setIsLoading(false);
    }
  };

  const handleReopenCached = async (repoId: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const state = await loadRepoById(repoId);
      onRepoLoaded(state);
      onRecentReposChanged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restore cached repository');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeleteCached = async (e: React.MouseEvent, repoId: string) => {
    e.stopPropagation();
    try {
      await deleteRepoById(repoId);
      onRecentReposChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete repository');
    }
  };

  const handleBrowse = async (targetPath?: string) => {
    setShowBrowser(true);
    setError(null);
    try {
      const data = await browseFsPath(targetPath);
      setBrowseData(data);
      setDiskPath(data.currentPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to browse directory');
    }
  };

  const handleFolderUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    setIsLoading(true);
    setError(null);

    try {
      const allFiles = Array.from(fileList);
      const firstRel = (allFiles[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '';
      const repoName = firstRel.split('/')[0] || 'uploaded-repo';

      const payloadFiles: Array<{ path: string; content: string }> = [];

      for (const file of allFiles) {
        const relRaw = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
        const parts = relRaw.split('/').filter(Boolean);
        const relPath = parts.length > 1 ? parts.slice(1).join('/') : parts[0];
        if (!relPath) continue;

        if (parts.some((p) => SKIP_UPLOAD_DIRS.has(p))) continue;
        if (file.size > 1024 * 1024) continue;

        if (relPath.endsWith('.py')) {
          const content = await file.text();
          payloadFiles.push({ path: relPath, content });
        } else {
          payloadFiles.push({ path: relPath, content: '' });
        }
      }

      const state = await uploadFolderRepo(repoName, payloadFiles, parseSubsets());
      onRepoLoaded(state);
      onRecentReposChanged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze selected folder');
    } finally {
      setIsLoading(false);
      if (folderInputRef.current) {
        folderInputRef.current.value = '';
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 dark:bg-black/70 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-950 dark:text-white">
              Open Python Repository
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Point Explainer at a local codebase to map its structure and generate explanations on demand.
            </p>
          </div>
          {canClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-6 overflow-y-auto thin-scrollbar space-y-6">
          {error && (
            <div className="p-3.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-800 dark:text-red-200 leading-relaxed">
              {error}
            </div>
          )}

          {/* Disk Path Form */}
          <form onSubmit={handleOpenDisk} className="space-y-3">
            <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
              Local repository path
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={diskPath}
                onChange={(e) => setDiskPath(e.target.value)}
                placeholder="/path/to/python-repository"
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
              <button
                type="button"
                onClick={() => handleBrowse(diskPath || undefined)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Browse</span>
              </button>
              <button
                type="submit"
                disabled={isLoading}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors"
              >
                {isLoading ? 'Analyzing…' : 'Analyze'}
              </button>
            </div>

            <div>
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                Optional subset directories (comma-separated, e.g. <span className="font-mono">models, training</span>)
              </label>
              <input
                type="text"
                value={subsetText}
                onChange={(e) => setSubsetText(e.target.value)}
                placeholder="Leave blank to analyze entire repository"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </form>

          {/* Interactive Server Filesystem Browser */}
          {showBrowser && browseData && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden bg-slate-50 dark:bg-slate-950">
              <div className="px-3 py-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {browseData.parentPath && (
                    <button
                      type="button"
                      onClick={() => handleBrowse(browseData.parentPath!)}
                      className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0"
                      title="Parent directory"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <span className="font-mono text-xs text-slate-700 dark:text-slate-200 truncate">
                    {browseData.currentPath}
                  </span>
                </div>
                {browseData.hasPythonFiles && (
                  <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                    Contains .py files
                  </span>
                )}
              </div>
              <div className="max-h-40 overflow-y-auto thin-scrollbar divide-y divide-slate-100 dark:divide-slate-800">
                {browseData.entries.length === 0 ? (
                  <p className="p-3 text-xs text-slate-400 dark:text-slate-500">
                    No subdirectories
                  </p>
                ) : (
                  browseData.entries.map((entry) => (
                    <button
                      key={entry.path}
                      type="button"
                      onClick={() => handleBrowse(entry.path)}
                      className="w-full px-3 py-1.5 flex items-center gap-2 text-left hover:bg-white dark:hover:bg-slate-900 text-xs text-slate-700 dark:text-slate-300"
                    >
                      <Folder className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                      <span className="font-mono truncate">{entry.name}</span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Alternative Ways: Browser Folder Picker & Sample Repo */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div>
              <input
                ref={folderInputRef}
                type="file"
                // @ts-expect-error webkitdirectory is standard in Chromium/WebKit/Firefox
                webkitdirectory=""
                directory=""
                multiple
                onChange={handleFolderUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={isLoading}
                onClick={() => folderInputRef.current?.click()}
                className="w-full p-3.5 rounded-lg border border-slate-200 dark:border-slate-700/90 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800/70 text-left transition-colors"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <Upload className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Select folder from computer</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Pick a local repository folder directly from your machine via the browser.
                </p>
              </button>
            </div>

            <button
              type="button"
              disabled={isLoading}
              onClick={handleOpenSample}
              className="w-full p-3.5 rounded-lg border border-slate-200 dark:border-slate-700/90 hover:border-blue-300 dark:hover:border-blue-600 hover:bg-blue-50/40 dark:hover:bg-blue-950/30 text-left transition-colors"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>Load sample ML repository</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Explore a real 18-file PyTorch sequence transformer training codebase.
              </p>
            </button>
          </div>

          {/* Recent Cached Repositories */}
          {recentRepos.length > 0 && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2.5">
                Recent cached repositories
              </h3>
              <div className="space-y-1.5">
                {recentRepos.map((repo) => (
                  <div
                    key={repo.repoId}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleReopenCached(repo.repoId)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleReopenCached(repo.repoId);
                      }
                    }}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <HardDrive className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {repo.name}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                        {repo.supportedFileCount} files · {repo.entryPointCount} entry points
                        {repo.rootPath ? ` · ${repo.rootPath}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteCached(e, repo.repoId)}
                      title="Remove cached repository"
                      aria-label={`Remove ${repo.name} from cache`}
                      className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/60 text-slate-400 hover:text-red-600 dark:hover:text-red-400 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
