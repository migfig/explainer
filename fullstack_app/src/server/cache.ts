import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  ExplanationLevel,
  ExplanationRecord,
  ProviderConfig,
  RepoModel,
  RepoStateResponse,
  RepoSummary,
  RepoUiState,
  Role,
  ThemeMode,
} from '../shared/types.ts';
import type { ParsedSourceFile } from './analyzers/types.ts';

const DATA_ROOT = path.resolve(process.cwd(), '.explainer-data');
const REPOS_DIR = path.join(DATA_ROOT, 'repos');
const INDEX_FILE = path.join(DATA_ROOT, 'repos-index.json');
const SETTINGS_FILE = path.join(DATA_ROOT, 'settings.json');
const THEME_FILE = path.join(DATA_ROOT, 'theme.json');

export interface PersistedRepoBundle {
  model: RepoModel;
  parsedCache: Record<string, ParsedSourceFile>;
  /** For uploaded repos (or as fallback), store source text by path */
  storedSources: Record<string, string>;
  explanations: Record<string, ExplanationRecord>;
  uiState: RepoUiState;
}

interface ReposIndexFile {
  lastOpenedRepoId: string | null;
  repos: RepoSummary[];
}

const DEFAULT_PROVIDER_CONFIG: ProviderConfig = {
  provider: 'gemini',
  model: 'gemini-4-hydrogen',
  localEndpoint: 'http://localhost:11434/v1/chat/completions',
};

async function ensureDirs(): Promise<void> {
  await fs.mkdir(REPOS_DIR, { recursive: true });
}

async function readJsonSafe<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function writeJsonAtomic(filePath: string, data: unknown): Promise<void> {
  await ensureDirs();
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmp, filePath);
}

export function buildRepoId(sourceType: 'disk' | 'uploaded', identifier: string): string {
  return crypto
    .createHash('sha256')
    .update(`${sourceType}::${identifier}`)
    .digest('hex')
    .slice(0, 16);
}

export function buildExplanationKey(
  filePath: string,
  contentHash: string,
  role: Role,
  level: ExplanationLevel,
): string {
  return `${filePath}::${contentHash}::${role}::${level}`;
}

export function createDefaultUiState(model: RepoModel): RepoUiState {
  const firstEntry = model.entryPoints[0] ?? Object.keys(model.items).sort()[0] ?? null;
  return {
    lastSelectedPath: firstEntry,
    historyStack: firstEntry ? [firstEntry] : [],
    historyIndex: firstEntry ? 0 : -1,
    role: 'junior-dev',
    level: 'summary',
    viewMode: 'tree',
    favoritesOnly: false,
    favorites: [],
    collapsedDirs: [],
  };
}

export async function getReposIndex(): Promise<ReposIndexFile> {
  return readJsonSafe<ReposIndexFile>(INDEX_FILE, {
    lastOpenedRepoId: null,
    repos: [],
  });
}

export async function saveReposIndex(index: ReposIndexFile): Promise<void> {
  await writeJsonAtomic(INDEX_FILE, index);
}

export async function loadRepoBundle(repoId: string): Promise<PersistedRepoBundle | null> {
  const filePath = path.join(REPOS_DIR, `${repoId}.json`);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw) as PersistedRepoBundle;
  } catch {
    return null;
  }
}

export async function saveRepoBundle(
  bundle: PersistedRepoBundle,
  markAsLastOpened = true,
): Promise<void> {
  const filePath = path.join(REPOS_DIR, `${bundle.model.repoId}.json`);
  await writeJsonAtomic(filePath, bundle);

  const index = await getReposIndex();
  const summary: RepoSummary = {
    repoId: bundle.model.repoId,
    name: bundle.model.name,
    sourceType: bundle.model.sourceType,
    ...(bundle.model.rootPath ? { rootPath: bundle.model.rootPath } : {}),
    lastOpenedAt: Date.now(),
    supportedFileCount: bundle.model.supportedFileCount,
    entryPointCount: bundle.model.entryPoints.length,
    subsetPrefixes: bundle.model.subsetPrefixes,
  };

  const filtered = index.repos.filter((r) => r.repoId !== bundle.model.repoId);
  filtered.unshift(summary);
  index.repos = filtered.slice(0, 30);
  if (markAsLastOpened) {
    index.lastOpenedRepoId = bundle.model.repoId;
  }
  await saveReposIndex(index);
}

export async function deleteRepoBundle(repoId: string): Promise<void> {
  const filePath = path.join(REPOS_DIR, `${repoId}.json`);
  await fs.rm(filePath, { force: true });
  const index = await getReposIndex();
  index.repos = index.repos.filter((r) => r.repoId !== repoId);
  if (index.lastOpenedRepoId === repoId) {
    index.lastOpenedRepoId = index.repos[0]?.repoId ?? null;
  }
  await saveReposIndex(index);
}

export function buildRepoStateResponse(bundle: PersistedRepoBundle): RepoStateResponse {
  // Expose only active-hash explanations indexed cleanly by `${filePath}::${role}::${level}`
  const activeExplanations: Record<string, ExplanationRecord> = {};
  for (const item of Object.values(bundle.model.items)) {
    const roles: Role[] = ['non-technical', 'junior-dev', 'senior-eng'];
    const levels: ExplanationLevel[] = ['summary', 'detailed'];
    for (const role of roles) {
      for (const level of levels) {
        const key = buildExplanationKey(item.path, item.contentHash, role, level);
        const rec = bundle.explanations[key];
        if (rec) {
          activeExplanations[`${item.path}::${role}::${level}`] = rec;
        }
      }
    }
  }

  return {
    repo: bundle.model,
    uiState: bundle.uiState,
    cachedExplanations: activeExplanations,
  };
}

export async function getProviderConfig(): Promise<ProviderConfig> {
  return readJsonSafe<ProviderConfig>(SETTINGS_FILE, DEFAULT_PROVIDER_CONFIG);
}

export async function saveProviderConfig(config: ProviderConfig): Promise<ProviderConfig> {
  const cleaned: ProviderConfig = {
    provider: config.provider === 'local-openai' ? 'local-openai' : 'gemini',
    model: config.model.trim() || (config.provider === 'local-openai' ? 'qwen2.5-coder:7b' : 'gemini-4-hydrogen'),
    localEndpoint: config.localEndpoint.trim() || 'http://localhost:11434/v1/chat/completions',
  };
  await writeJsonAtomic(SETTINGS_FILE, cleaned);
  return cleaned;
}

export async function getThemePreference(): Promise<ThemeMode> {
  const data = await readJsonSafe<{ theme?: ThemeMode }>(THEME_FILE, { theme: 'dark' });
  return data.theme === 'light' ? 'light' : 'dark';
}

export async function saveThemePreference(theme: ThemeMode): Promise<ThemeMode> {
  const cleaned: ThemeMode = theme === 'light' ? 'light' : 'dark';
  await writeJsonAtomic(THEME_FILE, { theme: cleaned });
  return cleaned;
}
