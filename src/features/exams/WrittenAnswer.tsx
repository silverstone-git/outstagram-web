import { useRef, useState } from 'react';
import { Camera, ClipboardCheck, Loader2, Minus, Plus, X as XIcon } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Latex } from './Latex';
import type { ShuffledQuestion, UserAnswer } from './types';
import { ExamAPI, LimitError, type AnswerCheck, type Quota } from './examApi';
import { compressImage } from '../../lib/compress';
import { studyOnly } from '../../lib/age';
import { tr } from '../../lib/tr';

const MAX_PHOTOS = 2, PHOTO_BYTES = 300_000;
const dataUrl = (f: File) => new Promise<string>((ok, bad) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result)); r.onerror = () => bad(r.error); r.readAsDataURL(f);
});

/** A written question in the review: the student's answer, marks they give themselves, and the AI examiner (Pro / Contributor).
 *  The official answer itself is free for everyone and shown below by ExamResults. */
export function WrittenAnswer({ q, a, mark, onMark, onQuota, lang }: {
  q: ShuffledQuestion; a?: UserAnswer; lang: string;
  mark: number | undefined; onMark: (m: number | undefined) => void; onQuota: (quota: Quota | null) => void;
}) {
  const total = q.marks ?? 1;
  const text = a?.enteredAnswer?.trim() ?? '';
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<AnswerCheck | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const addPhotos = async (list: FileList | null) => {
    setError(null);
    try {
      const next = await Promise.all([...(list ?? [])].slice(0, MAX_PHOTOS - photos.length).map(async (f) => {
        const small = await compressImage(f, PHOTO_BYTES);
        if (!/^image\/(jpeg|png|webp)$/.test(small.type) || small.size > PHOTO_BYTES * 1.1) throw new Error('unreadable');
        return dataUrl(small);
      }));
      setPhotos((p) => [...p, ...next].slice(0, MAX_PHOTOS));
    } catch { setError(tr('This photo can\'t be used. Try a JPEG or PNG.')); }
    if (file.current) file.current.value = '';
  };
  const check = async () => {
    setBusy(true); setError(null);
    try {
      const r = await ExamAPI.checkAnswer(q.id, text, photos, lang);
      setRes(r); onMark(r.score);
      if (r.quota) onQuota(r.quota);
    } catch (e) {
      if (!(e instanceof LimitError)) setError(e instanceof Error && !(e instanceof TypeError) ? e.message : tr('The examiner could not be reached. Try again.'));
    } finally { setBusy(false); }
  };
  const step = (d: number) => onMark(Math.min(total, Math.max(0, (mark ?? 0) + d)));

  return (
    <div className="space-y-3" data-testid="written-answer">
      <div className="rounded-lg border border-border p-3">
        <p className="text-xs font-semibold text-muted-foreground mb-1">{tr('Your answer')}</p>
        {text ? <div className="whitespace-pre-wrap break-words">{text}</div>
          : <p className="text-muted-foreground">{tr('Nothing typed. If you wrote it on paper, compare it with the official answer below.')}</p>}
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-3">
        <p className="min-w-0 flex-1 basis-40 text-xs text-muted-foreground">{tr('Compare with the official answer and give yourself marks')}</p>
        <div className="flex items-center gap-1" role="group" aria-label={tr('Your marks')}>
          <Button size="icon" variant="outline" className="h-11 w-11" aria-label={tr('Less')} disabled={!mark} onClick={() => step(-0.5)}><Minus className="w-4 h-4" /></Button>
          <span className="min-w-16 text-center font-semibold tabular-nums" data-testid="self-mark" aria-live="polite">{mark ?? '–'} / {total}</span>
          <Button size="icon" variant="outline" className="h-11 w-11" aria-label={tr('More')} disabled={mark === total} onClick={() => step(0.5)}><Plus className="w-4 h-4" /></Button>
        </div>
      </div>

      {!studyOnly() && (
        <div className="rounded-lg border border-border p-3 space-y-2">
          <p className="text-xs text-muted-foreground">{tr('The AI examiner marks your answer step by step against the official one.')}</p>
          {photos.length > 0 && (
            <div className="flex gap-2">
              {photos.map((p, i) => (
                <span key={i} className="relative">
                  <img src={p} alt={tr('Photo of your answer')} className="h-20 w-20 rounded-md border border-border object-cover" />
                  <button type="button" aria-label={tr('Remove photo')} onClick={() => setPhotos((l) => l.filter((_, k) => k !== i))}
                    className="absolute -right-2 -top-2 grid h-7 w-7 place-items-center rounded-full border border-border bg-card"><XIcon className="w-4 h-4" /></button>
                </span>
              ))}
            </div>
          )}
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden data-testid="answer-photo" onChange={(e) => void addPhotos(e.target.files)} />
          <div className="flex flex-wrap gap-2">
            <Button className="h-11 flex-1" variant="outline" disabled={busy || photos.length >= MAX_PHOTOS} onClick={() => file.current?.click()}>
              <Camera className="w-4 h-4" /> {tr('Add a photo')}
            </Button>
            <Button className="h-11 flex-1" data-testid="ai-check" disabled={busy || (!text && !photos.length)} onClick={() => void check()}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ClipboardCheck className="w-4 h-4" />} {busy ? tr('Marking...') : tr('Check with AI')}
            </Button>
          </div>
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
          {res && (
            <div className="space-y-2 pt-1" data-testid="ai-check-result">
              <p className="text-base font-semibold tabular-nums">{tr('{score} out of {total}', { score: res.score, total: res.out_of })}</p>
              {res.unreadable && <p className="text-xs">{tr('Could not read: {what}', { what: res.unreadable })}</p>}
              <ul className="space-y-2">
                {res.steps.map((s, i) => (
                  <li key={i} className="flex gap-3">
                    <span className={`shrink-0 w-14 h-6 grid place-items-center rounded-md text-xs font-semibold tabular-nums ${s.got > 0 ? 'bg-primary/15 text-primary' : 'bg-secondary text-muted-foreground'}`}>{s.got} / {s.marks}</span>
                    <span className="min-w-0 flex-1"><Latex>{s.point}</Latex>{s.why && <span className="block text-xs text-muted-foreground"><Latex>{s.why}</Latex></span>}</span>
                  </li>
                ))}
              </ul>
              {res.feedback && <div className="rounded-md bg-secondary/50 p-2"><Latex>{res.feedback}</Latex></div>}
              <p className="text-[11px] text-muted-foreground">{tr('AI marking can be wrong. The official answer below decides.')}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
