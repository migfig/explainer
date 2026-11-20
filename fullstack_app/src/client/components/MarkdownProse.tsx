import React from 'react';

function renderInlineFormatting(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong
          key={`b-${keyIdx++}`}
          className="font-semibold text-slate-900 dark:text-slate-100"
        >
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`c-${keyIdx++}`}
          className="px-1.5 py-0.5 mx-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-mono text-[13px]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

export function MarkdownProse({ content }: { content: string }) {
  const blocks = content
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  return (
    <div className="space-y-3.5 text-[15px] leading-[1.65] text-slate-700 dark:text-slate-300">
      {blocks.map((block, idx) => {
        const lines = block.split('\n').map((l) => l.trim());
        const isBulletList = lines.every(
          (l) => l.startsWith('- ') || l.startsWith('* '),
        );

        if (isBulletList) {
          return (
            <ul
              key={idx}
              className="space-y-2 pl-4 list-disc marker:text-slate-400 dark:marker:text-slate-500"
            >
              {lines.map((line, liIdx) => (
                <li key={liIdx}>{renderInlineFormatting(line.slice(2))}</li>
              ))}
            </ul>
          );
        }

        if (lines.length === 1 && lines[0].startsWith('### ')) {
          return (
            <h4
              key={idx}
              className="text-sm font-semibold text-slate-900 dark:text-slate-100 pt-1"
            >
              {renderInlineFormatting(lines[0].slice(4))}
            </h4>
          );
        }

        return (
          <p key={idx}>
            {lines.map((line, lIdx) => (
              <React.Fragment key={lIdx}>
                {lIdx > 0 && <br />}
                {renderInlineFormatting(line)}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
