import React, { useMemo, useState } from 'react';
import { Check, Copy, Maximize2, Minimize2 } from 'lucide-react';

type TokenKind =
  | 'plain'
  | 'keyword'
  | 'builtin'
  | 'string'
  | 'comment'
  | 'number'
  | 'decorator'
  | 'defname'
  | 'call'
  | 'operator';

interface HighlightToken {
  kind: TokenKind;
  text: string;
}

const PYTHON_KEYWORDS = new Set([
  'False',
  'None',
  'True',
  'and',
  'as',
  'assert',
  'async',
  'await',
  'break',
  'class',
  'continue',
  'def',
  'del',
  'elif',
  'else',
  'except',
  'finally',
  'for',
  'from',
  'global',
  'if',
  'import',
  'in',
  'is',
  'lambda',
  'match',
  'case',
  'nonlocal',
  'not',
  'or',
  'pass',
  'raise',
  'return',
  'try',
  'while',
  'with',
  'yield',
]);

const PYTHON_BUILTINS = new Set([
  'self',
  'cls',
  'int',
  'float',
  'str',
  'bool',
  'list',
  'dict',
  'tuple',
  'set',
  'frozenset',
  'bytes',
  'object',
  'type',
  'len',
  'range',
  'enumerate',
  'zip',
  'map',
  'filter',
  'sorted',
  'reversed',
  'sum',
  'min',
  'max',
  'abs',
  'round',
  'any',
  'all',
  'isinstance',
  'issubclass',
  'hasattr',
  'getattr',
  'setattr',
  'super',
  'print',
  'open',
  'property',
  'staticmethod',
  'classmethod',
  'Exception',
  'ValueError',
  'TypeError',
  'RuntimeError',
  'KeyError',
  'Path',
  'Optional',
  'Tuple',
  'List',
  'Dict',
  'Set',
  'Any',
  'Union',
  'Callable',
]);

const TOKEN_CLASSES: Record<TokenKind, string> = {
  plain: 'text-slate-800 dark:text-slate-200',
  keyword: 'text-violet-700 dark:text-violet-400 font-medium',
  builtin: 'text-cyan-700 dark:text-cyan-300',
  string: 'text-emerald-700 dark:text-emerald-400',
  comment: 'text-slate-400 dark:text-slate-500 italic',
  number: 'text-amber-700 dark:text-amber-300',
  decorator: 'text-amber-700 dark:text-amber-400',
  defname: 'text-blue-700 dark:text-blue-300 font-semibold',
  call: 'text-sky-700 dark:text-sky-300',
  operator: 'text-slate-500 dark:text-slate-400',
};

function tokenizePythonSource(source: string): HighlightToken[][] {
  const lines = source.split(/\r?\n/);
  const tokenizedLines: HighlightToken[][] = [];

  let activeTripleQuote: '"""' | "'''" | null = null;

  for (const line of lines) {
    const tokens: HighlightToken[] = [];
    const len = line.length;
    let i = 0;
    let expectDefName = false;

    const pushToken = (kind: TokenKind, text: string) => {
      if (!text) return;
      const last = tokens[tokens.length - 1];
      if (last && last.kind === kind) {
        last.text += text;
      } else {
        tokens.push({ kind, text });
      }
    };

    while (i < len) {
      if (activeTripleQuote) {
        const endIdx = line.indexOf(activeTripleQuote, i);
        if (endIdx === -1) {
          pushToken('string', line.slice(i));
          i = len;
        } else {
          pushToken('string', line.slice(i, endIdx + 3));
          i = endIdx + 3;
          activeTripleQuote = null;
        }
        continue;
      }

      const ch = line[i];

      // Whitespace
      if (ch === ' ' || ch === '\t') {
        let j = i + 1;
        while (j < len && (line[j] === ' ' || line[j] === '\t')) j++;
        pushToken('plain', line.slice(i, j));
        i = j;
        continue;
      }

      // Comment
      if (ch === '#') {
        pushToken('comment', line.slice(i));
        break;
      }

      // Decorator at statement start
      if (ch === '@' && tokens.every((t) => t.kind === 'plain' && t.text.trim() === '')) {
        let j = i + 1;
        while (j < len && /[A-Za-z0-9_.]/.test(line[j])) j++;
        pushToken('decorator', line.slice(i, j));
        i = j;
        continue;
      }

      // Optional string prefix (f, r, b, u, fr, rf, br, rb)
      let prefixLen = 0;
      const next = line[i + 1];
      if (
        (ch === 'f' || ch === 'F' || ch === 'r' || ch === 'R' || ch === 'b' || ch === 'B' || ch === 'u' || ch === 'U') &&
        (next === '"' || next === "'")
      ) {
        prefixLen = 1;
      } else if (
        i + 2 < len &&
        (ch === 'f' || ch === 'F' || ch === 'r' || ch === 'R' || ch === 'b' || ch === 'B') &&
        (next === 'f' || next === 'F' || next === 'r' || next === 'R' || next === 'b' || next === 'B') &&
        (line[i + 2] === '"' || line[i + 2] === "'")
      ) {
        prefixLen = 2;
      }

      const qStart = i + prefixLen;
      const quoteChar = line[qStart];
      if (quoteChar === '"' || quoteChar === "'") {
        const triple =
          line[qStart + 1] === quoteChar && line[qStart + 2] === quoteChar
            ? (`${quoteChar}${quoteChar}${quoteChar}` as '"""' | "'''")
            : null;

        if (triple) {
          const closeIdx = line.indexOf(triple, qStart + 3);
          if (closeIdx === -1) {
            pushToken('string', line.slice(i));
            activeTripleQuote = triple;
            i = len;
          } else {
            pushToken('string', line.slice(i, closeIdx + 3));
            i = closeIdx + 3;
          }
          continue;
        }

        let j = qStart + 1;
        while (j < len) {
          if (line[j] === '\\' && j + 1 < len) {
            j += 2;
            continue;
          }
          if (line[j] === quoteChar) {
            j += 1;
            break;
          }
          j++;
        }
        pushToken('string', line.slice(i, j));
        i = j;
        continue;
      }

      // Numbers
      if (
        /[0-9]/.test(ch) ||
        (ch === '.' && i + 1 < len && /[0-9]/.test(line[i + 1]))
      ) {
        let j = i;
        while (j < len && /[0-9a-fA-FxXoObB._eE+-]/.test(line[j])) {
          // Stop at + or - unless immediately preceded by exponent e/E
          if ((line[j] === '+' || line[j] === '-') && j > i && line[j - 1] !== 'e' && line[j - 1] !== 'E') {
            break;
          }
          j++;
        }
        pushToken('number', line.slice(i, j));
        i = j;
        continue;
      }

      // Identifiers & keywords
      if (/[A-Za-z_]/.test(ch)) {
        let j = i + 1;
        while (j < len && /[A-Za-z0-9_]/.test(line[j])) j++;
        const word = line.slice(i, j);

        if (expectDefName) {
          pushToken('defname', word);
          expectDefName = false;
        } else if (PYTHON_KEYWORDS.has(word)) {
          pushToken('keyword', word);
          if (word === 'def' || word === 'class') {
            expectDefName = true;
          }
        } else if (PYTHON_BUILTINS.has(word)) {
          pushToken('builtin', word);
        } else {
          // Look ahead for function/class call
          let k = j;
          while (k < len && line[k] === ' ') k++;
          if (line[k] === '(') {
            pushToken('call', word);
          } else {
            pushToken('plain', word);
          }
        }
        i = j;
        continue;
      }

      // Operators and punctuation
      if (/[=+\-*/%<>!&|^~:@.,()[\]{}]/.test(ch)) {
        pushToken('operator', ch);
        i++;
        continue;
      }

      pushToken('plain', ch);
      i++;
    }

    tokenizedLines.push(tokens);
  }

  return tokenizedLines;
}

interface PythonSourceViewerProps {
  filePath: string;
  content: string;
  isExpanded: boolean;
  onToggleExpand: () => void;
}

export function PythonSourceViewer({
  filePath,
  content,
  isExpanded,
  onToggleExpand,
}: PythonSourceViewerProps) {
  const [copied, setCopied] = useState(false);

  const tokenizedLines = useMemo(() => tokenizePythonSource(content), [content]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden bg-slate-50 dark:bg-slate-950 flex flex-col">
      {/* Code Header Bar */}
      <div className="px-3 py-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
          {filePath} · {tokenizedLines.length} lines
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title="Copy source code"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                <span className="text-emerald-700 dark:text-emerald-400">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>Copy</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onToggleExpand}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title={isExpanded ? 'Restore inspector width' : 'Widen inspector for reading code'}
          >
            {isExpanded ? (
              <>
                <Minimize2 className="w-3 h-3" />
                <span>Narrow</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3 h-3" />
                <span>Widen</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Syntax-Highlighted Code Body */}
      <div className="max-h-[58vh] overflow-auto thin-scrollbar font-mono text-[12px] leading-[1.6] py-2">
        <table className="w-full border-collapse">
          <tbody>
            {tokenizedLines.map((tokens, idx) => (
              <tr
                key={idx}
                className="hover:bg-slate-200/40 dark:hover:bg-slate-900/80"
              >
                <td className="select-none text-right pr-3 pl-3 text-[11px] text-slate-400 dark:text-slate-600 tabular-nums align-top w-10 sticky left-0 bg-slate-50 dark:bg-slate-950">
                  {idx + 1}
                </td>
                <td className="pr-4 whitespace-pre align-top">
                  {tokens.length === 0 ? (
                    <span> </span>
                  ) : (
                    tokens.map((tok, tIdx) => (
                      <span key={tIdx} className={TOKEN_CLASSES[tok.kind]}>
                        {tok.text}
                      </span>
                    ))
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
