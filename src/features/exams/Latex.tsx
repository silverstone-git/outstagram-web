import React, { useRef, useEffect, useMemo } from "react";
import "katex/dist/katex.min.css";
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import renderMathInElement from "katex/dist/contrib/auto-render";
import { hasMarkdown, prepareMarkdown, stripMarkdown } from "./markdown";
import { TutorMarkdown } from "./TutorMarkdown";

interface LatexProps {
  children: React.ReactNode;
  /** Short previews: drop Markdown marks instead of laying it out. */
  plain?: boolean;
}

/**
 * Question text: Markdown (when it has any) and LaTeX.
 */
export const Latex = ({ children, plain }: LatexProps) => {
  if (typeof children === "string" && hasMarkdown(children)) {
    if (plain) return <MathOnly>{stripMarkdown(children)}</MathOnly>;
    // same repair as in MathOnly: \\theta -> \theta, \\, -> \,
    const text = children.replace(/\\\\([a-zA-Z,;:!{}])/g, "\\$1");
    return <div className="block w-full min-w-0 break-words"><TutorMarkdown text={prepareMarkdown(text)} /></div>;
  }
  return <MathOnly>{children}</MathOnly>;
};

/**
 * LaTeX component that renders math using KaTeX.
 * Specifically handles double-escaping and missing delimiters from LLM output.
 */
const MathOnly = ({ children }: LatexProps) => {
  const ref = useRef<HTMLDivElement>(null);

  const cleanLatex = useMemo(() => {
    if (typeof children !== "string") return children;
    
    let text = children;

    // 1. Repair Double Escaping for Commands
    // Collapse \\command to \command (but keep standalone \\ for row breaks)
    // Regex: look for two backslashes followed by a letter.
    // letters (\\theta) and spacing commands (\\, \\; \\: \\!); a doubled \\, would read as a row break
    text = text.replace(/\\\\([a-zA-Z,;:!{}])/g, '\\$1');

    // 2. Repair Row Breaks
    // If the LLM outputted quadruple backslashes for row breaks \\\\ (which become \\ in JS),
    // and we already did a generic replace earlier, we might have broken it.
    // In many scientific banks, a row break is actually just \\ in the parsed string.
    // If it's missing, we don't have much to go on, but usually it's there.

    // 3. Wrap naked environments
    const needsWrapping = (text.includes('\\begin{') || text.includes('\\pmatrix') || text.includes('\\bmatrix')) && !text.includes('$');
    if (needsWrapping) {
        // If it's a matrix, it MUST be in display mode or delimited to render row breaks properly
        text = `$$ ${text} $$`;
    }

    // 4. Individual Symbol Repair (if not inside $)
    if (!text.includes('$') && !text.includes('\\(')) {
        const mathSymbols = [
            'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta', 'iota', 'kappa', 'lambda', 'mu', 'nu', 'xi', 'pi', 'rho', 'sigma', 'tau', 'phi', 'chi', 'psi', 'omega',
            'neq', 'pm', 'times', 'div', 'sqrt', 'frac', 'int', 'sum', 'prod', 'mathbf', 'mathcal', 'mathbb', 'text', 'partial', 'nabla', 'infty', 'hbar'
        ];
        mathSymbols.forEach(sym => {
            const regex = new RegExp(`\\\\${sym}`, 'g');
            if (text.includes(`\\${sym}`)) {
                text = text.replace(regex, `$ \\\\${sym} $`);
            }
        });
    }

    return text;
  }, [children]);

  useEffect(() => {
    if (ref.current) {
      try {
        renderMathInElement(ref.current, {
          delimiters: [
            { left: "$$", right: "$$", display: true },
            { left: "$", right: "$", display: false },
            { left: "\\(", right: "\\)", display: false },
            { left: "\\[", right: "\\]", display: true }
          ],
          throwOnError: false,
          errorColor: "#f87171",
          ignoredTags: ["script", "style", "head", "pre", "code"]
        });
      } catch (e) {
        console.error("KaTeX rendering error:", e);
      }
    }
  }, [cleanLatex]);

  // whitespace-pre-line: explanations put steps on separate lines (newlines), like the app shows them.
  // overflow-y-hidden: overflow-x-auto alone makes the y axis scroll too, and KaTeX fractions sit a pixel or two
  // taller than the line, so every card grew a tiny vertical scrollbar; py-0.5 keeps descenders from being clipped.
  return (
    <div ref={ref} className="latex-container block w-full min-w-0 overflow-x-auto overflow-y-hidden py-0.5 whitespace-pre-line break-words">
      {cleanLatex}
    </div>
  );
};
