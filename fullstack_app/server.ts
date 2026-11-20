import 'dotenv/config';
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  analyzeRepositoryFiles,
  normalizePosixPath,
  sha256,
  type RawRepoFile,
} from './src/server/analyzers/registry.ts';
import {
  buildExplanationKey,
  buildRepoId,
  buildRepoStateResponse,
  createDefaultUiState,
  deleteRepoBundle,
  getProviderConfig,
  getReposIndex,
  getThemePreference,
  loadRepoBundle,
  saveProviderConfig,
  saveRepoBundle,
  saveReposIndex,
  saveThemePreference,
  type PersistedRepoBundle,
} from './src/server/cache.ts';
import {
  browseDirectory,
  readRepoSourceFile,
  scanDirectoryForRepo,
} from './src/server/fsScanner.ts';
import { generateFileExplanation } from './src/server/llm.ts';
import type {
  ExplanationLevel,
  ExplanationRecord,
  ProviderConfig,
  RepoUiState,
  Role,
  ThemeMode,
} from './src/shared/types.ts';

const PORT = 3000;
const inflightExplanations = new Map<string, Promise<ExplanationRecord>>();

function arraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

async function openOrReuseDiskRepo(
  diskPath: string,
  subsetPrefixes: string[] = [],
  forceReanalyze = false,
): Promise<PersistedRepoBundle> {
  const normalizedSubsets = subsetPrefixes.map(normalizePosixPath).filter(Boolean);
  const { resolvedRoot, files } = await scanDirectoryForRepo(diskPath);
  const repoId = buildRepoId('disk', resolvedRoot);
  const existing = await loadRepoBundle(repoId);

  // Check if all supported files & subset filters match cache — zero re-analysis if unchanged
  if (existing && !forceReanalyze) {
    const subsetsMatch = arraysEqual(existing.model.subsetPrefixes, normalizedSubsets);
    if (subsetsMatch) {
      const currentPyFiles = files.filter((f) => f.path.endsWith('.py'));
      const allCachedMatch =
        currentPyFiles.length === Object.keys(existing.parsedCache).length &&
        currentPyFiles.every((f) => {
          const prev = existing.parsedCache[f.path];
          return prev && prev.contentHash === sha256(f.content);
        });

      if (allCachedMatch) {
        await saveRepoBundle(existing, true);
        return existing;
      }
    }
  }

  const { model, parsedCache } = analyzeRepositoryFiles({
    repoId,
    name: path.basename(resolvedRoot) || resolvedRoot,
    sourceType: 'disk',
    rootPath: resolvedRoot,
    rawFiles: files,
    subsetPrefixes: normalizedSubsets,
    previousModel: existing?.model,
    previousParsedCache: existing?.parsedCache,
  });

  // Preserve valid favorites & selection if still present in subset
  let uiState: RepoUiState;
  if (existing) {
    const validItems = new Set(Object.keys(model.items));
    const filteredFavorites = existing.uiState.favorites.filter((p) => validItems.has(p));
    const lastSelected =
      existing.uiState.lastSelectedPath && validItems.has(existing.uiState.lastSelectedPath)
        ? existing.uiState.lastSelectedPath
        : model.entryPoints[0] ?? Object.keys(model.items).sort()[0] ?? null;

    const validHistory = existing.uiState.historyStack.filter((p) => validItems.has(p));
    uiState = {
      ...existing.uiState,
      favorites: filteredFavorites,
      lastSelectedPath: lastSelected,
      historyStack: validHistory.length > 0 ? validHistory : lastSelected ? [lastSelected] : [],
      historyIndex:
        validHistory.length > 0
          ? Math.min(existing.uiState.historyIndex, validHistory.length - 1)
          : lastSelected
            ? 0
            : -1,
    };
  } else {
    uiState = createDefaultUiState(model);
  }

  const bundle: PersistedRepoBundle = {
    model,
    parsedCache,
    storedSources: {},
    explanations: existing?.explanations ?? {},
    uiState,
  };

  await saveRepoBundle(bundle, true);
  return bundle;
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '50mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/fs/browse', async (req, res) => {
    try {
      const targetPath = typeof req.query.path === 'string' ? req.query.path : undefined;
      const result = await browseDirectory(targetPath);
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to browse directory',
      });
    }
  });

  app.get('/api/repos', async (_req, res) => {
    try {
      const index = await getReposIndex();
      res.json(index);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to list repositories',
      });
    }
  });

  app.post('/api/repos/open', async (req, res) => {
    try {
      const { path: diskPath, subsetPrefixes, force } = req.body as {
        path?: string;
        subsetPrefixes?: string[];
        force?: boolean;
      };
      if (!diskPath || typeof diskPath !== 'string') {
        res.status(400).json({ error: 'Repository directory path is required.' });
        return;
      }
      const bundle = await openOrReuseDiskRepo(
        diskPath.trim(),
        Array.isArray(subsetPrefixes) ? subsetPrefixes : [],
        Boolean(force),
      );
      res.json(buildRepoStateResponse(bundle));
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to analyze repository',
      });
    }
  });

  app.post('/api/repos/open-sample', async (_req, res) => {
    try {
      const samplePath = path.resolve(process.cwd(), 'sample-ml-repo');
      const bundle = await openOrReuseDiskRepo(samplePath, [], false);
      res.json(buildRepoStateResponse(bundle));
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to open sample repository',
      });
    }
  });

  app.post('/api/repos/upload', async (req, res) => {
    try {
      const { name, files, subsetPrefixes } = req.body as {
        name?: string;
        files?: RawRepoFile[];
        subsetPrefixes?: string[];
      };

      if (!name || !Array.isArray(files) || files.length === 0) {
        res.status(400).json({ error: 'Repository name and files are required.' });
        return;
      }

      const normalizedSubsets = (Array.isArray(subsetPrefixes) ? subsetPrefixes : [])
        .map(normalizePosixPath)
        .filter(Boolean);

      const repoId = buildRepoId('uploaded', name.trim());
      const existing = await loadRepoBundle(repoId);

      // Build source map for Python files
      const storedSources: Record<string, string> = {};
      for (const f of files) {
        const norm = normalizePosixPath(f.path);
        if (norm.endsWith('.py')) {
          storedSources[norm] = f.content;
        }
      }

      const { model, parsedCache } = analyzeRepositoryFiles({
        repoId,
        name: name.trim(),
        sourceType: 'uploaded',
        rawFiles: files,
        subsetPrefixes: normalizedSubsets,
        previousModel: existing?.model,
        previousParsedCache: existing?.parsedCache,
      });

      const uiState = existing
        ? {
            ...existing.uiState,
            favorites: existing.uiState.favorites.filter((p) => Boolean(model.items[p])),
            lastSelectedPath:
              existing.uiState.lastSelectedPath && model.items[existing.uiState.lastSelectedPath]
                ? existing.uiState.lastSelectedPath
                : model.entryPoints[0] ?? Object.keys(model.items).sort()[0] ?? null,
          }
        : createDefaultUiState(model);

      const bundle: PersistedRepoBundle = {
        model,
        parsedCache,
        storedSources,
        explanations: existing?.explanations ?? {},
        uiState,
      };

      await saveRepoBundle(bundle, true);
      res.json(buildRepoStateResponse(bundle));
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to analyze uploaded repository',
      });
    }
  });

  app.get('/api/repos/:repoId', async (req, res) => {
    try {
      const bundle = await loadRepoBundle(req.params.repoId);
      if (!bundle) {
        res.status(404).json({ error: 'Cached repository not found.' });
        return;
      }

      // If it's a disk repo, silently check whether files changed on disk while preserving unchanged caches
      if (bundle.model.sourceType === 'disk' && bundle.model.rootPath) {
        const stat = await fs.stat(bundle.model.rootPath).catch(() => null);
        if (stat && stat.isDirectory()) {
          const refreshed = await openOrReuseDiskRepo(
            bundle.model.rootPath,
            bundle.model.subsetPrefixes,
            false,
          );
          res.json(buildRepoStateResponse(refreshed));
          return;
        }
      }

      const index = await getReposIndex();
      index.lastOpenedRepoId = bundle.model.repoId;
      await saveReposIndex(index);

      res.json(buildRepoStateResponse(bundle));
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load repository',
      });
    }
  });

  app.patch('/api/repos/:repoId/state', async (req, res) => {
    try {
      const bundle = await loadRepoBundle(req.params.repoId);
      if (!bundle) {
        res.status(404).json({ error: 'Repository not found.' });
        return;
      }

      const patch = req.body as Partial<RepoUiState>;
      bundle.uiState = {
        ...bundle.uiState,
        ...patch,
      };

      await saveRepoBundle(bundle, true);
      res.json({ uiState: bundle.uiState });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to save repository state',
      });
    }
  });

  app.patch('/api/repos/:repoId/subset', async (req, res) => {
    try {
      const bundle = await loadRepoBundle(req.params.repoId);
      if (!bundle) {
        res.status(404).json({ error: 'Repository not found.' });
        return;
      }

      const { subsetPrefixes } = req.body as { subsetPrefixes?: string[] };
      const normalized = (Array.isArray(subsetPrefixes) ? subsetPrefixes : [])
        .map(normalizePosixPath)
        .filter(Boolean);

      if (bundle.model.sourceType === 'disk' && bundle.model.rootPath) {
        const updated = await openOrReuseDiskRepo(bundle.model.rootPath, normalized, true);
        res.json(buildRepoStateResponse(updated));
        return;
      }

      // Recompute subset on uploaded storedSources while keeping all explanations
      const rawFiles: RawRepoFile[] = [
        ...Object.entries(bundle.storedSources).map(([p, content]) => ({ path: p, content })),
        ...bundle.model.unsupportedFiles.map((u) => ({ path: u.path, content: '' })),
      ];

      const { model, parsedCache } = analyzeRepositoryFiles({
        repoId: bundle.model.repoId,
        name: bundle.model.name,
        sourceType: 'uploaded',
        rawFiles,
        subsetPrefixes: normalized,
        previousModel: bundle.model,
        previousParsedCache: bundle.parsedCache,
      });

      const validItems = new Set(Object.keys(model.items));
      const lastSelected =
        bundle.uiState.lastSelectedPath && validItems.has(bundle.uiState.lastSelectedPath)
          ? bundle.uiState.lastSelectedPath
          : model.entryPoints[0] ?? Object.keys(model.items).sort()[0] ?? null;

      bundle.model = model;
      bundle.parsedCache = parsedCache;
      bundle.uiState = {
        ...bundle.uiState,
        lastSelectedPath: lastSelected,
        favorites: bundle.uiState.favorites.filter((p) => validItems.has(p)),
      };

      await saveRepoBundle(bundle, true);
      res.json(buildRepoStateResponse(bundle));
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to update subset scope',
      });
    }
  });

  app.delete('/api/repos/:repoId', async (req, res) => {
    try {
      await deleteRepoBundle(req.params.repoId);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to delete repository cache',
      });
    }
  });

  app.post('/api/repos/:repoId/explain', async (req, res) => {
    try {
      const { filePath, role, level } = req.body as {
        filePath?: string;
        role?: Role;
        level?: ExplanationLevel;
      };

      if (!filePath || !role || !level) {
        res.status(400).json({ error: 'filePath, role, and level are required.' });
        return;
      }

      const bundle = await loadRepoBundle(req.params.repoId);
      if (!bundle) {
        res.status(404).json({ error: 'Repository not found.' });
        return;
      }

      const item = bundle.model.items[filePath];
      if (!item) {
        res.status(404).json({ error: `File not found in repository model: ${filePath}` });
        return;
      }

      const cacheKey = buildExplanationKey(item.path, item.contentHash, role, level);
      const cached = bundle.explanations[cacheKey];
      if (cached) {
        res.json({ explanation: cached, fromCache: true });
        return;
      }

      const flightKey = `${bundle.model.repoId}::${cacheKey}`;
      let promise = inflightExplanations.get(flightKey);
      if (!promise) {
        promise = (async () => {
          let sourceCode = bundle.storedSources[item.path];
          if (sourceCode === undefined && bundle.model.rootPath) {
            sourceCode = await readRepoSourceFile(bundle.model.rootPath, item.path);
          }
          if (sourceCode === undefined) {
            throw new Error(`Source code unavailable for ${item.path}`);
          }

          const providerConfig = await getProviderConfig();
          const generated = await generateFileExplanation({
            item,
            sourceCode,
            repoName: bundle.model.name,
            role,
            level,
            providerConfig,
          });

          const record: ExplanationRecord = {
            key: cacheKey,
            filePath: item.path,
            contentHash: item.contentHash,
            role,
            level,
            text: generated.text,
            provider: providerConfig.provider,
            model: generated.model,
            generatedAt: Date.now(),
          };

          // Reload latest bundle before writing to avoid clobbering concurrent UI updates
          const latest = (await loadRepoBundle(bundle.model.repoId)) ?? bundle;
          latest.explanations[cacheKey] = record;
          await saveRepoBundle(latest, false);
          return record;
        })();

        inflightExplanations.set(flightKey, promise);
      }

      try {
        const explanation = await promise;
        res.json({ explanation, fromCache: false });
      } finally {
        inflightExplanations.delete(flightKey);
      }
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to generate explanation',
      });
    }
  });

  app.get('/api/repos/:repoId/source', async (req, res) => {
    try {
      const filePath = typeof req.query.path === 'string' ? req.query.path : '';
      if (!filePath) {
        res.status(400).json({ error: 'Query parameter "path" is required.' });
        return;
      }

      const bundle = await loadRepoBundle(req.params.repoId);
      if (!bundle) {
        res.status(404).json({ error: 'Repository not found.' });
        return;
      }

      const item = bundle.model.items[filePath];
      if (!item) {
        res.status(404).json({ error: `File not found in repository: ${filePath}` });
        return;
      }

      let sourceCode = bundle.storedSources[item.path];
      if (sourceCode === undefined && bundle.model.rootPath) {
        sourceCode = await readRepoSourceFile(bundle.model.rootPath, item.path);
      }
      if (sourceCode === undefined) {
        res.status(404).json({ error: `Source code unavailable for ${item.path}` });
        return;
      }

      res.json({
        filePath: item.path,
        content: sourceCode,
        lineCount: item.lineCount,
        contentHash: item.contentHash,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load file source',
      });
    }
  });

  app.get('/api/settings/provider', async (_req, res) => {
    try {
      const config = await getProviderConfig();
      res.json({ config });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load provider config',
      });
    }
  });

  app.put('/api/settings/provider', async (req, res) => {
    try {
      const body = req.body as ProviderConfig;
      const saved = await saveProviderConfig(body);
      res.json({ config: saved });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to save provider config',
      });
    }
  });

  app.get('/api/settings/theme', async (_req, res) => {
    try {
      const theme = await getThemePreference();
      res.json({ theme });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load theme preference',
      });
    }
  });

  app.put('/api/settings/theme', async (req, res) => {
    try {
      const { theme } = req.body as { theme?: ThemeMode };
      const saved = await saveThemePreference(theme === 'light' ? 'light' : 'dark');
      res.json({ theme: saved });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to save theme preference',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Explainer server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Explainer server:', err);
  process.exit(1);
});
