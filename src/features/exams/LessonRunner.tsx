import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Flame, Loader2, RotateCcw, Sparkles, Star, Trophy, X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '../../components/ui/alert-dialog';
import { Latex } from './Latex';
import { OptionBody, StemFigures } from './figures';
import { langFor, optionText, usePrefs, useQuestionTexts } from '../../lib/i18n';
import { type DraftAnswer, maxScore, normalizeExamConfig, prepareQuestions, scoreExam } from './engine';
import type { ExamConfig, ExamResult, ShuffledQuestion } from './types';
import { t_, tr } from '../../lib/tr';

const LETTERS = 'ABCDEFGH';
const FIELDS = ['question', 'options', 'explanation'];

// Encouraging lines (kid-friendly enough for school tracks, not childish for PG).
const RIGHT = [t_('Nice one!'), t_('Spot on!'), t_('You got it!'), t_('Brilliant!'), t_('Exactly right!'), t_('Great thinking!')];
const STREAK = [t_('{n} in a row! You\'re on fire'), t_('{n} in a row. Unstoppable!'), t_('{n} correct in a row!')];
const WRONG = [t_('Not quite, but now you know.'), t_('Close! Here\'s the idea.'), t_('Good try. Let\'s see why.'),
  t_('Mistakes are how it sticks. Look:')];
const pick = (xs: string[], seed: number) => xs[seed % xs.length];

type Phase = 'answer' | 'feedback' | 'retry-intro' | 'done';

/** A Duolingo-style lesson (learning path): one question at a time, Check -> instant feedback with the explanation,
 *  then the missed ones come back once ("Let's fix those"). The FIRST try of each question is what gets scored and
 *  saved, so the path's stars stay honest. Keyboard: 1-4 pick, Enter checks / continues. */
export function LessonRunner({ config: raw, title, onFinish, onQuit }: {
  config: ExamConfig; title: string;
  onFinish: (result: ExamResult, maxScore: number) => Promise<string | null>; // returns the saved attempt id
  onQuit: () => void;
}) {
  const config = useMemo(() => normalizeExamConfig(raw), [raw]);
  const [questions] = useState(() => prepareQuestions(config).filter((q) => (q.type ?? 'MCQ') === 'MCQ'));
  const [queue, setQueue] = useState<string[]>(() => questions.map((q) => q.id));
  const [pos, setPos] = useState(0);
  const [phase, setPhase] = useState<Phase>('answer');
  const [chosen, setChosen] = useState<number | null>(null);
  const [first, setFirst] = useState<Record<string, DraftAnswer>>({});
  const [retrying, setRetrying] = useState(false);
  const [streak, setStreak] = useState(0);
  const [best, setBest] = useState(0);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [saved, setSaved] = useState<'saving' | 'saved' | 'failed'>('saving');
  const startedAt = useRef(Date.now());
  const qStart = useRef(Date.now());
  const timers = useRef<Record<string, number>>({});
  const prefs = usePrefs();
  const lang = langFor(prefs, 'exam');
  const texts = useQuestionTexts(useMemo(() => questions.map((q) => q.id), [questions]), lang, FIELDS);

  const byId = useMemo(() => Object.fromEntries(questions.map((q) => [q.id, q])), [questions]);
  const q: ShuffledQuestion | undefined = byId[queue[pos]];
  const t = lang === 'en' || !q ? undefined : texts[q.id];
  const stem = q && t?.translated.includes('question') && t.fields.question ? t.fields.question : q?.question ?? '';
  const explanation = q && t?.translated.includes('explanation') && t.fields.explanation ? t.fields.explanation : q?.explanation ?? '';
  const correct = q != null && chosen === q.answer_label;
  const total = questions.length;
  const doneCount = Object.keys(first).length;
  const progress = retrying ? 1 : doneCount / Math.max(1, total);
  const seed = pos + doneCount * 7;

  const check = useCallback(() => {
    if (!q || chosen == null || phase !== 'answer') return;
    const ok = chosen === q.answer_label;
    if (!retrying && !(q.id in first)) {
      timers.current[q.id] = (Date.now() - qStart.current) / 1000;
      setFirst((f) => ({ ...f, [q.id]: { label: chosen } }));
    }
    setStreak((s) => {
      const n = ok ? s + 1 : 0;
      setBest((b) => Math.max(b, n));
      return n;
    });
    setPhase('feedback');
  }, [q, chosen, phase, retrying, first]);

  /** Scores and saves the first tries (once). The retry round is practice only. */
  const save = useCallback((answers: Record<string, DraftAnswer>) => {
    const result = scoreExam({ ...config, name: `${title}` }, questions, answers, timers.current, startedAt.current);
    setSaved('saving');
    onFinish(result, maxScore(config, questions)).then((id) => setSaved(id ? 'saved' : 'failed')).catch(() => setSaved('failed'));
  }, [config, questions, title, onFinish]);
  const savedOnce = useRef(false);
  const saveOnce = useCallback((answers: Record<string, DraftAnswer>) => {
    if (savedOnce.current) return;
    savedOnce.current = true;
    save(answers);
  }, [save]);

  const next = useCallback(() => {
    if (phase === 'retry-intro') { setPhase('answer'); return; }
    if (phase !== 'feedback' || !q) return;
    const missedNow = !correct;
    const nextQueue = retrying && missedNow ? [...queue, q.id] : queue; // in the retry round, misses come back again
    setChosen(null);
    qStart.current = Date.now();
    if (pos + 1 < nextQueue.length) {
      setQueue(nextQueue);
      setPos(pos + 1);
      setPhase('answer');
      return;
    }
    if (!retrying) {
      const missed = questions.filter((x) => first[x.id]?.label !== x.answer_label).map((x) => x.id);
      if (missed.length > 0) {
        setRetrying(true);
        setQueue(missed);
        setPos(0);
        setPhase('retry-intro');
        saveOnce(first); // the scored first tries are saved now
        return;
      }
      saveOnce(first);
      setPhase('done');
      return;
    }
    setPhase('done');
  }, [phase, q, correct, retrying, queue, pos, questions, first, saveOnce]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (confirmQuit) return;
      if (phase === 'answer' && q && /^[1-8]$/.test(e.key)) {
        const o = q.shuffledOptions[Number(e.key) - 1];
        if (o) setChosen(o.label);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (phase === 'answer') check(); else next();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, q, check, next, confirmQuit]);

  if (questions.length === 0) {
    return <div className="p-8 text-center"><p>{tr('No questions for this lesson yet.')}</p><Button className="mt-4" onClick={onQuit}>{tr('Back')}</Button></div>;
  }

  if (phase === 'done') {
    return <LessonDone questions={questions} first={first} best={best} title={title} saved={saved} onDone={onQuit} />;
  }

  return (
    <div className="min-h-screen bg-background flex flex-col" data-testid="lesson-runner">
      {/* Top bar: quit, progress, streak */}
      <div className="sticky top-0 z-10 bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
          <button type="button" aria-label={tr('Quit lesson')} onClick={() => setConfirmQuit(true)} className="rounded-full p-1.5 text-muted-foreground hover:bg-secondary">
            <X className="h-5 w-5" />
          </button>
          <div className="h-3 flex-1 rounded-full bg-secondary overflow-hidden" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${Math.max(4, progress * 100)}%` }} />
          </div>
          <span className={`inline-flex items-center gap-1 text-sm font-bold tabular-nums ${streak >= 2 ? 'text-orange-500' : 'text-muted-foreground'}`} aria-label={tr('{p0} in a row', { p0: streak })}>
            <Flame className={`h-5 w-5 ${streak >= 2 ? 'fill-orange-400' : ''}`} />{streak}
          </span>
        </div>
      </div>

      {phase === 'retry-intro' ? (
        <div className="mx-auto flex max-w-2xl flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
          <RotateCcw className="h-12 w-12 text-primary" />
          <h2 className="text-2xl font-bold">{tr('Let\'s fix those')}</h2>
          <p className="text-muted-foreground">{tr('The ones you missed come back once more. This round is just practice, your score is already saved.')}</p>
          <Button size="lg" className="h-12 px-10" onClick={next} autoFocus>{tr('Let\'s go')}</Button>
          <button type="button" className="text-sm text-muted-foreground underline" onClick={() => setPhase('done')}>{tr('Skip')}</button>
        </div>
      ) : q && (
        <>
          <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-48 pt-4">
            {retrying && <p className="mb-2 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary"><RotateCcw className="h-3 w-3" />{tr('Second chance')}</p>}
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{q.topic}</p>
            <div className="mt-2 text-lg leading-relaxed"><Latex>{stem}</Latex></div>
            <StemFigures q={q} />
            <div className="mt-5 space-y-2.5" role="radiogroup">
              {q.shuffledOptions.map((o, i) => {
                const sel = chosen === o.label;
                const show = phase === 'feedback';
                const isAns = o.label === q.answer_label;
                const tone = show
                  ? isAns ? 'border-emerald-500 bg-emerald-500/10' : sel ? 'border-rose-500 bg-rose-500/10' : 'border-border opacity-60'
                  : sel ? 'border-primary bg-primary/10 ring-2 ring-primary/30' : 'border-border hover:border-primary/60';
                return (
                  <button key={o.label} type="button" role="radio" aria-checked={sel} disabled={show}
                    onClick={() => setChosen(o.label)}
                    className={`w-full flex items-start gap-3 rounded-2xl border-2 border-b-4 bg-card p-3.5 text-left transition active:translate-y-0.5 ${tone}`}>
                    <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg border text-xs font-bold ${sel && !show ? 'border-primary text-primary' : 'border-border text-muted-foreground'}`}>
                      {show && isAns ? <Check className="h-4 w-4 text-emerald-600" /> : show && sel ? <X className="h-4 w-4 text-rose-600" /> : LETTERS[i]}
                    </span>
                    <span className="min-w-0 flex-1 pt-0.5"><OptionBody o={o} text={optionText(t, o.label)} /></span>
                  </button>
                );
              })}
            </div>
          </main>

          {/* Bottom: Check, then the feedback panel */}
          <div className={`fixed inset-x-0 bottom-0 z-20 border-t-2 ${phase === 'feedback' ? (correct ? 'border-emerald-500/50' : 'border-rose-500/50') : 'border-border'} bg-card`}>
            <div className="mx-auto max-w-2xl px-4 py-4 space-y-3">
              {phase === 'feedback' && (
                <div className="max-h-[40vh] overflow-y-auto space-y-2" aria-live="polite">
                  <p className={`flex items-center gap-2 text-lg font-bold ${correct ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                    {correct ? <Sparkles className="h-5 w-5" /> : <RotateCcw className="h-5 w-5" />}
                    {correct
                      ? (streak >= 3 ? tr(pick(STREAK, seed), { n: streak }) : tr(pick(RIGHT, seed)))
                      : tr(pick(WRONG, seed))}
                  </p>
                  {!correct && explanation && (
                    <div className="text-sm leading-relaxed text-foreground/90"><Latex>{explanation}</Latex></div>
                  )}
                  {correct && explanation && (
                    <details className="text-sm">
                      <summary className="cursor-pointer text-muted-foreground">{tr('Why it works')}</summary>
                      <div className="mt-1 leading-relaxed"><Latex>{explanation}</Latex></div>
                    </details>
                  )}
                </div>
              )}
              {phase === 'answer' ? (
                <Button size="lg" className="w-full h-12 text-base font-bold" disabled={chosen == null} onClick={check} data-testid="lesson-check">
                  {tr('Check')}
                </Button>
              ) : (
                <Button size="lg" autoFocus className={`w-full h-12 text-base font-bold ${correct ? '' : 'bg-rose-600 hover:bg-rose-600/90 text-white'}`} onClick={next} data-testid="lesson-continue">
                  {tr('Continue')}
                </Button>
              )}
            </div>
          </div>
        </>
      )}

      <AlertDialog open={confirmQuit} onOpenChange={setConfirmQuit}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tr('Leave this lesson?')}</AlertDialogTitle>
            <AlertDialogDescription>{retrying ? tr('Your score is already saved.') : tr('You\'re doing great. If you leave now, this lesson won\'t count.')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tr('Keep going')}</AlertDialogCancel>
            <AlertDialogAction onClick={onQuit}>{tr('Leave')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function LessonDone({ questions, first, best, title, saved, onDone }: {
  questions: ShuffledQuestion[]; first: Record<string, DraftAnswer>; best: number; title: string;
  saved: 'saving' | 'saved' | 'failed'; onDone: () => void;
}) {
  const right = questions.filter((q) => first[q.id]?.label === q.answer_label).length;
  const pct = Math.round((100 * right) / Math.max(1, questions.length));
  const xp = right * 10 + (best >= 3 ? 5 : 0) + (right === questions.length ? 10 : 0);
  const headline = pct === 100 ? tr('Perfect lesson!') : pct >= 80 ? tr('Great job!') : pct >= 50 ? tr('Nice work!') : tr('Lesson complete!');
  const sub = pct >= 50 ? tr('Every lesson moves your stars up.') : tr('Tough chapter. Doing it again is how it sticks, you\'ll get there.');
  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-6 px-6 text-center" data-testid="lesson-done">
      <Confetti />
      <div className="grid h-24 w-24 place-items-center rounded-full bg-amber-400/20">
        {pct === 100 ? <Trophy className="h-12 w-12 text-amber-500" /> : <Star className="h-12 w-12 fill-amber-400 text-amber-500" />}
      </div>
      <div>
        <h1 className="text-3xl font-extrabold">{headline}</h1>
        <p className="mt-1 text-muted-foreground">{title}</p>
        <p className="mt-2 text-sm text-muted-foreground">{sub}</p>
      </div>
      <div className="grid w-full max-w-sm grid-cols-3 gap-2">
        <Tile label={tr('Right')} value={`${right}/${questions.length}`} tone="text-emerald-600 dark:text-emerald-400" />
        <Tile label={tr('XP')} value={`+${xp}`} tone="text-amber-600 dark:text-amber-400" />
        <Tile label={tr('Best streak')} value={String(best)} tone="text-orange-600 dark:text-orange-400" />
      </div>
      <p className="text-xs text-muted-foreground h-4">
        {saved === 'saving' ? <span className="inline-flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" />{tr('Saving…')}</span>
          : saved === 'failed' ? tr('Couldn\'t save this lesson. Check your connection.') : tr('Saved to your path')}
      </p>
      <Button size="lg" className="h-12 w-full max-w-sm text-base font-bold" onClick={onDone} autoFocus>{tr('Continue')}</Button>
    </div>
  );
}

function Tile({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="rounded-2xl border-2 border-border bg-card p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`mt-1 text-xl font-extrabold tabular-nums ${tone}`}>{value}</p>
    </div>
  );
}

/** Light CSS confetti (no library); hidden for reduced motion. */
function Confetti() {
  const bits = useMemo(() => Array.from({ length: 36 }, (_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 0.6, dur: 1.6 + Math.random() * 1.2, rot: Math.random() * 360,
    color: ['#10b981', '#f59e0b', '#3b82f6', '#ec4899', '#8b5cf6'][i % 5],
  })), []);
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden motion-reduce:hidden">
      <style>{`@keyframes lesson-fall{0%{transform:translateY(-10vh) rotate(0)}100%{transform:translateY(110vh) rotate(540deg)}}`}</style>
      {bits.map((b, i) => (
        <span key={i} className="absolute top-0 h-3 w-2 rounded-sm"
          style={{ left: `${b.left}%`, background: b.color, transform: `rotate(${b.rot}deg)`,
            animation: `lesson-fall ${b.dur}s ${b.delay}s ease-in forwards` }} />
      ))}
    </div>
  );
}
