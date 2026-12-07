import React, { useEffect, useState } from 'react';

export type AiInlineNode =
  | { type: 'text' | 'strong' | 'emphasis' | 'code'; value: string };

export type AiMessageBlock =
  | { type: 'paragraph'; children: AiInlineNode[] }
  | { type: 'heading'; level: 1 | 2 | 3; children: AiInlineNode[] }
  | { type: 'list'; ordered: boolean; items: AiInlineNode[][] }
  | { type: 'code-block'; language: string; value: string };

function parseInline(value: string): AiInlineNode[] {
  const nodes: AiInlineNode[] = [];
  const pattern = /(\*\*[^*\n]+?\*\*|__[^_\n]+?__|`[^`\n]+`|\*[^*\n]+?\*|_[^_\n]+?_)/g;
  let cursor = 0;

  for (const match of value.matchAll(pattern)) {
    const token = match[0];
    const index = match.index ?? 0;
    if (index > cursor) nodes.push({ type: 'text', value: value.slice(cursor, index) });

    if (token.startsWith('**') || token.startsWith('__')) {
      nodes.push({ type: 'strong', value: token.slice(2, -2) });
    } else if (token.startsWith('`')) {
      nodes.push({ type: 'code', value: token.slice(1, -1) });
    } else {
      nodes.push({ type: 'emphasis', value: token.slice(1, -1) });
    }
    cursor = index + token.length;
  }

  if (cursor < value.length) nodes.push({ type: 'text', value: value.slice(cursor) });
  return nodes;
}

/**
 * Parse the limited Markdown subset used by MornAI into a safe text-only AST.
 * This deliberately never interprets HTML or creates links from model output.
 */
export function parseAiMessageBlocks(value: string): AiMessageBlock[] {
  const lines = String(value || '').replace(/\r\n?/g, '\n').split('\n');
  const blocks: AiMessageBlock[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }

    if (/^\s*```/.test(line)) {
      const language = line.replace(/^\s*```/, '').trim().slice(0, 24);
      index += 1;
      const code: string[] = [];
      while (index < lines.length && !/^\s*```\s*$/.test(lines[index])) {
        code.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      blocks.push({ type: 'code-block', language, value: code.join('\n') });
      continue;
    }

    const heading = line.match(/^\s*(#{1,3})\s+(.+)$/);
    if (heading) {
      blocks.push({
        type: 'heading',
        level: heading[1].length as 1 | 2 | 3,
        children: parseInline(heading[2].trim()),
      });
      index += 1;
      continue;
    }

    const listItem = line.match(/^\s*(?:([-*+])\s+|(\d+)[.)]\s+)(.+)$/);
    if (listItem) {
      const ordered = Boolean(listItem[2]);
      const items: AiInlineNode[][] = [];
      while (index < lines.length) {
        const current = lines[index].match(/^\s*(?:([-*+])\s+|(\d+)[.)]\s+)(.+)$/);
        if (!current || Boolean(current[2]) !== ordered) break;
        items.push(parseInline(current[3].trim()));
        index += 1;
      }
      blocks.push({ type: 'list', ordered, items });
      continue;
    }

    const paragraph: string[] = [];
    while (index < lines.length && lines[index].trim()) {
      if (
        /^\s*```/.test(lines[index]) ||
        /^\s*#{1,3}\s+/.test(lines[index]) ||
        /^\s*(?:[-*+]\s+|\d+[.)]\s+)/.test(lines[index])
      ) break;
      paragraph.push(lines[index].trim());
      index += 1;
    }

    // A line that did not match a block opener should always be consumed.
    if (!paragraph.length) {
      paragraph.push(lines[index]);
      index += 1;
    }
    blocks.push({ type: 'paragraph', children: parseInline(paragraph.join(' ')) });
  }

  return blocks;
}

function InlineContent({ nodes }: { nodes: AiInlineNode[] }) {
  return (
    <>
      {nodes.map((node, index) => {
        if (node.type === 'strong') {
          return <strong key={index} className="rounded-sm bg-violet-50 px-0.5 font-extrabold text-violet-700">{node.value}</strong>;
        }
        if (node.type === 'emphasis') return <em key={index} className="italic text-slate-700">{node.value}</em>;
        if (node.type === 'code') {
          return <code key={index} className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[.9em] text-violet-700">{node.value}</code>;
        }
        return <React.Fragment key={index}>{node.value}</React.Fragment>;
      })}
    </>
  );
}

export interface AiMessageContentProps {
  text: string;
  animate?: boolean;
}

export const AiMessageContent: React.FC<AiMessageContentProps> = ({ text, animate = false }) => {
  const [visibleLength, setVisibleLength] = useState(() => animate ? 0 : text.length);

  useEffect(() => {
    if (!animate || !text) {
      setVisibleLength(text.length);
      return;
    }

    const reducedMotion = typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      setVisibleLength(text.length);
      return;
    }

    let current = 0;
    const step = Math.max(2, Math.min(4, Math.ceil(text.length / 160)));
    setVisibleLength(0);
    const interval = window.setInterval(() => {
      current = Math.min(text.length, current + step);
      setVisibleLength(current);
      if (current >= text.length) window.clearInterval(interval);
    }, 24);

    return () => window.clearInterval(interval);
  }, [text, animate]);

  const visibleText = animate ? text.slice(0, visibleLength) : text;
  const blocks = parseAiMessageBlocks(visibleText);
  const isTyping = animate && visibleLength < text.length;

  return (
    <div className="mornai-ai-message-content min-w-0 break-words text-[13px] leading-7 sm:text-sm">
      <span className="sr-only">{text}</span>
      <div aria-hidden="true">
        {blocks.map((block, index) => {
          if (block.type === 'heading') {
            const Tag = block.level === 1 ? 'h3' : block.level === 2 ? 'h4' : 'h5';
            return <Tag key={index} className="mb-2 mt-4 first:mt-0 text-sm font-extrabold tracking-tight text-slate-950 sm:text-base"><InlineContent nodes={block.children} /></Tag>;
          }
          if (block.type === 'list') {
            const Tag = block.ordered ? 'ol' : 'ul';
            return (
              <Tag key={index} className={(block.ordered ? 'list-decimal' : 'list-disc') + ' my-2 space-y-1 pl-5 marker:text-violet-500'}>
                {block.items.map((item, itemIndex) => <li key={itemIndex} className="pl-1"><InlineContent nodes={item} /></li>)}
              </Tag>
            );
          }
          if (block.type === 'code-block') {
            return <pre key={index} className="my-3 max-w-full overflow-x-auto rounded-xl border border-slate-200 bg-slate-950 p-3 text-xs leading-5 text-slate-100"><code>{block.value}</code></pre>;
          }
          return <p key={index} className="my-2 first:mt-0 last:mb-0 whitespace-pre-wrap"><InlineContent nodes={block.children} /></p>;
        })}
        {isTyping && <span className="mornai-ai-typing-caret" />}
      </div>
    </div>
  );
};
