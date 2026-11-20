import path from 'node:path';
import type { FileSymbols } from '../../shared/types.ts';
import type { LanguageAnalyzer, ParsedSourceFile, RawImportStatement } from './types.ts';

const ENTRY_FILENAMES = new Set([
  'main.py',
  '__main__.py',
  'train.py',
  'evaluate.py',
  'eval.py',
  'infer.py',
  'inference.py',
  'run.py',
  'app.py',
  'cli.py',
  'server.py',
  'manage.py',
]);

function isTestPath(filePath: string): boolean {
  const parts = filePath.split('/');
  return parts.some(
    (part) =>
      part === 'tests' ||
      part === 'test' ||
      part.startsWith('test_') ||
      part.endsWith('_test.py'),
  );
}

/**
 * Strips comments and replaces string literal contents with whitespace/placeholders
 * while preserving line breaks and capturing the module docstring.
 */
function scanPythonSource(source: string): {
  codeWithoutStringsOrComments: string;
  moduleDocstring?: string;
} {
  let out = '';
  let moduleDocstring: string | undefined;
  let seenNonTrivia = false;
  const len = source.length;
  let i = 0;

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    // Line comment
    if (ch === '#') {
      while (i < len && source[i] !== '\n') {
        i++;
      }
      continue;
    }

    // Check optional string prefix (r, u, b, f, fr, rf, br, rb)
    let prefixLen = 0;
    if (
      (ch === 'r' || ch === 'R' || ch === 'u' || ch === 'U' || ch === 'b' || ch === 'B' || ch === 'f' || ch === 'F') &&
      (next === '"' || next === "'")
    ) {
      prefixLen = 1;
    } else if (
      i + 2 < len &&
      (ch === 'f' || ch === 'F' || ch === 'r' || ch === 'R' || ch === 'b' || ch === 'B') &&
      (next === 'r' || next === 'R' || next === 'f' || next === 'F' || next === 'b' || next === 'B') &&
      (source[i + 2] === '"' || source[i + 2] === "'")
    ) {
      prefixLen = 2;
    }

    const quoteStart = i + prefixLen;
    const q = source[quoteStart];

    if (q === '"' || q === "'") {
      const isTriple = source[quoteStart + 1] === q && source[quoteStart + 2] === q;
      const delim = isTriple ? q + q + q : q;
      let j = quoteStart + delim.length;
      let literalContent = '';

      while (j < len) {
        if (source[j] === '\\' && j + 1 < len) {
          literalContent += source[j] + source[j + 1];
          j += 2;
          continue;
        }
        if (isTriple) {
          if (source[j] === q && source[j + 1] === q && source[j + 2] === q) {
            j += 3;
            break;
          }
        } else {
          if (source[j] === q || source[j] === '\n') {
            if (source[j] === q) j += 1;
            break;
          }
        }
        literalContent += source[j];
        j++;
      }

      if (!seenNonTrivia && !moduleDocstring) {
        const cleaned = literalContent.trim();
        if (cleaned.length > 0) {
          moduleDocstring = cleaned.slice(0, 280);
        }
      }

      // Preserve newlines inside multiline strings so line structure stays valid
      const newlineCount = (literalContent.match(/\n/g) || []).length;
      out += ' "" ' + '\n'.repeat(newlineCount);
      seenNonTrivia = true;
      i = j;
      continue;
    }

    if (!seenNonTrivia && ch !== ' ' && ch !== '\t' && ch !== '\r' && ch !== '\n') {
      seenNonTrivia = true;
    }

    out += ch;
    i++;
  }

  return { codeWithoutStringsOrComments: out, moduleDocstring };
}

function joinLogicalStatements(cleanedCode: string): string[] {
  const lines = cleanedCode.split('\n');
  const statements: string[] = [];
  let buffer = '';
  let parenDepth = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed && parenDepth === 0) {
      if (buffer) {
        statements.push(buffer.trim());
        buffer = '';
      }
      continue;
    }

    const hasBackslash = trimmed.endsWith('\\');
    const content = hasBackslash ? trimmed.slice(0, -1).trimEnd() : trimmed;

    for (const ch of content) {
      if (ch === '(' || ch === '[' || ch === '{') parenDepth++;
      if (ch === ')' || ch === ']' || ch === '}') parenDepth = Math.max(0, parenDepth - 1);
    }

    buffer += (buffer ? ' ' : '') + content;

    if (!hasBackslash && parenDepth === 0) {
      if (buffer.trim()) {
        statements.push(buffer.trim());
      }
      buffer = '';
    }
  }

  if (buffer.trim()) {
    statements.push(buffer.trim());
  }

  return statements;
}

function parseImportStatement(stmt: string): RawImportStatement[] {
  const results: RawImportStatement[] = [];

  // Handle "from <dots><module> import <names>"
  const fromMatch = /^from\s+(\.*)\s*([A-Za-z_][A-Za-z0-9_.]*)?\s+import\s+(.+)$/.exec(stmt);
  if (fromMatch) {
    const dots = fromMatch[1] || '';
    const moduleName = fromMatch[2] || '';
    let namesPart = fromMatch[3].trim();
    if (namesPart.startsWith('(') && namesPart.endsWith(')')) {
      namesPart = namesPart.slice(1, -1);
    }
    const importedNames = namesPart
      .split(',')
      .map((part) => part.trim().split(/\s+as\s+/)[0]?.trim() || '')
      .filter((n) => n.length > 0 && n !== '*');

    results.push({
      kind: 'from',
      module: moduleName,
      relativeLevel: dots.length,
      importedNames,
    });
    return results;
  }

  // Handle "import a.b, c as d"
  const importMatch = /^import\s+(.+)$/.exec(stmt);
  if (importMatch) {
    const parts = importMatch[1].split(',');
    for (const rawPart of parts) {
      const modName = rawPart.trim().split(/\s+as\s+/)[0]?.trim();
      if (modName && /^[A-Za-z_][A-Za-z0-9_.]*$/.test(modName)) {
        results.push({
          kind: 'import',
          module: modName,
          relativeLevel: 0,
          importedNames: [],
        });
      }
    }
  }

  return results;
}

function resolvePythonModuleCandidates(
  moduleDotPath: string,
  baseDirParts: string[],
  allSupportedPaths: Set<string>,
): string[] {
  const modParts = moduleDotPath ? moduleDotPath.split('.').filter(Boolean) : [];
  const candidateBases: string[][] = [
    [...baseDirParts, ...modParts],
  ];

  // Also try repo root and common src/ root when absolute import
  if (baseDirParts.length > 0) {
    candidateBases.push([...modParts]);
  }
  if (modParts[0] !== 'src') {
    candidateBases.push(['src', ...modParts]);
  }

  const matched: string[] = [];
  for (const parts of candidateBases) {
    if (parts.length === 0) continue;
    const joined = parts.join('/');
    const asFile = `${joined}.py`;
    const asInit = `${joined}/__init__.py`;
    if (allSupportedPaths.has(asFile)) {
      matched.push(asFile);
      break;
    }
    if (allSupportedPaths.has(asInit)) {
      matched.push(asInit);
      break;
    }
  }
  return matched;
}

export const pythonAnalyzer: LanguageAnalyzer = {
  id: 'python',
  displayName: 'Python',
  extensions: ['.py'],

  supports(filePath: string): boolean {
    return filePath.endsWith('.py');
  },

  parseFile(filePath: string, content: string, contentHash: string): ParsedSourceFile {
    const { codeWithoutStringsOrComments, moduleDocstring } = scanPythonSource(content);
    const statements = joinLogicalStatements(codeWithoutStringsOrComments);

    const imports: RawImportStatement[] = [];
    const classes: string[] = [];
    const functions: string[] = [];
    const explicitEntryReasons: string[] = [];

    for (const stmt of statements) {
      if (stmt.startsWith('import ') || stmt.startsWith('from ')) {
        imports.push(...parseImportStatement(stmt));
      }

      const classMatch = /^class\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(stmt);
      if (classMatch && !classes.includes(classMatch[1])) {
        classes.push(classMatch[1]);
      }

      const fnMatch = /^(?:async\s+)?def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/.exec(stmt);
      if (fnMatch && !functions.includes(fnMatch[1])) {
        functions.push(fnMatch[1]);
      }
    }

    // Entry point detection on raw source (including string literals like "__main__")
    if (/if\s+__name__\s*==\s*['"]__main__['"]\s*:/.test(content)) {
      explicitEntryReasons.push('__main__ block');
    }
    if (/@(?:click\.command|app\.command|typer\.command)/.test(content) || /\bargparse\.ArgumentParser\b/.test(content) || /\btyper\.Typer\s*\(/.test(content)) {
      explicitEntryReasons.push('CLI entrypoint');
    }
    if (/\b(?:FastAPI|Flask|Starlette)\s*\(/.test(content)) {
      explicitEntryReasons.push('Web service app');
    }

    const baseName = path.posix.basename(filePath);
    if (!isTestPath(filePath) && ENTRY_FILENAMES.has(baseName)) {
      explicitEntryReasons.push(`Runnable filename (${baseName})`);
    }

    const symbols: FileSymbols = {
      classes: classes.slice(0, 20),
      functions: functions.slice(0, 30),
      ...(moduleDocstring ? { docstringPreview: moduleDocstring } : {}),
    };

    const lineCount = content.length === 0 ? 0 : content.split(/\r?\n/).length;

    return {
      path: filePath,
      contentHash,
      lineCount,
      byteSize: Buffer.byteLength(content, 'utf8'),
      imports,
      symbols,
      explicitEntryReasons,
    };
  },

  resolveImport(
    stmt: RawImportStatement,
    fromFilePath: string,
    allSupportedPaths: Set<string>,
  ): { internalPaths: string[]; externalPackage: string | null } {
    const dir = path.posix.dirname(fromFilePath);
    const dirParts = dir === '.' ? [] : dir.split('/').filter(Boolean);

    if (stmt.relativeLevel > 0) {
      // level 1 (".") stays in current dirParts, level 2 ("..") goes up 1 dir
      const upSteps = stmt.relativeLevel - 1;
      if (upSteps > dirParts.length) {
        return { internalPaths: [], externalPackage: null };
      }
      const baseParts = dirParts.slice(0, dirParts.length - upSteps);
      const internalSet = new Set<string>();

      if (stmt.module) {
        for (const p of resolvePythonModuleCandidates(stmt.module, baseParts, allSupportedPaths)) {
          internalSet.add(p);
        }
      }

      // If `from . import foo` or `from .pkg import submod`, check if imported names are submodules
      for (const name of stmt.importedNames) {
        const subDot = stmt.module ? `${stmt.module}.${name}` : name;
        for (const p of resolvePythonModuleCandidates(subDot, baseParts, allSupportedPaths)) {
          internalSet.add(p);
        }
      }

      return { internalPaths: Array.from(internalSet), externalPackage: null };
    }

    // Absolute import
    const internalSet = new Set<string>();
    const directMatches = resolvePythonModuleCandidates(stmt.module, [], allSupportedPaths);
    for (const p of directMatches) {
      internalSet.add(p);
    }

    // Also handle `from pkg import submodule` where `pkg/submodule.py` exists
    if (stmt.kind === 'from' && stmt.module) {
      for (const name of stmt.importedNames) {
        const subMatches = resolvePythonModuleCandidates(`${stmt.module}.${name}`, [], allSupportedPaths);
        for (const p of subMatches) {
          internalSet.add(p);
        }
      }
    }

    if (internalSet.size > 0) {
      return { internalPaths: Array.from(internalSet), externalPackage: null };
    }

    const topPkg = stmt.module.split('.')[0];
    return {
      internalPaths: [],
      externalPackage: topPkg || null,
    };
  },

  detectImplicitEntryPoints(
    parsedFiles: Map<string, ParsedSourceFile>,
    usesMap: Map<string, Set<string>>,
    usedByMap: Map<string, Set<string>>,
  ): Map<string, string[]> {
    const implicit = new Map<string, string[]>();

    for (const [filePath, parsed] of parsedFiles.entries()) {
      if (parsed.explicitEntryReasons.length > 0) continue;
      if (isTestPath(filePath)) continue;
      if (path.posix.basename(filePath) === '__init__.py') continue;

      const usesCount = usesMap.get(filePath)?.size ?? 0;
      const usedByCount = usedByMap.get(filePath)?.size ?? 0;

      // Top-level orchestrator module that imports internal modules but isn't imported by anything else
      if (usedByCount === 0 && usesCount >= 1) {
        implicit.set(filePath, ['Top-level graph root (0 internal callers)']);
      }
    }

    return implicit;
  },
};
