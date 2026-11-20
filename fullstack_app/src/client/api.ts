import type {
  BrowseResponse,
  ExplanationLevel,
  ExplanationRecord,
  ProviderConfig,
  RepoStateResponse,
  RepoSummary,
  RepoUiState,
  Role,
  ThemeMode,
} from '../shared/types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof (data as { error?: string }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (${res.status})`,
    );
  }
  return data as T;
}

export async function fetchReposIndex(): Promise<{
  lastOpenedRepoId: string | null;
  repos: RepoSummary[];
}> {
  return requestJson('/api/repos');
}

export async function openDiskRepo(
  diskPath: string,
  subsetPrefixes: string[] = [],
  force = false,
): Promise<RepoStateResponse> {
  return requestJson('/api/repos/open', {
    method: 'POST',
    body: JSON.stringify({ path: diskPath, subsetPrefixes, force }),
  });
}

export async function openSampleRepo(): Promise<RepoStateResponse> {
  return requestJson('/api/repos/open-sample', {
    method: 'POST',
  });
}

export async function uploadFolderRepo(
  name: string,
  files: Array<{ path: string; content: string }>,
  subsetPrefixes: string[] = [],
): Promise<RepoStateResponse> {
  return requestJson('/api/repos/upload', {
    method: 'POST',
    body: JSON.stringify({ name, files, subsetPrefixes }),
  });
}

export async function loadRepoById(repoId: string): Promise<RepoStateResponse> {
  return requestJson(`/api/repos/${encodeURIComponent(repoId)}`);
}

export async function patchRepoUiState(
  repoId: string,
  patch: Partial<RepoUiState>,
): Promise<{ uiState: RepoUiState }> {
  return requestJson(`/api/repos/${encodeURIComponent(repoId)}/state`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export async function updateRepoSubset(
  repoId: string,
  subsetPrefixes: string[],
): Promise<RepoStateResponse> {
  return requestJson(`/api/repos/${encodeURIComponent(repoId)}/subset`, {
    method: 'PATCH',
    body: JSON.stringify({ subsetPrefixes }),
  });
}

export async function deleteRepoById(repoId: string): Promise<void> {
  await requestJson(`/api/repos/${encodeURIComponent(repoId)}`, {
    method: 'DELETE',
  });
}

export async function fetchOrGenerateExplanation(
  repoId: string,
  filePath: string,
  role: Role,
  level: ExplanationLevel,
): Promise<{ explanation: ExplanationRecord; fromCache: boolean }> {
  return requestJson(`/api/repos/${encodeURIComponent(repoId)}/explain`, {
    method: 'POST',
    body: JSON.stringify({ filePath, role, level }),
  });
}

export async function fetchProviderConfig(): Promise<{ config: ProviderConfig }> {
  return requestJson('/api/settings/provider');
}

export async function updateProviderConfig(
  config: ProviderConfig,
): Promise<{ config: ProviderConfig }> {
  return requestJson('/api/settings/provider', {
    method: 'PUT',
    body: JSON.stringify(config),
  });
}

export async function browseFsPath(dirPath?: string): Promise<BrowseResponse> {
  const query = dirPath ? `?path=${encodeURIComponent(dirPath)}` : '';
  return requestJson(`/api/fs/browse${query}`);
}

export async function fetchThemePreference(): Promise<{ theme: ThemeMode }> {
  return requestJson('/api/settings/theme');
}

export async function updateThemePreference(
  theme: ThemeMode,
): Promise<{ theme: ThemeMode }> {
  return requestJson('/api/settings/theme', {
    method: 'PUT',
    body: JSON.stringify({ theme }),
  });
}

export async function fetchFileSource(
  repoId: string,
  filePath: string,
): Promise<{
  filePath: string;
  content: string;
  lineCount: number;
  contentHash: string;
}> {
  return requestJson(
    `/api/repos/${encodeURIComponent(repoId)}/source?path=${encodeURIComponent(filePath)}`,
  );
}

