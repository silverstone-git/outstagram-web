import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowLeft, Bot, Check, CheckCheck, ChevronDown, Clock, GraduationCap, Lightbulb, MessageCircle, FlaskConical, PartyPopper, Minus, RotateCcw, Share2, X as XIcon } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Progress } from '../../components/ui/progress';
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '../../components/ui/drawer';
import { Latex } from './Latex';
import { OptionBody, StemFigures } from './figures';
import { QuestionChat } from './QuestionChat';
import type { ExamResult, ShuffledQuestion, UserAnswer } from './types';
import { autoScored, formatTime, isRightOption } from './engine';
import { WrittenAnswer } from './WrittenAnswer';
import { isWritten, loadWrittenMarks, saveWrittenMarks } from './written';
import type { FavoriteEquation, Quota } from './examApi';
import { EquationZone, focusEquation, type EquationSource } from './EquationPicker';
import { ResultCardDialog } from './ResultCard';
import { langFor, offerMakeDefault, useLanguages, usePrefs, useQuestionTexts } from '../../lib/i18n';
import { AiTranslatedBadge, LanguageMenu, ReportTranslationButton, ReportTranslationDialog } from '../../components/LanguageUI';
import { tr } from '../../lib/tr';
import { studyOnly, studyOnlyTeen } from '../../lib/age';
import { AskOtherAI } from './AskOtherAI';
import { fmtAnswer } from './format';

type Filter = 'all' | 'written' | 'wrong' | 'skipped' | 'flagged';
const attempted = (a?: UserAnswer) =>
  !!a && (a.selectedOptionLabel != null || (a.selectedOptionLabels?.length ?? 0) > 0 || (a.enteredAnswer ?? '') !== '');

function correctText(q: ShuffledQuestion): string {
  if ((q.type || 'MCQ') === 'NAT') return q.answer_range ? `${fmtAnswer(q.answer_range.min)} – ${fmtAnswer(q.answer_range.max)}` : fmtAnswer(q.answer_value);
  return '';
}

export function ExamResults({ result, maxScore, attemptId, quota, onQuota, onBack, onRetake, onPostCard, openChatFor, focus, tutorQuestions }: {
  result: ExamResult;
  maxScore: number;
  attemptId: string | null;
  quota: Quota | null;
  onQuota: (q: Quota | null) => void;
  onBack: () => void;
  onRetake?: () => void;
  onPostCard?: (card: File, caption: string) => void; // "Post to feed" from the share card
  openChatFor?: string; // question id: open its tutor chat right away (from tutor history)
  focus?: FavoriteEquation | null; // from "Saved equations": open where it was saved and flash it
  tutorQuestions?: string[]; // asked the AI tutor about these (badge)
}) {
  const guest = studyOnly(); // no account: no tutor, no reports
  const askOther = studyOnlyTeen();
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpenState] = useState<string | null>(null);
  // Resumable review (user 2026-12-21): questions opened so far, per attempt, so a review left halfway resumes.
  const seenKey = `review_seen_v1:${attemptId ?? result.examName}`;
  const [seen, setSeen] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem(seenKey) || '[]') as string[]); } catch { return new Set(); }
  });
  const [asked, setAsked] = useState<Set<string>>(() => new Set(tutorQuestions ?? []));
  const setOpen = (id: string | null) => {
    setOpenState(id);
    if (id && !seen.has(id)) {
      const next = new Set(seen).add(id);
      setSeen(next);
      try { localStorage.setItem(seenKey, JSON.stringify([...next])); } catch { /* storage full: still works this visit */ }
    }
  };
  const [chatFor, setChatFor] = useState<ShuffledQuestion | null>(null);
  const [coachFor, setCoachFor] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  // Explanations/hints language: picked here, else the user's default (plan: outstagram_mobile/docs/i18n.md)
  const prefs = usePrefs();
  const languages = useLanguages();
  const [pickedLang, setPickedLang] = useState<string | null>(null);
  const lang = pickedLang ?? langFor(prefs, 'explain');
  const [original, setOriginal] = useState<Set<string>>(new Set());
  const [reporting, setReporting] = useState<{ id: string; field: string } | null>(null);
  const texts = useQuestionTexts(result.originalQuestions.map((q) => q.id), lang);
  const byId = useMemo(() => new Map(result.answers.map((a) => [a.questionId, a])), [result]);
  useEffect(() => {
    if (!openChatFor) return;
    const q = result.originalQuestions.find((x) => x.id === openChatFor);
    if (q) { setOpenState(q.id); if (focus?.source !== 'question' && focus?.source !== 'option' && focus?.source !== 'explanation') setChatFor(q); }
  }, [openChatFor, result, focus]);
  useEffect(() => {
    if (!focus || focus.source === 'tutor' || !focus.question_id) return;
    setFilter('all');
    focusEquation(focus.latex, `[data-q="${CSS.escape(focus.question_id)}"]`);
  }, [focus]);
  const eq = (q: ShuffledQuestion, source: 'question' | 'option' | 'explanation') => (): EquationSource => ({
    source, attempt_id: attemptId, question_id: q.id, context: String(q.question ?? '').slice(0, 300), skill: null, message_id: null, post_id: null });
  const scored = autoScored(result.originalQuestions);
  const written = result.originalQuestions.filter(isWritten);
  const marksKey = attemptId ?? result.id;
  const [marks, setMarks] = useState<Record<string, number>>(() => ({ ...loadWrittenMarks(result.id), ...loadWrittenMarks(marksKey) }));
  const setMark = (id: string, m: number | undefined) => setMarks((old) => {
    const next = { ...old };
    if (m == null) delete next[id]; else next[id] = m;
    saveWrittenMarks(marksKey, next);
    return next;
  });
  const skipped = scored.filter((q) => !attempted(byId.get(q.id))).length;
  const wrong = scored.length - result.correctAnswers - skipped;
  const topics = Object.entries(result.accuracyPerTopic).sort((a, b) => a[1] - b[1]);
  const list = result.originalQuestions.map((q, i) => ({ q, i, a: byId.get(q.id) })).filter(({ q, a }) =>
    filter === 'all' ? true : filter === 'written' ? isWritten(q) : filter === 'flagged' ? !!a?.isFlagged
      : !isWritten(q) && (filter === 'wrong' ? attempted(a) && !a!.isCorrect : !attempted(a)));
  const pct = maxScore > 0 ? Math.max(0, (result.score / maxScore) * 100) : result.accuracy;
  const mistakes = scored.filter((q) => !byId.get(q.id)?.isCorrect);
  const todo = mistakes.filter((q) => !seen.has(q.id));
  const continueReview = () => {
    const q = todo[0];
    if (!q) return;
    setFilter('all');
    setOpen(q.id);
    requestAnimationFrame(() => document.querySelector(`[data-q="${CSS.escape(q.id)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  return (
    <div className="min-h-screen bg-background pb-24">
      <header className="sticky top-0 z-20 bg-card/95 backdrop-blur border-b border-border">
        <div className="max-w-3xl mx-auto flex items-center gap-2 px-3 py-2">
          <Button variant="ghost" size="icon" aria-label={tr('Back to exams')} onClick={onBack}><ArrowLeft className="w-5 h-5" /></Button>
          <p className="min-w-0 flex-1 text-sm font-medium truncate">{result.examName}</p>
          <LanguageMenu value={lang} label={tr('Language of explanations and hints')} onChange={(code) => {
            setPickedLang(code); setOriginal(new Set());
            offerMakeDefault(languages, 'explain', code, tr('Explanations and hints'));
          }} />
          <Button size="sm" variant="secondary" onClick={() => setSharing(true)}><Share2 className="w-4 h-4" /> {tr('Share')}</Button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pt-4 space-y-4">
        <section className="rounded-2xl border border-border bg-gradient-to-br from-primary/15 to-card p-4">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">{tr('Score')}</p>
          <p className="text-4xl font-bold tabular-nums">
            {Number(result.score.toFixed(2))}<span className="text-lg text-muted-foreground font-normal"> / {Number(maxScore.toFixed(2))}</span>
          </p>
          <Progress value={pct} className="mt-3 h-2" />
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
            <Stat icon={<Check className="w-4 h-4 text-primary" />} label={tr('Correct')} value={result.correctAnswers} />
            <Stat icon={<XIcon className="w-4 h-4 text-destructive" />} label={tr('Wrong')} value={wrong} />
            <Stat icon={<Minus className="w-4 h-4 text-muted-foreground" />} label={tr('Skipped')} value={skipped} />
            <Stat icon={<Clock className="w-4 h-4 text-accent" />} label={tr('Time')} value={formatTime(result.totalTimeTaken)} />
          </div>
          {written.length > 0 && (
            <button type="button" data-testid="written-total" onClick={() => setFilter('written')}
              className="mt-2 w-full rounded-lg border border-border bg-card/70 p-2 text-left text-sm state">
              <span className="block text-xs text-muted-foreground">{tr('Written answers ({n} of {total} marked)', { n: written.filter((q) => marks[q.id] != null).length, total: written.length })}</span>
              <span className="font-semibold tabular-nums">{written.reduce((s, q) => s + (marks[q.id] ?? 0), 0)} / {written.reduce((s, q) => s + (q.marks ?? 1), 0)}</span>
            </button>
          )}
        </section>

        {topics.length > 1 && (
          <section className="rounded-2xl border border-border bg-card p-4 space-y-3">
            <h2 className="text-sm font-semibold">{tr('By topic')} <span className="font-normal text-muted-foreground">{tr('(weakest first)')}</span></h2>
            {topics.map(([t, acc]) => (
              <div key={t} className="space-y-1">
                <div className="flex justify-between gap-2 text-xs"><span className="truncate">{t}</span><span className="tabular-nums text-muted-foreground">{Math.round(acc * 100)}%</span></div>
                <Progress value={acc * 100} className="h-1.5" />
              </div>
            ))}
          </section>
        )}

        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{tr('Review')}</h2>
            {onRetake && <Button size="sm" variant="ghost" onClick={onRetake}><RotateCcw className="w-4 h-4" /> {tr('Retake')}</Button>}
          </div>
          <div className="flex gap-2 overflow-x-auto -mx-4 px-4 pb-1" role="tablist">
            {([['all', 'All'], ['wrong', tr('Wrong ({wrong})', { wrong })], ['skipped', tr('Skipped ({skipped})', { skipped })], ...(written.length ? [['written', tr('Written ({n})', { n: written.length })]] : []), ['flagged', 'Flagged']] as [Filter, string][]).map(([f, label]) => (
              <button key={f} role="tab" aria-selected={filter === f} type="button" onClick={() => setFilter(f)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs border ${filter === f ? 'bg-primary text-primary-foreground border-primary' : 'border-border bg-card'}`}>{label}</button>
            ))}
          </div>
          {mistakes.length > 0 && (
            <div data-testid="review-progress" className={`flex items-center gap-3 rounded-xl border p-3 ${todo.length === 0 ? 'border-primary/40 bg-primary/5' : 'border-border bg-card'}`}>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                {todo.length === 0 ? <PartyPopper className="h-5 w-5" /> : <GraduationCap className="h-5 w-5" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">
                  {todo.length === 0 ? tr('All reviewed. Brilliant!')
                    : todo.length === mistakes.length ? tr('{n} to learn from', { n: mistakes.length })
                      : tr('{p0} of {p1} reviewed', { p0: mistakes.length - todo.length, p1: mistakes.length })}
                </p>
                <div className="mt-1.5 h-1.5 rounded-full bg-secondary overflow-hidden">
                  <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(100 * (mistakes.length - todo.length)) / mistakes.length}%` }} />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {todo.length === 0 ? (guest ? tr('Try a new set on the same subject to make them stick.') : tr('They will come back in your daily review, so they stick.'))
                    : todo.length === mistakes.length ? tr('Each one you open is a mark you can win back.') : tr('Nice progress. Pick up where you stopped.')}
                </p>
              </div>
              {todo.length > 0 && <Button size="sm" data-testid="continue-review" onClick={continueReview}>{todo.length === mistakes.length ? tr('Start') : tr('Continue')}</Button>}
            </div>
          )}
          {list.length === 0 && <p className="text-sm text-muted-foreground py-6 text-center">{tr('Nothing here.')}</p>}
          {list.map(({ q, i, a }) => {
            const status = isWritten(q) ? 'written' : !attempted(a) ? 'skipped' : a!.isCorrect ? 'correct' : 'wrong';
            const isOpen = open === q.id;
            return (
              <article key={q.id} data-q={q.id} className="rounded-xl border border-border bg-card overflow-hidden">
                <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : q.id)} className="w-full flex items-start gap-3 p-3 text-left">
                  <span className={`shrink-0 mt-0.5 grid place-items-center w-7 h-7 rounded-full text-xs font-semibold ${status === 'correct' ? 'bg-primary/20 text-primary' : status === 'wrong' ? 'bg-destructive/20 text-destructive' : 'bg-secondary text-muted-foreground'}`}>{i + 1}</span>
                  <span className={`min-w-0 flex-1 text-sm ${isOpen ? '' : 'line-clamp-2'}`}>{isOpen
                    ? <EquationZone as="span" meta={eq(q, 'question')}><Latex>{q.question}</Latex></EquationZone>
                    : <Latex>{q.question}</Latex>}</span>
                  {asked.has(q.id) && (
                    <span data-testid="tutor-used" className="shrink-0 mt-1 text-primary" title={tr('You asked the AI tutor about this one')}>
                      <Bot className="w-4 h-4" aria-label={tr('You asked the AI tutor about this one')} />
                    </span>
                  )}
                  {seen.has(q.id) && !isOpen && (
                    <span className="shrink-0 mt-1 text-muted-foreground" title={tr('Reviewed')}><CheckCheck className="w-4 h-4" aria-label={tr('Reviewed')} /></span>
                  )}
                  {(a?.hintsUsed ?? 0) > 0 && (
                    <span className="shrink-0 mt-1 inline-flex items-center gap-0.5 text-xs text-primary" title={tr('Used {n} hints', { n: a!.hintsUsed! })}>
                      <Lightbulb className="w-3.5 h-3.5" />{a!.hintsUsed}
                    </span>
                  )}
                  <ChevronDown className={`w-4 h-4 shrink-0 mt-1 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>
                {isOpen && (
                  <div className="px-3 pb-3 space-y-3 text-sm">
                    <StemFigures q={q} className="max-h-56" />
                    {(q.shuffledOptions?.length ? q.shuffledOptions : q.options || []).map((o) => {
                      const right = isRightOption(q, o.label);
                      const mine = (q.type || 'MCQ') === 'MSQ' ? a?.selectedOptionLabels?.includes(o.label) : a?.selectedOptionLabel === o.label;
                      return (
                        <div key={o.label} className={`flex items-start gap-2 rounded-lg border p-2 ${right ? 'border-primary/60 bg-primary/10' : mine ? 'border-destructive/60 bg-destructive/10' : 'border-border'}`}>
                          <span className="shrink-0 w-4 mt-0.5">{right ? <Check className="w-4 h-4 text-primary" /> : mine ? <XIcon className="w-4 h-4 text-destructive" /> : null}</span>
                          <EquationZone as="span" className="min-w-0 flex-1" meta={eq(q, 'option')}><OptionBody o={o} /></EquationZone>
                          {mine && <span className="shrink-0 text-[10px] uppercase text-muted-foreground">{tr('yours')}</span>}
                        </div>
                      );
                    })}
                    {(() => {
                      const opts = q.shuffledOptions?.length ? q.shuffledOptions : q.options || [];
                      const picked = opts.filter((o) => ((q.type || 'MCQ') === 'MSQ' ? a?.selectedOptionLabels?.includes(o.label) : a?.selectedOptionLabel === o.label)
                        && !isRightOption(q, o.label) && o.feedback);
                      return picked.length > 0 && (
                        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 space-y-1" data-testid="misconception-feedback">
                          <p className="text-xs font-semibold text-destructive">{tr('Why your answer is off')}</p>
                          {picked.map((o) => <div key={o.label} className="text-sm"><Latex>{o.feedback || ''}</Latex></div>)}
                        </div>
                      );
                    })()}
                    {isWritten(q) && <WrittenAnswer q={q} a={a} lang={lang} mark={marks[q.id]} onMark={(m) => setMark(q.id, m)} onQuota={onQuota} />}
                    {(q.type || 'MCQ') === 'NAT' && (
                      <p className="text-xs"><span className="text-muted-foreground">Answer:</span> {correctText(q)} · <span className="text-muted-foreground">yours:</span> {a?.enteredAnswer || '—'}</p>
                    )}
                    {(() => {
                      const t = original.has(q.id) ? undefined : texts[q.id];
                      const on = (f: string) => !!t?.translated.includes(f);
                      const hints = on('hints') ? t!.fields.hints ?? q.hints ?? [] : q.hints ?? [];
                      const explanation = on('explanation') ? t!.fields.explanation ?? q.explanation : q.explanation;
                      const marker = (field: string) => !on(field) ? null : t!.ai_translated
                        ? <AiTranslatedBadge lang={t!.lang} onShowOriginal={() => setOriginal((s) => new Set(s).add(q.id))}
                            onReport={guest ? undefined : () => setReporting({ id: q.id, field })} />
                        : guest ? null : <ReportTranslationButton entityId={q.id} lang={lang} field={field} />;
                      return (
                        <>
                          {hints.length > 0 && (
                            <details className="rounded-lg border border-border p-3">
                              <summary className="cursor-pointer text-xs font-semibold text-muted-foreground">
                                Hints ({hints.length}) <span className="ml-1 align-middle">{marker('hints')}</span>
                                {(a?.hintsUsed ?? 0) > 0 && <span className="ml-2 font-normal text-primary">{tr('{n} used in the exam', { n: a!.hintsUsed! })}</span>}
                              </summary>
                              <ol className="list-decimal ml-5 mt-2 space-y-1">{hints.map((h, k) => <li key={k}><Latex>{h}</Latex></li>)}</ol>
                            </details>
                          )}
                          {explanation && (
                            <div className="rounded-lg bg-secondary/50 p-3" data-testid="explanation">
                              <p className="flex items-center justify-between gap-2 text-xs font-semibold text-muted-foreground mb-1">
                                <span>{isWritten(q) ? tr('Official answer, with marks for each step') : tr('Explanation')}</span>{marker('explanation')}
                              </p>
                              <EquationZone meta={eq(q, 'explanation')}><Latex>{explanation}</Latex></EquationZone>
                            </div>
                          )}
                          {(on('hints') || on('explanation')) && !t!.ai_translated && (
                            <button type="button" className="text-xs text-primary hover:underline" data-testid="show-original"
                              onClick={() => setOriginal((s) => new Set(s).add(q.id))}>{tr('Show original (English)')}</button>
                          )}
                        </>
                      );
                    })()}
                    <p className="text-[11px] text-muted-foreground">{tr('Long-press (or right-click) an equation to save or copy it.')}</p>
                {status === 'wrong' && q.type !== 'NAT' && attemptId && (
                      <Button className="w-full h-11" variant="outline" data-testid="why-not-mine"
                        onClick={() => { setCoachFor(q.id); setChatFor(q); setAsked((s) => new Set(s).add(q.id)); }}>
                        <FlaskConical className="w-4 h-4" /> {tr('Why not my answer?')}
                      </Button>
                    )}
                {askOther && status !== 'correct' && <AskOtherAI q={q} a={a} lang={lang} />}
                {!guest && <Button className="w-full h-11" variant={status === 'correct' || status === 'written' ? 'secondary' : 'default'} onClick={() => { setCoachFor(null); setChatFor(q); setAsked((s) => new Set(s).add(q.id)); }}>
                      <MessageCircle className="w-4 h-4" /> {tr('Ask the AI tutor')}
                    </Button>}
                  </div>
                )}
              </article>
            );
          })}
        </section>
      </main>

      <Drawer open={!!chatFor} onOpenChange={(o) => !o && setChatFor(null)}>
        <DrawerContent className="h-[88dvh] max-w-3xl mx-auto flex flex-col overflow-hidden">
          <DrawerHeader className="text-left pb-2 shrink-0">
            <DrawerTitle>{tr('AI tutor')}</DrawerTitle>
            <DrawerDescription className="sr-only">{tr('Chat with the AI tutor about this question')}</DrawerDescription>
            {chatFor && (
              <details className="group text-sm text-muted-foreground">
                <summary className="cursor-pointer list-none">
                  <div className="max-h-[3.2rem] overflow-hidden group-open:max-h-none [mask-image:linear-gradient(to_bottom,black_60%,transparent)] group-open:[mask-image:none]">
                    <Latex>{chatFor.question}</Latex>
                  </div>
                  <span className="text-xs text-primary group-open:hidden">{tr('Show full question')}</span>
                </summary>
              </details>
            )}
          </DrawerHeader>
          {chatFor && <QuestionChat attemptId={attemptId} questionId={chatFor.id} topic={chatFor.topic}
            questionText={chatFor.question} quota={quota} onQuota={onQuota} coach={coachFor === chatFor.id}
            focus={focus?.source === 'tutor' || (focus && !focus.source && focus.question_id === chatFor.id) ? { messageId: focus.message_id, latex: focus.latex } : null} />}
        </DrawerContent>
      </Drawer>
      <ReportTranslationDialog open={!!reporting} onOpenChange={(o) => !o && setReporting(null)}
        entityId={reporting?.id ?? ''} lang={lang} field={reporting?.field} />
      <ResultCardDialog open={sharing} onOpenChange={setSharing} result={result} maxScore={maxScore}
        onPost={onPostCard ? (f, c) => { setSharing(false); onPostCard(f, c); } : undefined} />
    </div>
  );
}

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: ReactNode }) {
  return (
    <div className="rounded-lg bg-card/70 border border-border p-2">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">{icon}{label}</p>
      <p className="font-semibold tabular-nums">{value}</p>
    </div>
  );
}
