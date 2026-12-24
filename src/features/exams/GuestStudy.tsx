// Studying without an account (under 18): lib/age.ts. Only fetches content; answers are checked in the browser and the
// last results, flashcards, saved equations and streak stay in localStorage (deviceStudy.ts). handle-response.ts refuses any request that would send something, as a second lock.
import { useCallback, useState, type ReactNode } from 'react';
import { ChevronRight, Flame, History, Layers, ShieldCheck, Sigma } from 'lucide-react';
import { toast } from 'sonner';
import { BrandLogo } from '../../components/Brand';
import { TrackPickerDialog } from '../../components/Onboarding';
import { UnderAgeNote } from '../../components/BirthDate';
import { leaveStudyOnly } from '../../lib/age';
import { loadError } from '../../lib/offline';
import { usePrefs } from '../../lib/i18n';
import { ThemeToggle } from '../../lib/theme';
import { tr, uiLang } from '../../lib/tr';
import { FocusChip, FocusPage } from '../focus/FocusPage';
import { pageHref } from '../public/routes';
import { NotesReader } from './ChapterNotes';
import { clearResults, equationCards, savedResults, saveResult, streak, type SavedResult } from './deviceStudy';
import { ExamAPI } from './examApi';
import { ExamResults } from './ExamResults';
import { ExamRunner } from './ExamRunner';
import { ExamsHome, type StartRequest } from './ExamsHome';
import { FormulaCards } from './FormulaCards';
import { deviceDeck, QuestionCards } from './QuestionCards';
import { generatePracticeExam, generatePresetExam } from './engine';
import type { ExamConfig, ExamResult } from './types';

type View =
  | { name: 'home' } | { name: 'focus' | 'flashcards' | 'formulas' }
  | { name: 'notes'; group: string; title: string }
  | { name: 'running'; config: ExamConfig; key: number }
  | { name: 'results'; result: ExamResult; max: number; retake?: () => void };

export function GuestStudy() {
  const [view, setView] = useState<View>({ name: 'home' });
  const [busy, setBusy] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedResult[]>(savedResults);
  const [why, setWhy] = useState(false);
  const chosen = usePrefs().exam_track;
  const [picking, setPicking] = useState(!chosen);
  const home = useCallback(() => { setView({ name: 'home' }); window.scrollTo({ top: 0 }); }, []);
  const run = (config: ExamConfig) => setView({ name: 'running', config, key: Date.now() });

  const start = async (r: StartRequest, key: string) => {
    if (r.kind === 'notes') { setView({ name: 'notes', group: r.group, title: r.title }); window.scrollTo({ top: 0 }); return; }
    setBusy(key);
    try {
      if (r.kind === 'preset') run(await generatePresetExam(r.id));
      else if (r.kind === 'practice') run(await generatePracticeExam(r.subject));
      else if (r.kind === 'group') run(await ExamAPI.groupPractice(r.group, r.title));
      else if (r.kind === 'server-preset') run(await ExamAPI.buildPreset(r.preset));
      else if (r.kind === 'pyq') run(await ExamAPI.pyqPaper(r.paperId));
    } catch (e) {
      toast.error(loadError(e, tr('Could not load the exam')));
    } finally {
      setBusy(null);
    }
  };
  const finish = (result: ExamResult, max: number, config: ExamConfig) => {
    const slim = { ...result, originalConfig: undefined };
    setSaved(saveResult({ at: Date.now(), max, result: slim }));
    setView({ name: 'results', result, max, retake: () => run(config) });
    window.scrollTo({ top: 0 });
  };
  const signIn = () => { leaveStudyOnly(); window.location.href = `${pageHref('')}?login`; };

  if (view.name === 'running') {
    return <ExamRunner key={view.key} config={view.config} onFinish={(res, max) => finish(res, max, view.config)} onQuit={home} />;
  }
  if (view.name === 'results') {
    return <ExamResults result={view.result} maxScore={view.max} attemptId={null} quota={null} onQuota={() => {}} onBack={home} onRetake={view.retake} />;
  }
  if (view.name === 'notes') return <NotesReader group={view.group} title={view.title} onBack={home} />;
  if (view.name === 'focus') return <FocusPage onBack={home} />;
  if (view.name === 'flashcards') return <QuestionCards onBack={home} />;
  if (view.name === 'formulas') return <FormulaCards onBack={home} />;
  return (
    <div className="min-h-screen bg-background text-foreground" data-testid="guest-study">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-3">
          <BrandLogo size="sm" />
          <div className="ml-auto flex items-center gap-1.5"><FocusChip onOpen={() => { setView({ name: 'focus' }); window.scrollTo({ top: 0 }); }} /><ThemeToggle /></div>
        </div>
      </header>
      <div className="mx-auto max-w-3xl px-4 pt-6 space-y-3">
        <h1 className="text-2xl font-bold text-primary">{tr('Learn')}</h1>
        <div className="rounded-xl border border-border bg-card p-3 space-y-3">
          <div className="flex items-center gap-2 text-sm">
            <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
            <span className="min-w-0 flex-1">{tr('You\'re studying without an account. Your results stay in this browser.')}</span>
            <button type="button" aria-expanded={why} onClick={() => setWhy(!why)} className="shrink-0 font-medium text-primary">{why ? tr('Hide') : tr('Why?')}</button>
          </div>
          {why && <UnderAgeNote />}
        </div>
        <Revise onOpen={(name) => { setView({ name }); window.scrollTo({ top: 0 }); }} />
      </div>
      <ExamsHome guest busy={busy} quota={null} onStart={start} onOpenAttempt={() => {}} />
      <TrackPickerDialog open={picking} onOpenChange={setPicking} />
      <div className="mx-auto max-w-3xl px-4 pb-12 space-y-4">
        {saved.length > 0 && (
          <section className="space-y-2" data-testid="guest-results">
            <div className="flex items-center gap-2">
              <h2 className="flex flex-1 items-center gap-2 text-sm font-semibold"><History className="w-4 h-4" />{tr('Your last results')}</h2>
              <button type="button" className="text-xs text-muted-foreground hover:text-foreground"
                onClick={() => { clearResults(); setSaved([]); }}>{tr('Clear')}</button>
            </div>
            <ul className="divide-y divide-border rounded-xl border border-border bg-card">
              {saved.map((s) => (
                <li key={s.at}>
                  <button type="button" onClick={() => { setView({ name: 'results', result: s.result, max: s.max }); window.scrollTo({ top: 0 }); }} className="w-full flex items-center gap-3 p-3 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium truncate">{s.result.examName}</span>
                      <span className="block text-xs text-muted-foreground">{new Date(s.at).toLocaleDateString(uiLang() === 'hi-Latn' ? 'en-IN' : uiLang())}</span>
                    </span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums">{Number(s.result.score.toFixed(2))}<span className="font-normal text-muted-foreground">/{Number(s.max.toFixed(2))}</span></span>
                    <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="text-center text-xs text-muted-foreground">
          {tr('Is someone aged 18 or over using this browser?')}{' '}
          <button type="button" onClick={signIn} className="underline">{tr('Sign in')}</button>{' · '}
          <a className="underline" href={pageHref('privacy')}>{tr('Privacy Policy')}</a>
        </p>
      </div>
    </div>
  );
}

/** Streak, mistake flashcards and saved equations, worked out from what this browser has. */
function Revise({ onOpen }: { onOpen: (name: 'flashcards' | 'formulas') => void }) {
  const run = streak(), cards = deviceDeck(), eqs = equationCards();
  const row = (name: 'flashcards' | 'formulas', icon: ReactNode, title: string, hint: string, due: number) => (
    <button type="button" onClick={() => onOpen(name)} data-testid={`guest-${name}`} className="flex w-full items-center gap-3 p-3 text-left state">
      <span className="text-primary">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
      {due > 0 && <span className="shrink-0 rounded-full border border-primary px-2 py-0.5 text-xs font-semibold tabular-nums text-primary">{due}</span>}
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
    </button>
  );
  const hint = (total: number, due: number, none: string) => (total === 0 ? none : due > 0 ? tr('{n} to revise now', { n: due }) : tr('Nothing to revise right now'));
  return (
    <div className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="guest-revise">
      <div className="flex items-center gap-3 p-3" data-testid="guest-streak">
        <Flame className={`h-5 w-5 shrink-0 ${run.days ? 'text-primary' : 'text-muted-foreground'}`} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{tr('Study streak: {n}', { n: run.days })}</span>
          <span className="block text-xs text-muted-foreground">{run.today ? tr('Done for today. Well done!') : tr('Finish a test or revise a card today.')}</span>
        </span>
      </div>
      {row('flashcards', <Layers className="h-5 w-5" />, tr('Mistake flashcards'), hint(cards.total, cards.due.length, tr('Questions you get wrong turn into cards here.')), cards.due.length)}
      {row('formulas', <Sigma className="h-5 w-5" />, tr('Saved equations'), hint(eqs.total, eqs.due, tr('Press and hold an equation to save it.')), eqs.due)}
    </div>
  );
}
