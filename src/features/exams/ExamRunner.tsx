import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Flag, Grid3x3, Languages, Lightbulb, X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { Progress } from '../../components/ui/progress';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '../../components/ui/sheet';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '../../components/ui/alert-dialog';
import { Latex } from './Latex';
import { AiTranslatedBadge, LanguageMenu, ReportTranslationDialog } from '../../components/LanguageUI';
import { examHintsOn, langFor, languageOf, offerMakeDefault, optionText, useLanguages, usePrefs, useQuestionTexts } from '../../lib/i18n';
import { OptionBody, StemFigures } from './figures';
import type { ExamConfig, ExamResult } from './types';
import {
  type DraftAnswer, examMinutes, formatTime, isAttempted, maxScore, normalizeExamConfig, prepareQuestions,
  scoreExam, sectionOf,
} from './engine';
import { tr } from '../../lib/tr';
import { studyOnly } from '../../lib/age';

const LETTERS = 'ABCDEFGH';
const TEXT_FIELDS = ['question', 'options'];
const TEXT_FIELDS_HINTS = ['question', 'options', 'hints'];

export function ExamRunner({ config: raw, onFinish, onQuit }: {
  config: ExamConfig;
  onFinish: (result: ExamResult, maxScore: number) => void;
  onQuit: () => void;
}) {
  const config = useMemo(() => normalizeExamConfig(raw), [raw]);
  const [questions] = useState(() => prepareQuestions(config));
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, DraftAnswer>>({});
  const [now, setNow] = useState(() => Date.now());
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [confirm, setConfirm] = useState<'submit' | 'quit' | null>(null);
  const startedAt = useRef(Date.now());
  const qStart = useRef(Date.now());
  const timers = useRef<Record<string, number>>({});
  const submitted = useRef(false);
  const total = examMinutes(config) * 60;
  const remaining = Math.max(0, total - (now - startedAt.current) / 1000);
  const q = questions[idx];
  const section = q ? sectionOf(config, q.id) : undefined;
  const answeredCount = questions.filter((x) => isAttempted(answers[x.id])).length;
  // Languages: the whole exam (top bar) and "this question in English" (per question). Plan: outstagram_mobile/docs/i18n.md
  const languages = useLanguages();
  const prefs = usePrefs();
  const [pickedLang, setPickedLang] = useState<string | null>(null);
  const examLang = pickedLang ?? langFor(prefs, 'exam');
  const [qLangs, setQLangs] = useState<Record<string, string>>({});
  const [reporting, setReporting] = useState(false);
  const ids = useMemo(() => questions.map((x) => x.id), [questions]);
  const hintsOn = examHintsOn(prefs);
  const texts = useQuestionTexts(ids, examLang, hintsOn ? TEXT_FIELDS_HINTS : TEXT_FIELDS);

  const commitTime = useCallback(() => {
    const cur = questions[idx];
    if (cur) timers.current[cur.id] = (timers.current[cur.id] || 0) + (Date.now() - qStart.current) / 1000;
    qStart.current = Date.now();
  }, [questions, idx]);

  const goTo = (i: number) => {
    if (i < 0 || i >= questions.length) return;
    commitTime();
    setIdx(i);
    setPaletteOpen(false);
    window.scrollTo({ top: 0 });
  };

  const submit = useCallback(() => {
    if (submitted.current) return;
    submitted.current = true;
    commitTime();
    onFinish(scoreExam(config, questions, answers, timers.current, startedAt.current), maxScore(config, questions));
  }, [commitTime, config, questions, answers, onFinish]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => { if (remaining <= 0 && questions.length) submit(); }, [remaining, questions.length, submit]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  if (!questions.length) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-muted-foreground">{tr('No questions could be loaded for this exam. The question bank may be unreachable.')}</p>
        <Button onClick={onQuit}>{tr('Back to exams')}</Button>
      </div>
    );
  }

  const a = answers[q.id] || {};
  const setA = (patch: Partial<DraftAnswer>) => setAnswers((p) => ({ ...p, [q.id]: { ...p[q.id], ...patch } }));
  const type = q.type || 'MCQ';
  const pick = (label: number) => {
    if (type === 'MSQ') {
      const cur = a.labels || [];
      setA({ labels: cur.includes(label) ? cur.filter((l) => l !== label) : [...cur, label] });
    } else setA({ label: a.label === label ? null : label });
  };
  const lowTime = remaining < 300;
  const qLang = qLangs[q.id] ?? examLang;
  const t = qLang === 'en' ? undefined : texts[q.id];
  const stem = t?.translated.includes('question') && t.fields.question ? t.fields.question : q.question;
  const canSwitch = examLang !== 'en' && (texts[q.id]?.translated.length ?? 0) > 0;
  const setQLang = (code: string | null) => setQLangs((m) => {
    const n = { ...m };
    if (code == null) delete n[q.id]; else n[q.id] = code;
    return n;
  });

  return (
    <div className="min-h-screen bg-background pb-28">
      {/* top bar */}
      <header className="sticky top-0 z-20 bg-card/95 backdrop-blur border-b border-border">
        <div className="max-w-3xl mx-auto flex items-center gap-2 px-3 py-2">
          <Button variant="ghost" size="icon" aria-label={tr('Quit exam')} onClick={() => setConfirm('quit')}><X className="w-5 h-5" /></Button>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium truncate">{config.name}</p>
            <p className="text-xs text-muted-foreground">{tr('{answeredCount}/{p0} answered', { answeredCount, p0: questions.length })}</p>
          </div>
          <span aria-label={tr('Time remaining')} className={`font-mono text-sm tabular-nums px-2 py-1 rounded-md ${lowTime ? 'bg-destructive/20 text-destructive' : 'bg-secondary'}`}>
            {formatTime(remaining)}
          </span>
          <LanguageMenu value={examLang} label={tr('Exam language')} onChange={(code) => {
            setPickedLang(code); setQLangs({});
            offerMakeDefault(languages, 'exam', code, tr('Exams'));
          }} />
          <Button size="sm" onClick={() => setConfirm('submit')}>{tr('Finish')}</Button>
        </div>
        <Progress value={(answeredCount / questions.length) * 100} className="h-1 rounded-none" />
      </header>

      {/* question */}
      <main className="max-w-3xl mx-auto px-4 pt-4 space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-sm">Q{idx + 1}<span className="text-muted-foreground font-normal">/{questions.length}</span></span>
          {section && config.sections!.length > 1 && <Badge variant="secondary">{section.name}</Badge>}
          <Badge variant="outline">{type === 'MSQ' ? 'Multiple select' : type === 'NAT' ? tr('Numerical') : type === 'SUBJECTIVE' ? tr('Written answer') : tr('Single choice')}</Badge>
          {section && <span className="text-muted-foreground">+{Number(section.marking.positive.toFixed(2))}{section.marking.negative ? ` / −${Number(section.marking.negative.toFixed(2))}` : ''}</span>}
          {canSwitch && (
            <button type="button" data-testid="question-language" onClick={() => setQLang(qLang === 'en' ? null : 'en')}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-primary">
              <Languages className="w-4 h-4" /> {qLang === 'en' ? tr('Show in {lang}', { lang: languageOf(languages, examLang).native.split(' (')[0] }) : tr('Show in English')}
            </button>
          )}
          {t?.ai_translated && t.translated.length > 0 && (
            <AiTranslatedBadge lang={qLang} onShowOriginal={() => setQLang('en')} onReport={studyOnly() ? undefined : () => setReporting(true)} />
          )}
          <button
            type="button" onClick={() => setA({ isFlagged: !a.isFlagged })} aria-pressed={!!a.isFlagged}
            className={`ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 ${a.isFlagged ? 'bg-accent/20 text-accent' : 'text-muted-foreground'}`}
          >
            <Flag className="w-4 h-4" /> {a.isFlagged ? tr('Flagged') : tr('Flag')}
          </button>
        </div>

        <div className="rounded-xl bg-card border border-border p-4 text-base leading-relaxed">
          <Latex>{stem}</Latex>
          <StemFigures q={q} />
        </div>

        {type === 'SUBJECTIVE' ? (
          <label className="block space-y-2">
            <span className="text-sm text-muted-foreground">{tr('Your answer. You can also write it on paper; the official answer comes after you finish.')}</span>
            <textarea
              rows={7} maxLength={8000} value={a.text ?? ''} onChange={(e) => setA({ text: e.target.value })} data-testid="written-input"
              className="w-full rounded-lg bg-input-background border border-border px-4 py-3 text-base leading-relaxed focus:outline-none focus:ring-2 focus:ring-primary"
              placeholder={tr('Write your steps here')}
            />
          </label>
        ) : type === 'NAT' ? (
          <label className="block space-y-2">
            <span className="text-sm text-muted-foreground">{tr('Your numerical answer')}</span>
            <input
              inputMode="decimal" autoComplete="off" value={a.text ?? ''}
              onChange={(e) => setA({ text: e.target.value.replace(/[^0-9eE+\-.]/g, '') })}
              className="w-full h-12 rounded-lg bg-input-background border border-border px-4 text-lg font-mono focus:outline-none focus:ring-2 focus:ring-primary"
              placeholder="e.g. 0.25"
            />
          </label>
        ) : (
          <div role={type === 'MSQ' ? 'group' : 'radiogroup'} className="space-y-2">
            {q.shuffledOptions.map((o, i) => {
              const on = type === 'MSQ' ? (a.labels || []).includes(o.label) : a.label === o.label;
              return (
                <button
                  key={o.label} type="button" role={type === 'MSQ' ? 'checkbox' : 'radio'} aria-checked={on}
                  onClick={() => pick(o.label)}
                  className={`w-full flex items-start gap-3 rounded-xl border p-3 text-left transition-colors min-h-12 ${on ? 'border-primary bg-primary/10' : 'border-border bg-card state'}`}
                >
                  <span className={`shrink-0 grid place-items-center w-7 h-7 text-sm font-semibold ${type === 'MSQ' ? 'rounded-md' : 'rounded-full'} ${on ? 'bg-primary text-primary-foreground' : 'bg-secondary'}`}>
                    {LETTERS[i]}
                  </span>
                  <span className="min-w-0 flex-1 pt-0.5"><OptionBody o={o} text={optionText(t, o.label)} /></span>
                </button>
              );
            })}
            {type === 'MSQ' && <p className="text-xs text-muted-foreground">{tr('Select all that apply.')}</p>}
          </div>
        )}
        {isAttempted(a) && (
          <button type="button" className="text-xs text-muted-foreground underline" onClick={() => setA({ label: null, labels: [], text: '' })}>
            {tr('Clear response')}
          </button>
        )}
        {hintsOn && (q.hints?.length ?? 0) > 0 && (() => {
          const hints = t?.translated.includes('hints') && t.fields.hints?.length ? t.fields.hints : q.hints!;
          const n = Math.min(a.hintsUsed ?? 0, hints.length);
          return (
            <section className="rounded-xl border border-border bg-secondary/40 p-3 space-y-2" data-testid="exam-hints">
              {hints.slice(0, n).map((h, k) => (
                <p key={k} className="flex items-start gap-2 text-sm"><Lightbulb className="w-4 h-4 mt-0.5 shrink-0 text-primary" /><span className="min-w-0"><Latex>{h}</Latex></span></p>
              ))}
              <div className="flex items-center gap-2">
                {n < hints.length && (
                  <button type="button" data-testid="exam-hint-next" onClick={() => setA({ hintsUsed: n + 1 })}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm text-primary state">
                    {n === 0 ? <Lightbulb className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />} {n === 0 ? tr('Stuck? Show a hint') : tr('Next hint')}
                  </button>
                )}
                <span className="ml-auto text-xs text-muted-foreground">{tr('{n} of {total} hints', { n, total: hints.length })}</span>
              </div>
            </section>
          );
        })()}
      </main>

      {/* bottom nav */}
      <nav className="fixed bottom-0 inset-x-0 z-20 bg-card border-t border-border pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-3xl mx-auto grid grid-cols-3 gap-2 p-2">
          <Button variant="secondary" className="h-12" disabled={idx === 0} onClick={() => goTo(idx - 1)}>
            <ChevronLeft className="w-5 h-5" /> {tr('Prev')}
          </Button>
          <Button variant="outline" className="h-12" onClick={() => setPaletteOpen(true)}>
            <Grid3x3 className="w-5 h-5" /> {idx + 1}/{questions.length}
          </Button>
          {idx < questions.length - 1 ? (
            <Button className="h-12" onClick={() => goTo(idx + 1)}>{tr('Next')} <ChevronRight className="w-5 h-5" /></Button>
          ) : (
            <Button className="h-12" onClick={() => setConfirm('submit')}>{tr('Finish')}</Button>
          )}
        </div>
      </nav>

      <ReportTranslationDialog open={reporting} onOpenChange={setReporting} entityId={q.id} lang={qLang} field="question" />

      <Sheet open={paletteOpen} onOpenChange={setPaletteOpen}>
        <SheetContent side="bottom" className="max-h-[75vh] overflow-y-auto">
          <SheetHeader>
            <SheetTitle>{tr('Questions')}</SheetTitle>
            <SheetDescription>
              <span className="inline-flex flex-wrap gap-3 text-xs">
                <span><i className="inline-block w-3 h-3 rounded-sm bg-primary align-middle mr-1" />{tr('answered')}</span>
                <span><i className="inline-block w-3 h-3 rounded-sm bg-accent align-middle mr-1" />{tr('flagged')}</span>
                <span><i className="inline-block w-3 h-3 rounded-sm bg-secondary align-middle mr-1" />{tr('not answered')}</span>
              </span>
            </SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-6 space-y-4">
            {config.sections!.map((s) => {
              const items = questions.map((x, i) => ({ x, i })).filter(({ x }) => s.questions.some((sq) => sq.id === x.id));
              if (!items.length) return null;
              return (
                <div key={s.id}>
                  {config.sections!.length > 1 && <p className="text-xs text-muted-foreground mb-2">{s.name}{s.maxAttempts ? tr(' · best {p0} count', { p0: s.maxAttempts }) : ''}</p>}
                  <div className="grid grid-cols-6 sm:grid-cols-10 gap-2">
                    {items.map(({ x, i }) => {
                      const st = answers[x.id];
                      const cls = st?.isFlagged ? 'bg-accent text-accent-foreground' : isAttempted(st) ? 'bg-primary text-primary-foreground' : 'bg-secondary';
                      return (
                        <button key={x.id} type="button" onClick={() => goTo(i)} aria-label={tr('Question {p0}', { p0: i + 1 })}
                          className={`h-10 rounded-md text-sm font-medium ${cls} ${i === idx ? 'ring-2 ring-foreground' : ''}`}>
                          {i + 1}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </SheetContent>
      </Sheet>

      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm === 'quit' ? tr('Quit this exam?') : tr('Submit exam?')}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === 'quit'
                ? tr('Your answers will be discarded.')
                : tr('You answered {answeredCount} of {p0}.', { answeredCount, p0: questions.length }) + (questions.length - answeredCount ? ` ${questions.length - answeredCount} unanswered.` : '')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tr('Keep going')}</AlertDialogCancel>
            <AlertDialogAction onClick={confirm === 'quit' ? onQuit : submit}>{confirm === 'quit' ? tr('Quit') : tr('Submit')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
