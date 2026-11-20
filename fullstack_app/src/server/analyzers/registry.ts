import crypto from 'node:crypto';
import path from 'node:path';
import type { RepoFileItem, RepoModel, UnsupportedFileRecord } from '../../shared/types.ts';
import { pythonAnalyzer } from './pythonAnalyzer.ts';
import type { LanguageAnalyzer, ParsedSourceFile } from './types.ts';

const ANALYZERS: LanguageAnalyzer[] = [pythonAnalyzer];

export interface RawRepoFile {
  path: string;
  content: string;
}

export function sha256(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

export function normalizePosixPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
}

export function isPathInSubset(filePath: string, subsetPrefixes: string[]): boolean {
  if (!subsetPrefixes || subsetPrefixes.length === 0) return true;
  const normalized = normalizePosixPath(filePath);
  return subsetPrefixes.some((rawPrefix) => {
    const prefix = normalizePosixPath(rawPrefix);
    if (!prefix) return true;
    return normalized === prefix || normalized.startsWith(`${prefix}/`);
  });
}

export function getActiveAnalyzer(): LanguageAnalyzer {
  return ANALYZERS[0];
}

export function analyzeRepositoryFiles(params: {
  repoId: string;
  name: string;
  sourceType: 'disk' | 'uploaded';
  rootPath?: string;
  rawFiles: RawRepoFile[];
  subsetPrefixes?: string[];
  previousModel?: RepoModel;
  previousParsedCache?: Record<string, ParsedSourceFile>;
}): {
  model: RepoModel;
  parsedCache: Record<string, ParsedSourceFile>;
} {
  const analyzer = getActiveAnalyzer();
  const subsetPrefixes = (params.subsetPrefixes ?? [])
    .map(normalizePosixPath)
    .filter(Boolean);

  const supportedFiles: { path: string; content: string; contentHash: string }[] = [];
  const unsupportedFiles: UnsupportedFileRecord[] = [];

  for (const file of params.rawFiles) {
    const normPath = normalizePosixPath(file.path);
    if (!normPath) continue;

    if (analyzer.supports(normPath)) {
      supportedFiles.push({
        path: normPath,
        content: file.content,
        contentHash: sha256(file.content),
      });
    } else {
      const ext = path.posix.extname(normPath) || '(no ext)';
      unsupportedFiles.push({ path: normPath, extension: ext });
    }
  }

  if (supportedFiles.length === 0) {
    const extCounts = new Map<string, number>();
    for (const u of unsupportedFiles) {
      extCounts.set(u.extension, (extCounts.get(u.extension) ?? 0) + 1);
    }
    const foundSummary = Array.from(extCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([ext, count]) => `${ext} (${count})`)
      .join(', ');

    throw new Error(
      unsupportedFiles.length === 0
        ? 'No source files were found in the selected repository path.'
        : `No supported ${analyzer.displayName} (.py) files found. Detected unsupported files: ${foundSummary}. Explainer v1 supports Python repositories.`,
    );
  }

  const allSupportedPaths = new Set(supportedFiles.map((f) => f.path));
  const parsedFiles = new Map<string, ParsedSourceFile>();
  const parsedCache: Record<string, ParsedSourceFile> = {};

  for (const file of supportedFiles) {
    const prevParsed = params.previousParsedCache?.[file.path];
    if (prevParsed && prevParsed.contentHash === file.contentHash) {
      parsedFiles.set(file.path, prevParsed);
      parsedCache[file.path] = prevParsed;
    } else {
      const parsed = analyzer.parseFile(file.path, file.content, file.contentHash);
      parsedFiles.set(file.path, parsed);
      parsedCache[file.path] = parsed;
    }
  }

  // Build full internal dependency edges first (across whole repo)
  const fullUsesMap = new Map<string, Set<string>>();
  const fullUsedByMap = new Map<string, Set<string>>();
  const externalPkgsMap = new Map<string, Set<string>>();

  for (const filePath of allSupportedPaths) {
    fullUsesMap.set(filePath, new Set());
    fullUsedByMap.set(filePath, new Set());
    externalPkgsMap.set(filePath, new Set());
  }

  for (const [filePath, parsed] of parsedFiles.entries()) {
    for (const stmt of parsed.imports) {
      const resolved = analyzer.resolveImport(stmt, filePath, allSupportedPaths);
      for (const target of resolved.internalPaths) {
        if (target !== filePath) {
          fullUsesMap.get(filePath)?.add(target);
          fullUsedByMap.get(target)?.add(filePath);
        }
      }
      if (resolved.externalPackage) {
        externalPkgsMap.get(filePath)?.add(resolved.externalPackage);
      }
    }
  }

  const implicitEntries = analyzer.detectImplicitEntryPoints(
    parsedFiles,
    fullUsesMap,
    fullUsedByMap,
  );

  // Filter items by subset if subsetPrefixes are active
  const subsetPathSet = new Set<string>();
  for (const filePath of allSupportedPaths) {
    if (isPathInSubset(filePath, subsetPrefixes)) {
      subsetPathSet.add(filePath);
    }
  }

  if (subsetPathSet.size === 0) {
    throw new Error(
      `None of the ${supportedFiles.length} Python files match the subset filter (${subsetPrefixes.join(', ')}).`,
    );
  }

  const items: Record<string, RepoFileItem> = {};
  const entryPoints: string[] = [];

  for (const filePath of Array.from(subsetPathSet).sort()) {
    const parsed = parsedFiles.get(filePath)!;
    const allUses = Array.from(fullUsesMap.get(filePath) ?? []);
    const allUsedBy = Array.from(fullUsedByMap.get(filePath) ?? []);

    const inSubsetUses = allUses.filter((p) => subsetPathSet.has(p)).sort();
    const outsideSubsetUses = allUses.filter((p) => !subsetPathSet.has(p)).sort();
    const inSubsetUsedBy = allUsedBy.filter((p) => subsetPathSet.has(p)).sort();

    const reasons = [
      ...parsed.explicitEntryReasons,
      ...(implicitEntries.get(filePath) ?? []),
    ];
    const isEntryPoint = reasons.length > 0;
    if (isEntryPoint) {
      entryPoints.push(filePath);
    }

    const dir = path.posix.dirname(filePath);
    items[filePath] = {
      path: filePath,
      name: path.posix.basename(filePath),
      directory: dir === '.' ? '' : dir,
      language: 'python',
      contentHash: parsed.contentHash,
      lineCount: parsed.lineCount,
      byteSize: parsed.byteSize,
      isEntryPoint,
      entryReasons: reasons,
      uses: inSubsetUses,
      usedBy: inSubsetUsedBy,
      outsideSubsetUses,
      externalPackages: Array.from(externalPkgsMap.get(filePath) ?? []).sort(),
      symbols: parsed.symbols,
      inSubset: true,
    };
  }

  const model: RepoModel = {
    repoId: params.repoId,
    name: params.name,
    sourceType: params.sourceType,
    ...(params.rootPath ? { rootPath: params.rootPath } : {}),
    subsetPrefixes,
    language: analyzer.id,
    analyzedAt: Date.now(),
    totalFilesScanned: params.rawFiles.length,
    supportedFileCount: subsetPathSet.size,
    unsupportedFileCount: unsupportedFiles.length,
    unsupportedFiles: unsupportedFiles.slice(0, 200),
    entryPoints,
    items,
  };

  return { model, parsedCache };
}
