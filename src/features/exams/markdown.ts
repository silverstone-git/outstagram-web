/** Question text (stems, options, hints, explanations) is often written in Markdown. These helpers find it and make
 *  it safe for the Markdown renderer without touching the maths. The app has the same rules (question_markdown.dart). */

const MATH = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$]+?\$)/g;
const MARKS = [
  /\*\*[^*\n]+?\*\*/,                      // **bold**
  /(^|[^*\w])\*[^*\s](?:[^*\n]*[^*\s])?\*(?![*\w])/, // *italic*
  /^\s*[-*+] +\S/m,                         // bullets
  /^\s*\d{1,2}[.)] +\S/m,                   // 1. steps
  /^#{1,6} +\S/m,                           // headings
  /^\s*\|.*\|\s*$/m,                        // tables
  /`[^`\n]+`/,
  /^> /m,
];

/** Does the text use Markdown (outside its maths)? */
export function hasMarkdown(text: string): boolean {
  const t = text.replace(MATH, 'x');
  return MARKS.some((r) => r.test(t));
}

const isRow = (l: string) => /^\s*\|.*\|\s*$/.test(l);

/** Keeps the author's single line breaks, gives a table the blank line it needs, and protects `|` in table maths. */
export function prepareMarkdown(text: string): string {
  // Inline maths may run over a line break; the renderers want it on one line.
  const lines = text.replace(MATH, (m) => (m.startsWith('$$') || m.startsWith('\\[') ? m : m.replace(/\s*\n\s*/g, ' '))).split('\n');
  const out: string[] = [];
  let display = false;
  lines.forEach((line, i) => {
    const next = lines[i + 1];
    const marks = line.match(/\$\$/g)?.length ?? 0;
    const inMath = display || marks > 0 || /\\[[\]]/.test(line);
    if (marks % 2) display = !display;
    if (isRow(line) && !inMath) {
      if (i && !isRow(lines[i - 1]) && lines[i - 1].trim()) out.push('');
      out.push(line.replace(/\$[^$]+?\$/g, (m) => m.replace(/\\\|/g, '\\Vert ').replace(/\|/g, '\\vert ')));
      if (next?.trim() && !isRow(next)) out.push('');
    } else if (inMath || !line.trim() || !next?.trim() || /^#{1,6} /.test(line)) {
      out.push(line);
    } else {
      out.push(line.trimEnd() + '  ');
    }
  });
  return out.join('\n');
}

/** One-line previews: the words without the marks. */
export const stripMarkdown = (text: string): string =>
  text.split(MATH).map((p, i) => (i % 2 ? p : p
    .replace(/\*{1,3}([^*\n]+?)\*{1,3}/g, '$1')
    .replace(/^#{1,6} +/gm, '')
    .replace(/^\s*\|?[-:| ]{3,}\|?\s*$/gm, '')))
    .join('');
