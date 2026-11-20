import type { FileSymbols } from '../../shared/types.ts';

export interface RawImportStatement {
  kind: 'import' | 'from';
  module: string;
  relativeLevel: number;
  importedNames: string[];
}

export interface ParsedSourceFile {
  path: string;
  contentHash: string;
  lineCount: number;
  byteSize: number;
  imports: RawImportStatement[];
  symbols: FileSymbols;
  explicitEntryReasons: string[];
}

export interface LanguageAnalyzer {
  readonly id: 'python';
  readonly displayName: string;
  readonly extensions: readonly string[];
  supports(filePath: string): boolean;
  parseFile(filePath: string, content: string, contentHash: string): ParsedSourceFile;
  resolveImport(
    stmt: RawImportStatement,
    fromFilePath: string,
    allSupportedPaths: Set<string>,
  ): { internalPaths: string[]; externalPackage: string | null };
  detectImplicitEntryPoints(
    parsedFiles: Map<string, ParsedSourceFile>,
    usesMap: Map<string, Set<string>>,
    usedByMap: Map<string, Set<string>>,
  ): Map<string, string[]>;
}
