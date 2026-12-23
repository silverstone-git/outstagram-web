import { useEffect, useState } from 'react';
import { ArrowLeft, Layers, Loader2, PartyPopper } from 'lucide-react';
import { toast } from 'sonner';
import { EquationZone } from './EquationPicker';
import { ExamAPI } from './examApi';
import { Latex } from './Latex';
import type { ExamResult, ShuffledQuestion, UserAnswer } from './types';
import { MeAPI, utc } from '../me/meApi';
import { studyOnly } from '../../lib/age';
import { tr } from '../../lib/tr';
import * as device from './deviceStudy';

/** Mistake flashcards on the web, same deck as the app (outstagram_mobile lib/features/exams/flashcards.dart): the
 *  questions you got wrong in your recent saved attempts, scheduled by the server's recall cards (Leitner boxes,
 *  GET /me/recall). "Got it" moves a card up a box, "Again" sends it back. The app's one-time /me/recall/import
 *  only uploads its old local progress, so the web never needs it. Without an account both the results and the
 *  schedule are this browser's (deviceStudy.ts). */
export interface Card { q: ShuffledQuestion; a: UserAnswer; exam: string }

const ATTEMPTS = 15;
const PER_SESSION = 20;
const attempted = (a: UserAnswer) => a.selectedOptionLabel != null || !!a.selectedOptionLabels?.length || !!a.enteredAnswer;

/** Cards from the results kept in this browser: missed questions, newest first. */
export function deviceDeck(): { due: Card[]; total: number; learnt: number } {
  const all = missed(device.savedResults().map((s) => s.result)), slots = device.schedule(), now = Date.now();
  const learnt = all.filter((c) => device.isLearnt(slots[c.q.id]?.box ?? 0)).length;
  const due = all.filter((c) => { const s = slots[c.q.id]; return !s || (!device.isLearnt(s.box) && s.due <= now); });
  return { due, total: all.length, learnt };
}

function missed(results: (ExamResult | undefined)[]): Card[] {
  const seen = new Set<string>();
  const all: Card[] = [];
  for (const r of results) {
    if (!r) continue;
    const byId = new Map(r.originalQuestions.map((q) => [q.id, q]));
    for (const a of r.answers) {
      if (!attempted(a) || a.isCorrect) continue;
      const q = byId.get(a.questionId);
      if (!q?.id || !q.question?.trim() || seen.has(q.id)) continue;
      seen.add(q.id);
      all.push({ q, a, exam: r.examName });
    }
  }
  return all;
}

async function loadDeck(): Promise<{ due: Card[]; total: number; learnt: number }> {
  if (studyOnly()) { const d = deviceDeck(); return { ...d, due: d.due.slice(0, PER_SESSION) }; }
  const [list, recall] = await Promise.all([ExamAPI.attempts(1), MeAPI.questionCards()]);
  const details = await Promise.all(list.slice(0, ATTEMPTS).map((s) => ExamAPI.attempt(s.attempt_id).catch(() => null)));
  const all = missed(details.map((d) => d?.result));
  const cards = new Map(recall.cards.map((c) => [c.ref, c]));
  const now = Date.now();
  let learnt = 0;
  const due: Card[] = [];
  for (const c of all) {
    const s = cards.get(c.q.id);
    if (s?.learnt) learnt++;
    else if (!s || utc(s.due_at).getTime() <= now) due.push(c);
  }
  return { due: due.slice(0, PER_SESSION), total: all.length, learnt };
}

const answerText = (q: ShuffledQuestion): string => {
  if (q.type === 'NAT') return q.answer_value ?? (q.answer_range ? `${q.answer_range.min} – ${q.answer_range.max}` : '');
  const labels = q.type === 'MSQ' ? q.answer_labels ?? [] : q.answer_label != null ? [q.answer_label] : [];
  return (q.options ?? []).filter((o) => labels.includes(o.label)).map((o) => o.value).join('\n\n');
};
const pickedText = (q: ShuffledQuestion, a: UserAnswer): string => {
  if (a.enteredAnswer) return a.enteredAnswer;
  const labels = a.selectedOptionLabels?.length ? a.selectedOptionLabels : a.selectedOptionLabel != null ? [a.selectedOptionLabel] : [];
  return (q.options ?? []).filter((o) => labels.includes(o.label)).map((o) => o.value).join('\n\n');
};

export function QuestionCards({ onBack }: { onBack: () => void }) {
  const [queue, setQueue] = useState<Card[] | null>(null);
  const [counts, setCounts] = useState({ total: 0, learnt: 0 });
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [done, setDone] = useState(0);

  useEffect(() => {
    loadDeck()
      .then((d) => { setCounts({ total: d.total, learnt: d.learnt }); setQueue(d.due); })
      .catch((e) => setError(e instanceof Error ? e.message : tr('Could not load your flashcards')));
  }, []);

  const grade = (gotIt: boolean) => {
    if (!queue?.length) return;
    const [c, ...rest] = queue;
    setQueue(gotIt ? rest : [...rest, c]);
    if (gotIt) setDone((d) => d + 1);
    setShown(false);
    window.scrollTo({ top: 0 });
    if (studyOnly()) {
      try { device.gradeQuestion(c.q.id, gotIt ? 'good' : 'again'); } catch { toast.error(tr('Your browser is out of space.')); }
      return;
    }
    MeAPI.gradeQuestion(gotIt ? 'good' : 'again', { question_id: c.q.id })
      .catch(() => toast.error(tr('Could not save that grade. Check your connection.')));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!queue?.length || (e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (!shown && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); setShown(true); }
      else if (shown && (e.key === '1' || e.key === '2')) grade(e.key === '2');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const c = queue?.[0];
  return (
    <div className="max-w-2xl mx-auto px-4 pt-4 pb-8 space-y-4" data-testid="question-cards-screen">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="w-4 h-4" />{studyOnly() ? tr('Study') : tr('Review')}
      </button>
      <header>
        <h1 className="text-2xl font-bold text-primary">{tr('Mistake flashcards')}</h1>
        <p className="text-sm text-muted-foreground">{tr('Questions you got wrong. Recall the answer, then check.')}</p>
      </header>

      {error && !queue ? <p className="text-sm text-destructive">{error}</p>
        : queue === null ? <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
          : counts.total === 0 ? (
            <Note icon={<Layers className="w-10 h-10 text-primary" />}
              text={tr('No mistakes yet. Questions you get wrong in an exam turn into flashcards here.')} />
          ) : !c ? (
            <Note icon={<PartyPopper className="w-10 h-10 text-primary" />}
              text={done > 0 ? tr('Well done! {p0} cards done. Come back later for the next round.', { p0: done })
                : tr('No cards due right now. Come back later for the next round.')}
              footer={tr('{p0} cards · {p1} learnt', { p0: counts.total, p1: counts.learnt })} />
          ) : (
            <>
              <div className="h-1.5 rounded-full bg-secondary overflow-hidden">
                <div className="h-full bg-primary transition-all" style={{ width: `${(100 * done) / (done + queue.length)}%` }} />
              </div>
              <div className="rounded-2xl border border-border bg-card p-5 space-y-4" data-testid="question-card">
                <p className="text-xs text-muted-foreground truncate">{c.exam}{c.q.topic ? ` · ${c.q.topic}` : ''}</p>
                <EquationZone className="leading-relaxed" meta={{ source: 'question', question_id: c.q.id }}><Latex>{c.q.question}</Latex></EquationZone>
                {c.q.type !== 'NAT' && (c.q.options?.length ?? 0) > 0 && (
                  <ol className="space-y-1.5">
                    {c.q.options!.map((o, i) => (
                      <li key={o.label} className="flex gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                        <span className="shrink-0 font-semibold text-muted-foreground">{String.fromCharCode(65 + i)}.</span>
                        <span className="min-w-0"><Latex>{o.value}</Latex></span>
                      </li>
                    ))}
                  </ol>
                )}
                {shown && (
                  <div className="space-y-3 border-t border-border pt-4" data-testid="question-card-back">
                    <div>
                      <p className="text-xs font-medium text-muted-foreground">{tr('You answered')}</p>
                      <div className="text-sm text-destructive"><Latex>{pickedText(c.q, c.a) || '—'}</Latex></div>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-muted-foreground">{tr('Correct answer')}</p>
                      <div className="text-sm font-medium"><Latex>{answerText(c.q) || '—'}</Latex></div>
                    </div>
                    {c.q.explanation?.trim() && (
                      <EquationZone className="rounded-xl bg-secondary/60 p-3 text-sm leading-relaxed" meta={{ source: 'explanation', question_id: c.q.id }}><Latex>{c.q.explanation}</Latex></EquationZone>
                    )}
                  </div>
                )}
              </div>
              {!shown ? (
                <button type="button" onClick={() => setShown(true)} data-testid="question-card-show"
                  className="w-full rounded-xl bg-primary text-primary-foreground py-3 font-semibold hover:opacity-90">
                  {tr('Show answer')}
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => grade(false)} data-testid="question-card-again"
                    className="rounded-xl py-3 font-semibold border border-border bg-card hover:border-primary">
                    {tr('Again')} <span className="hidden sm:inline text-xs opacity-60">(1)</span>
                  </button>
                  <button type="button" onClick={() => grade(true)} data-testid="question-card-good"
                    className="rounded-xl py-3 font-semibold bg-primary text-primary-foreground hover:opacity-90">
                    {tr('Got it')} <span className="hidden sm:inline text-xs opacity-60">(2)</span>
                  </button>
                </div>
              )}
            </>
          )}
    </div>
  );
}

function Note({ icon, text, footer }: { icon: React.ReactNode; text: string; footer?: string }) {
  return (
    <div className="flex flex-col items-center text-center gap-3 py-10 px-6">
      {icon}
      <p>{text}</p>
      {footer && <p className="text-xs text-muted-foreground">{footer}</p>}
    </div>
  );
}
