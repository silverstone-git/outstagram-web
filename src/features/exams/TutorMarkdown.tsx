import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { EquationZone, type EquationSource } from './EquationPicker';
import { tr } from '../../lib/tr';

/** Models emit \( \) / \[ \] and sometimes bare \begin{..}; remark-math wants $ / $$ on their own lines. */
export function normalizeMath(src: string): string {
  let t = src
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => `$$${m}$$`)
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => `$${m}$`);
  const marks = t.match(/\$\$/g)?.length ?? 0;
  if (marks % 2 === 1) { // dangling $$ (or mid-stream): drop the last one
    const i = t.lastIndexOf('$$');
    t = t.slice(0, i) + t.slice(i + 2);
  }
  return t
    .split(/(\$\$[\s\S]*?\$\$)/g)
    .map((part, i) => (i % 2 === 1
      ? `\n\n$$\n${part.slice(2, -2).trim()}\n$$\n\n`
      // a bare environment gets its own block; one already inside $…$ stays where it is
      : part.replace(/\$[^$]+?\$|\\begin\{([a-zA-Z*]+)\}[\s\S]*?\\end\{\1\}/g, (m) => (m.startsWith('$') ? m : `\n\n$$\n${m}\n$$\n\n`))))
    .join('');
}

/** Tutor answer: GitHub-flavoured Markdown + KaTeX. With `equations`, long-press (touch) or right-click
 *  (mouse) an equation to open the equation menu (save, copy LaTeX). */
export function TutorMarkdown({ text, equations }: { text: string; equations?: EquationSource | (() => EquationSource) }) {
  const md = (
    <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: false, output: 'htmlAndMathml' }]]}
      components={{
        a: (props) => <a href={props.href} target="_blank" rel="noreferrer noopener">{props.children}</a>,
        img: (props) => <TutorFigure src={typeof props.src === 'string' ? props.src : undefined} alt={props.alt} />,
      }}>
      {normalizeMath(text)}
    </ReactMarkdown>
  );
  return equations ? <EquationZone meta={equations} className="md">{md}</EquationZone> : <div className="md">{md}</div>;
}

/** A figure the tutor drew (server lib/tutor_figures.py): SVG or PNG behind a presigned URL, on a white card so
 *  drawings stay readable in dark mode; click to zoom. A reference the server didn't resolve shows its caption. */
function TutorFigure({ src, alt }: { src?: string; alt?: string }) {
  const [open, setOpen] = useState(false);
  if (!src || !/^https?:/.test(src)) return alt ? <span>[{alt}]</span> : null;
  return (
    <span className="my-2 block">
      <button type="button" onClick={() => setOpen(true)} aria-label={alt || tr('Figure')}
        className="block w-full cursor-zoom-in rounded-lg border border-white/10 bg-white p-2">
        <img src={src} alt={alt || tr('Figure')} loading="lazy" className="mx-auto max-h-80 w-auto max-w-full object-contain" />
      </button>
      {alt && <span className="mt-1 block text-center text-xs opacity-70">{alt}</span>}
      {open && (
        <span role="dialog" aria-modal="true" onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex cursor-zoom-out items-center justify-center bg-black/80 p-4">
          <img src={src} alt={alt || tr('Figure')} className="max-h-full max-w-full rounded-lg bg-white p-3 object-contain" />
        </span>
      )}
    </span>
  );
}
