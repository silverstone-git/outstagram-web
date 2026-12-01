import { Latex } from './Latex';
import { resolveImagePath } from './engine';
import type { Option, Question } from './types';

/** Every stem image: image_path first, then past-paper figures placed in the stem (a paper question can have several). */
function stemImages(q: Pick<Question, 'image_path' | 'figures'>): string[] {
  const out = [q.image_path, ...(q.figures || []).filter((f) => (f.where || 'stem') === 'stem').map((f) => f.url)];
  return [...new Set(out.filter((u): u is string => !!u))];
}

/** The option is only a picture ("which graph"); its text is a placeholder like "(figure)". */
const figureOnly = (o: Option) => !!o.figure_url && /^\s*(\(figure\))?\s*$/.test(o.value || '');

export function StemFigures({ q, className = 'max-h-72' }: { q: Pick<Question, 'image_path' | 'figures'>; className?: string }) {
  return <>{stemImages(q).map((u) => (
    <img key={u} src={resolveImagePath(u)} alt="" loading="lazy" className={`mt-3 w-auto mx-auto rounded-md bg-white ${className}`} />
  ))}</>;
}

/** Option text, its picture, or both. */
export function OptionBody({ o, text }: { o: Option; text?: string }) {
  return <>
    {!figureOnly(o) && <Latex>{text ?? o.value}</Latex>}
    {o.figure_url && <img src={resolveImagePath(o.figure_url)} alt={`Option figure`} loading="lazy"
      className={`${figureOnly(o) ? '' : 'mt-2 '}max-h-36 w-auto rounded-md bg-white`} />}
  </>;
}
