import fs from 'node:fs/promises';
import path from 'node:path';
import type { BrowseResponse, DirectoryEntry } from '../shared/types.ts';
import type { RawRepoFile } from './analyzers/registry.ts';

const IGNORED_DIRS = new Set([
  '.git',
  '.hg',
  '.svn',
  'node_modules',
  '__pycache__',
  '.venv',
  'venv',
  'env',
  '.mypy_cache',
  '.pytest_cache',
  '.ruff_cache',
  '.tox',
  'dist',
  'build',
  '.explainer-data',
  '.next',
  '.idea',
  '.vscode',
]);

const MAX_FILE_BYTES = 1024 * 1024; // 1MB per file safety cap
const MAX_FILES_SCAN = 5000;

export async function scanDirectoryForRepo(rootDir: string): Promise<{
  resolvedRoot: string;
  files: RawRepoFile[];
}> {
  const resolvedRoot = path.resolve(rootDir);
  const stat = await fs.stat(resolvedRoot).catch(() => null);
  if (!stat || !stat.isDirectory()) {
    throw new Error(`Directory does not exist: ${rootDir}`);
  }

  const files: RawRepoFile[] = [];

  async function walk(currentDir: string, relBase: string): Promise<void> {
    if (files.length >= MAX_FILES_SCAN) return;
    const entries = await fs.readdir(currentDir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      if (files.length >= MAX_FILES_SCAN) break;
      if (entry.name.startsWith('.') && entry.name !== '.env.example') {
        if (IGNORED_DIRS.has(entry.name) || entry.isDirectory()) continue;
      }
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        const nextRel = relBase ? `${relBase}/${entry.name}` : entry.name;
        await walk(path.join(currentDir, entry.name), nextRel);
      } else if (entry.isFile()) {
        const fullPath = path.join(currentDir, entry.name);
        const relPath = relBase ? `${relBase}/${entry.name}` : entry.name;
        try {
          const fStat = await fs.stat(fullPath);
          if (fStat.size > MAX_FILE_BYTES) continue;
          // Only read text content for supported Python files; track metadata for unsupported files
          if (entry.name.endsWith('.py')) {
            const content = await fs.readFile(fullPath, 'utf8');
            files.push({ path: relPath, content });
          } else {
            files.push({ path: relPath, content: '' });
          }
        } catch {
          // Skip unreadable files
        }
      }
    }
  }

  await walk(resolvedRoot, '');
  return { resolvedRoot, files };
}

export async function readRepoSourceFile(
  rootDir: string,
  relPath: string,
): Promise<string> {
  const resolvedRoot = path.resolve(rootDir);
  const target = path.resolve(resolvedRoot, relPath);
  if (!target.startsWith(resolvedRoot + path.sep) && target !== resolvedRoot) {
    throw new Error('Invalid file path outside repository root');
  }
  return fs.readFile(target, 'utf8');
}

export async function browseDirectory(targetPath?: string): Promise<BrowseResponse> {
  const resolved = targetPath ? path.resolve(targetPath) : process.cwd();
  const stat = await fs.stat(resolved).catch(() => null);
  const effectivePath = stat && stat.isDirectory() ? resolved : process.cwd();

  const rawEntries = await fs.readdir(effectivePath, { withFileTypes: true });
  const entries: DirectoryEntry[] = [];
  let hasPythonFiles = false;

  for (const entry of rawEntries) {
    if (entry.name.startsWith('.')) continue;
    if (entry.isDirectory() && IGNORED_DIRS.has(entry.name)) continue;
    if (entry.isDirectory()) {
      entries.push({
        name: entry.name,
        path: path.join(effectivePath, entry.name),
        isDirectory: true,
      });
    } else if (entry.isFile() && entry.name.endsWith('.py')) {
      hasPythonFiles = true;
    }
  }

  entries.sort((a, b) => a.name.localeCompare(b.name));
  const parent = path.dirname(effectivePath);
  const parentPath = parent !== effectivePath ? parent : null;

  return {
    currentPath: effectivePath,
    parentPath,
    entries,
    hasPythonFiles,
  };
}
