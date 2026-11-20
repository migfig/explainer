export type Role = 'non-technical' | 'junior-dev' | 'senior-eng';

export type ExplanationLevel = 'summary' | 'detailed';

export type CanvasMode = 'tree' | 'graph';

export type ProviderType = 'gemini' | 'local-openai';

export type ThemeMode = 'dark' | 'light';

export interface ProviderConfig {
  provider: ProviderType;
  model: string;
  localEndpoint: string;
}

export interface FileSymbols {
  classes: string[];
  functions: string[];
  docstringPreview?: string;
}

export interface RepoFileItem {
  path: string;
  name: string;
  directory: string;
  language: 'python' | 'unsupported';
  contentHash: string;
  lineCount: number;
  byteSize: number;
  isEntryPoint: boolean;
  entryReasons: string[];
  uses: string[];
  usedBy: string[];
  outsideSubsetUses: string[];
  externalPackages: string[];
  symbols: FileSymbols;
  inSubset: boolean;
}

export interface UnsupportedFileRecord {
  path: string;
  extension: string;
}

export interface RepoModel {
  repoId: string;
  name: string;
  sourceType: 'disk' | 'uploaded';
  rootPath?: string;
  subsetPrefixes: string[];
  language: 'python';
  analyzedAt: number;
  totalFilesScanned: number;
  supportedFileCount: number;
  unsupportedFileCount: number;
  unsupportedFiles: UnsupportedFileRecord[];
  entryPoints: string[];
  items: Record<string, RepoFileItem>;
}

export interface ExplanationRecord {
  key: string;
  filePath: string;
  contentHash: string;
  role: Role;
  level: ExplanationLevel;
  text: string;
  provider: ProviderType;
  model: string;
  generatedAt: number;
}

export interface RepoUiState {
  lastSelectedPath: string | null;
  historyStack: string[];
  historyIndex: number;
  role: Role;
  level: ExplanationLevel;
  viewMode: CanvasMode;
  favoritesOnly: boolean;
  favorites: string[];
  collapsedDirs: string[];
}

export interface RepoSummary {
  repoId: string;
  name: string;
  sourceType: 'disk' | 'uploaded';
  rootPath?: string;
  lastOpenedAt: number;
  supportedFileCount: number;
  entryPointCount: number;
  subsetPrefixes: string[];
}

export interface RepoStateResponse {
  repo: RepoModel;
  uiState: RepoUiState;
  cachedExplanations: Record<string, ExplanationRecord>;
}

export interface DirectoryEntry {
  name: string;
  path: string;
  isDirectory: boolean;
}

export interface BrowseResponse {
  currentPath: string;
  parentPath: string | null;
  entries: DirectoryEntry[];
  hasPythonFiles: boolean;
}
