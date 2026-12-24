import { useEffect, useState, type ReactNode } from 'react';
import { BookOpen, BookOpenCheck, CalendarCheck, ChevronRight, CircleCheck, Crosshair, Clock, Download, FileText, Headphones, History, Layers, Loader2, MessagesSquare, Sigma, Star, Users, WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import { SavedEquations, TutorHistory } from './TutorLibrary';
import { StudyPlans } from './StudyPlans';
import type { FavoriteEquation } from './examApi';
import { PRESETS, SUBJECTS } from './engine';
import { ExamAPI, type ServerPreset, type AttemptSummary, type MisconceptionReport, type PyqPaper, type Quota, type ReviewStatus } from './examApi';
import type { ServerExam } from './types';
import { t_, tr, uiLang } from '../../lib/tr';
import { langFor, usePrefs } from '../../lib/i18n';
import { canSaveOffline, removePaper, savedPapers, savePaper, useOnline } from '../../lib/offline';
import { paperFitsTrack, subjectName, trackById, trackOfGroup, trackTitle, type ExamTrack } from './tracks';
import { TrackPickerDialog } from '../../components/Onboarding';
import { TutorAnswers } from './TutorAnswers';

export type StartRequest =
  | { kind: 'preset'; id: (typeof PRESETS)[number]['id'] }
  | { kind: 'practice'; subject: string }
  | { kind: 'group'; group: string; title: string }
  | { kind: 'server-preset'; preset: ServerPreset }
  | { kind: 'community'; examId: string }
  | { kind: 'pyq'; paperId: string }
  | { kind: 'review' }
  | { kind: 'notes'; group: string; title: string }
  | { kind: 'formulas' }
  | { kind: 'flashcards' }
  | { kind: 'recap' }
  | { kind: 'popquiz'; subject: string };

type Mode = 'ai' | 'pyq';
const MODE_KEY = 'exams_mode';

export type HomeSection = 'practice' | 'review';

export function ExamsHome({ busy, onStart, onOpenAttempt, section = 'practice', guest = false }: {
  guest?: boolean; // studying without an account (under 18): no plans, no attempts, nothing other people made
  busy: string | null;
  quota: Quota | null;
  section?: HomeSection;
  onStart: (r: StartRequest, key: string) => void;
  onOpenAttempt: (id: string, questionId?: string, focus?: FavoriteEquation) => void;
}) {
  const [attempts, setAttempts] = useState<AttemptSummary[] | null>(null);
  const [community, setCommunity] = useState<ServerExam[] | null>(null);
  const [mode, setModeState] = useState<Mode>(() => (localStorage.getItem(MODE_KEY) === 'pyq' ? 'pyq' : 'ai'));
  const setMode = (m: Mode) => { setModeState(m); localStorage.setItem(MODE_KEY, m); };
  useEffect(() => {
    if (guest) return;
    ExamAPI.attempts().then(setAttempts).catch(() => setAttempts([]));
    ExamAPI.communityExams().then(setCommunity).catch(() => setCommunity([]));
  }, [guest]);
  const morePages = useMorePages();
  const track = trackById(usePrefs().exam_track);
  const [picking, setPicking] = useState(false);
  const online = useOnline();

  return (
    <div className="max-w-3xl mx-auto px-4 pt-6 pb-8 space-y-6">
      {!online && (
        <p role="status" data-testid="offline-note" className="flex items-center gap-2 rounded-xl border border-border bg-card p-3 text-sm">
          <WifiOff className="h-4 w-4 shrink-0 text-primary" />{tr('You\'re offline. Papers you saved and anything you opened here before still work.')}
        </p>
      )}

      {section === 'practice' && <>
      <button type="button" onClick={() => setPicking(true)} data-testid="track-chip"
        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-sm hover:border-primary">
        <Crosshair className="w-3.5 h-3.5 text-primary" />{tr('Preparing for {p0}', { p0: trackTitle(track) })}
        <span className="text-primary font-medium">· {tr('Change')}</span>
      </button>
      <TrackPickerDialog open={picking} onOpenChange={setPicking} />

      <div role="tablist" aria-label={tr('Question source')} className="grid grid-cols-2 gap-1 rounded-xl bg-secondary p-1">
        {([['ai', tr('AI practice'), 'Fresh questions every time'], ['pyq', tr('Past papers'), 'Real PYQs, as set']] as const).map(([m, label, sub]) => (
          <button key={m} role="tab" type="button" aria-selected={mode === m} onClick={() => setMode(m)}
            className={`rounded-lg px-3 py-2 text-left transition-colors ${mode === m ? 'bg-card shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
            <span className="block text-sm font-medium">{label}</span>
            <span className="block text-[11px] text-muted-foreground">{sub}</span>
          </button>
        ))}
      </div>

      {!guest && <StudyPlans busy={busy} onStart={onStart} />}

      {mode === 'pyq' && <PastPapers busy={busy} onStart={onStart} track={track} onPractice={() => setMode('ai')} />}

      {mode === 'ai' && track.school && <>
      <SchoolPractice track={track} busy={busy} onStart={onStart} />
      </>}

      {mode === 'ai' && !track.school && <>

      <Section icon={<BookOpenCheck className="w-4 h-4" />} title={tr('Quick practice')} hint={tr('10 questions · 30 min')}>
        <div className="flex flex-wrap gap-2">
          {SUBJECTS.map((s) => {
            const key = `practice:${s}`;
            return (
              <button key={s} type="button" disabled={!!busy} onClick={() => onStart({ kind: 'practice', subject: s }, key)}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-2 text-sm hover:border-primary disabled:opacity-60">
                {busy === key && <Loader2 className="w-3.5 h-3.5 animate-spin" />}{s}
              </button>
            );
          })}
        </div>
      </Section>

      <Section icon={<Clock className="w-4 h-4" />} title={tr('Full mock tests')}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {PRESETS.map((p) => {
            const key = `preset:${p.id}`;
            return (
              <button key={p.id} type="button" disabled={!!busy} onClick={() => onStart({ kind: 'preset', id: p.id }, key)}
                className="flex items-center gap-3 rounded-xl border border-border bg-card p-3 text-left hover:border-primary disabled:opacity-60">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{p.name}</p>
                  <p className="text-xs text-muted-foreground">{tr(p.blurb)} · {p.minutes / 60}h</p>
                </div>
                {busy === key ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
              </button>
            );
          })}
        </div>
      </Section>

      </>}

      {!guest && <Section icon={<Users className="w-4 h-4" />} title={tr('Community exams')}>
        {community === null ? <Skeleton /> : community.length === 0 ? (
          <p className="text-sm text-muted-foreground">{tr('No community exams yet.')}</p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {community.map((e) => {
              const key = `community:${e.exam_id}`;
              return (
                <li key={e.exam_id}>
                  <button type="button" disabled={!!busy} onClick={() => onStart({ kind: 'community', examId: e.exam_id }, key)} className="w-full flex items-center gap-3 p-3 text-left disabled:opacity-60">
                    <p className="min-w-0 flex-1 text-sm truncate">{e.exam_title}</p>
                    {busy === key ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" />}
                  </button>
                </li>
              );
            })}
            {morePages.canLoad('community', community.length, COMMUNITY_PAGE) && (
              <li><MoreButton loading={morePages.loading === 'community'} testId="community-more"
                onClick={() => morePages.load('community', COMMUNITY_PAGE, (p) => ExamAPI.communityExams(p), (e) => e.exam_id, community, setCommunity)} /></li>
            )}
          </ul>
        )}
      </Section>}
      </>}

      {section === 'review' && <>
      <TutorAnswers onOpen={(a, q) => onOpenAttempt(a, q)} />
      <DailyReview busy={busy} onStart={onStart} refreshKey={attempts?.length ?? 0} />
      <div className="grid gap-2 sm:grid-cols-2">
        <EntryCard testid="open-flashcards" icon={<Layers className="w-5 h-5 shrink-0 text-primary" />} title={tr('Mistake flashcards')}
          sub={tr('Your wrong answers, spaced out until they stick')} onClick={() => onStart({ kind: 'flashcards' }, 'flashcards')} />
        <EntryCard testid="open-recap" icon={<Headphones className="w-5 h-5 shrink-0 text-primary" />} title={tr('Weekly recap')}
          sub={tr("This week's mistakes, read aloud")} onClick={() => onStart({ kind: 'recap' }, 'recap')} />
      </div>

      <Section icon={<History className="w-4 h-4" />} title={tr('Your attempts')}>
        {attempts === null ? <Skeleton /> : attempts.length === 0 ? (
          <p className="text-sm text-muted-foreground">{tr('No attempts yet. Your finished exams show up here for review.')}</p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {attempts.map((a) => (
              <li key={a.attempt_id}>
                <button type="button" onClick={() => onOpenAttempt(a.attempt_id)} className="w-full flex items-center gap-3 p-3 text-left">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{a.exam_title}</p>
                    <p className="text-xs text-muted-foreground">{new Date(a.datetime_taken + (a.datetime_taken.endsWith('Z') ? '' : 'Z')).toLocaleDateString()} · {a.total_questions} Qs · {Math.round(a.accuracy)}% accuracy</p>
                  </div>
                  <span className="shrink-0 text-sm font-semibold tabular-nums">{Number(a.score.toFixed(2))}<span className="text-muted-foreground font-normal">/{Number(a.max_score.toFixed(2))}</span></span>
                  <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" />
                </button>
              </li>
            ))}
            {morePages.canLoad('attempts', attempts.length, ATTEMPTS_PAGE) && (
              <li><MoreButton loading={morePages.loading === 'attempts'} testId="attempts-more"
                onClick={() => morePages.load('attempts', ATTEMPTS_PAGE, (p) => ExamAPI.attempts(p), (a) => a.attempt_id, attempts, setAttempts)} /></li>
            )}
          </ul>
        )}
      </Section>

      <MistakePatterns refreshKey={attempts?.length ?? 0} />

      <div id="tutor-history">
        <Section icon={<MessagesSquare className="w-4 h-4" />} title={tr('Tutor history')}>
          <TutorHistory onOpen={(a, q) => onOpenAttempt(a, q)} />
        </Section>
      </div>

      <Section icon={<Star className="w-4 h-4" />} title={tr('Saved equations')}>
        <SavedEquations onOpen={(f) => f.attempt_id && onOpenAttempt(f.attempt_id, f.question_id ?? undefined, f)} />
      </Section>

      </>}
    </div>
  );
}

/** Server page sizes (GET /pariksha: 10, GET /exam-attempts: 20): a full page means there may be more. */
const COMMUNITY_PAGE = 10;
const ATTEMPTS_PAGE = 20;

/** "Show more" paging for the attempts and community lists (each list keeps all pages loaded so far). */
function useMorePages() {
  const [pages, setPages] = useState<Record<string, { page: number; done: boolean }>>({});
  const [loading, setLoading] = useState<string | null>(null);
  const canLoad = (key: string, shown: number, size: number) => {
    const p = pages[key];
    return p ? !p.done : shown >= size;
  };
  async function load<T>(key: string, size: number, fetch: (page: number) => Promise<T[]>, id: (x: T) => string,
    current: T[], set: (xs: T[]) => void) {
    if (loading) return;
    setLoading(key);
    try {
      const next = (pages[key]?.page ?? 1) + 1;
      const got = await fetch(next);
      const seen = new Set(current.map(id)); // new attempts shift page boundaries
      set([...current, ...got.filter((x) => !seen.has(id(x)))]);
      setPages((ps) => ({ ...ps, [key]: { page: next, done: got.length < size } }));
    } catch {
      toast.error(tr('Could not load more'));
    } finally {
      setLoading(null);
    }
  }
  return { canLoad, load, loading };
}

function MoreButton({ loading, onClick, testId }: { loading: boolean; onClick: () => void; testId: string }) {
  return (
    <button type="button" onClick={onClick} disabled={loading} data-testid={testId}
      className="w-full flex items-center justify-center gap-2 p-3 text-sm font-medium text-primary state disabled:opacity-60">
      {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null} Show more
    </button>
  );
}

const KEY_LABEL: Record<PyqPaper['key_source'], string> = {
  official: t_('official key'), unofficial: t_('unofficial key'), mixed: t_('partly official key'), none: t_('no key'),
};

/** School tracks: whole-subject practice plus the admin-made full and mini mocks for this exam. */
function SchoolPractice({ track, busy, onStart }: { track: ExamTrack; busy: string | null; onStart: (r: StartRequest, key: string) => void }) {
  const [presets, setPresets] = useState<ServerPreset[] | null>(null);
  useEffect(() => { ExamAPI.serverPresets().then(setPresets).catch(() => setPresets([])); }, []);
  const mine = (presets ?? []).filter((p) => trackOfGroup(p.group)?.id === track.id);
  return <>
    <Section icon={<BookOpenCheck className="w-4 h-4" />} title={tr('Practise a subject')} hint={tr('10 questions · 15 min')}>
      <div className="flex flex-wrap gap-2">
        {track.subjects.map((g) => {
          const key = `group:${g}`; const name = subjectName(track, g);
          return (
            <button key={g} type="button" disabled={!!busy} onClick={() => onStart({ kind: 'group', group: g, title: name }, key)}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-2 text-sm hover:border-primary disabled:opacity-60">
              {busy === key && <Loader2 className="w-3.5 h-3.5 animate-spin" />}{name}
            </button>
          );
        })}
      </div>
    </Section>
    <Section icon={<BookOpen className="w-4 h-4" />} title={tr('Chapter notes')} hint={tr('NCERT revision')}>
      <div className="flex flex-wrap gap-2">
        {track.subjects.map((g) => {
          const name = subjectName(track, g);
          return (
            <button key={g} type="button" data-testid={`notes-${g}`} onClick={() => onStart({ kind: 'notes', group: g, title: name }, `notes:${g}`)}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-2 text-sm hover:border-primary">
              {name}
            </button>
          );
        })}
      </div>
    </Section>
    <Section icon={<Clock className="w-4 h-4" />} title={tr('Full mock tests')}>
      {presets === null ? <Skeleton /> : mine.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr('Mock tests for {p0} are on their way. Practise subjects meanwhile!', { p0: trackTitle(track) })}</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {mine.map((p) => {
            const key = `server-preset:${p.preset_id}`;
            return (
              <button key={p.preset_id} type="button" disabled={!!busy} onClick={() => onStart({ kind: 'server-preset', preset: p }, key)}
                className="flex items-center gap-3 rounded-xl border border-border bg-card p-3 text-left hover:border-primary disabled:opacity-60">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{p.name}</p>
                  <p className="text-xs text-muted-foreground">{p.description ? `${p.description} · ` : ''}{tr('{p0} min', { p0: p.duration_minutes ?? 60 })}</p>
                </div>
                {busy === key ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
              </button>
            );
          })}
        </div>
      )}
    </Section>
  </>;
}

function PastPapers({ busy, onStart, track, onPractice }: { busy: string | null; onStart: (r: StartRequest, key: string) => void; track: ExamTrack; onPractice: () => void }) {
  const [all, setPapers] = useState<PyqPaper[] | null>(null);
  const [exam, setExam] = useState<string>('');
  useEffect(() => { ExamAPI.pyqPapers().then(setPapers).catch(() => setPapers([])); }, []);
  const [saved, setSaved] = useState<Set<string> | null>(null); // null: this browser can't save
  const reloadSaved = () => { if (canSaveOffline()) savedPapers().then(setSaved).catch(() => {}); };
  useEffect(reloadSaved, []);
  if (all === null) return <Skeleton />;
  const papers = all.filter((p) => paperFitsTrack(track, p.exam));
  if (papers.length === 0 && track.school) {
    return (
      <div className="rounded-xl border border-border bg-card p-4 space-y-3" data-testid="pyq-coming-soon">
        <p className="text-sm">{tr('Past papers for {p0} are on their way.', { p0: trackTitle(track) })}</p>
        <p className="text-sm text-muted-foreground">{tr('Until they arrive, practise your subjects and take the mock tests.')}</p>
        <button type="button" onClick={onPractice} className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">{tr('Practise subjects')}</button>
      </div>
    );
  }
  if (papers.length === 0) return <p className="text-sm text-muted-foreground">{tr('Past papers are being added. Check back soon.')}</p>;
  const exams = [...new Map(papers.map((p) => [p.exam, p.exam_name])).entries()];
  const shown = papers.filter((p) => !exam || p.exam === exam);
  return (
    <Section icon={<FileText className="w-4 h-4" />} title={tr('Past papers')} hint={tr('full paper · original marking')}>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {[['', 'All'] as [string, string], ...exams].map(([id, name]) => (
          <button key={id || 'all'} type="button" onClick={() => setExam(id)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs border ${exam === id ? 'bg-primary text-primary-foreground border-primary' : 'border-border bg-card'}`}>{name}</button>
        ))}
      </div>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="pyq-papers">
        {shown.map((p) => {
          const key = `pyq:${p.id}`;
          return (
            <li key={p.id} className="flex items-center">
              <button type="button" disabled={!!busy} onClick={() => onStart({ kind: 'pyq', paperId: p.id }, key)}
                className="min-w-0 flex-1 flex items-center gap-3 p-3 text-left disabled:opacity-60">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{p.title}</p>
                  <p className="text-xs text-muted-foreground">{tr('{p0} questions · {p1}h · {p2}', { p0: p.n_questions, p1: p.duration_minutes / 60, p2: tr(KEY_LABEL[p.key_source]) })}</p>
                </div>
                {busy === key ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" />}
              </button>
              {saved && <SaveOffline paper={p} saved={saved.has(p.id)} onChange={reloadSaved} />}
            </li>
          );
        })}
      </ul>
      <p className="text-[11px] text-muted-foreground">Questions as set in the exam. Unofficial keys come from coaching compilations and may contain errors; official keys replace them as they are added.</p>
    </Section>
  );
}

/** Keep a whole paper (with its pictures) in this browser, or let it go again. */
function SaveOffline({ paper, saved, onChange }: { paper: PyqPaper; saved: boolean; onChange: () => void }) {
  const prefs = usePrefs();
  const [busy, setBusy] = useState(false);
  const label = saved ? tr('Remove the offline copy of {p0}', { p0: paper.title }) : tr('Save {p0} for offline', { p0: paper.title });
  const toggle = async () => {
    setBusy(true);
    try {
      if (saved) await removePaper(paper.id);
      else { await savePaper(paper.id, langFor(prefs, 'exam'), langFor(prefs, 'explain')); toast.success(tr('Saved. {p0} now opens without internet.', { p0: paper.title })); }
      onChange();
    } catch {
      toast.error(!navigator.onLine ? tr('You need internet to save a paper.') : tr('Could not save'));
    } finally { setBusy(false); }
  };
  return (
    <button type="button" onClick={toggle} disabled={busy} aria-label={label} title={label} data-testid={`save-${paper.id}`} data-saved={saved}
      className="mr-1 grid h-11 w-11 shrink-0 place-items-center rounded-full state">
      {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : saved ? <CircleCheck className="h-5 w-5 text-primary" /> : <Download className="h-5 w-5 text-muted-foreground" />}
    </button>
  );
}

/** Phase 5: spaced review. Due concepts come back as fresh variants; with no history it serves new verified questions. */
export function DailyReview({ busy, onStart, refreshKey }: { busy: string | null; onStart: (r: StartRequest, key: string) => void; refreshKey: number }) {
  const [st, setSt] = useState<ReviewStatus | null>(null);
  useEffect(() => { ExamAPI.reviewStatus().then(setSt).catch(() => setSt(null)); }, [refreshKey]);
  const key = 'review';
  const mistakes = st?.mistakes_due ?? 0;
  const formulas = st?.formulas_due ?? 0;
  const due = mistakes > 0 ? mistakes : st?.due ?? 0;
  const sub = !st || (st.tracked === 0 && mistakes === 0) ? tr('Verified questions, spaced by what you get wrong')
    : mistakes === 1 ? tr('1 mistake to fix · 20 questions')
      : mistakes > 1 ? tr('{n} mistakes to fix · 20 questions', { n: mistakes })
      : due === 1 ? tr('1 concept due now · 20 questions')
      : due > 1 ? tr('{n} concepts due now · 20 questions', { n: due })
      : st.next_due_at ? tr('All caught up · next due {date}', { date: new Date(st.next_due_at + (st.next_due_at.endsWith('Z') ? '' : 'Z')).toLocaleDateString(uiLang()) })
        : tr('All caught up · practise new verified questions');
  return (
    <>
    <button type="button" disabled={!!busy} onClick={() => onStart({ kind: 'review' }, key)} data-testid="daily-review"
      className={`w-full flex items-center gap-3 rounded-xl border p-3 text-left disabled:opacity-60 ${due > 0 ? 'border-primary bg-primary/5' : 'border-border bg-card hover:border-primary'}`}>
      <CalendarCheck className="w-5 h-5 shrink-0 text-primary" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{tr('Daily review')}</p>
        <p className="text-xs text-muted-foreground">{sub}</p>
      </div>
      {due > 0 && <span className="shrink-0 rounded-full bg-primary text-primary-foreground px-2 py-0.5 text-xs font-semibold tabular-nums">{due}</span>}
      {busy === key ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" />}
    </button>
    {formulas > 0 && (
      <button type="button" onClick={() => onStart({ kind: 'formulas' }, 'formulas')} data-testid="formula-cards"
        className="mt-2 w-full flex items-center gap-3 rounded-xl border border-border bg-card p-3 text-left hover:border-primary">
        <Sigma className="w-5 h-5 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="font-medium">{tr('Formulas to revise')}</p>
          <p className="text-xs text-muted-foreground">{formulas === 1 ? tr('1 formula due · from your mistakes and saved equations')
            : tr('{n} formulas due · from your mistakes and saved equations', { n: formulas })}</p>
        </div>
        <span className="shrink-0 rounded-full bg-primary/15 text-primary px-2 py-0.5 text-xs font-semibold tabular-nums">{formulas}</span>
        <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" />
      </button>
    )}
    </>
  );
}

/** Phase 4: the student's recurring named mistakes (from verified questions) and weakest topics. Hidden until there is
 *  something to say, so new users and old attempts never see an empty card. */
function MistakePatterns({ refreshKey }: { refreshKey: number }) {
  const [rep, setRep] = useState<MisconceptionReport | null>(null);
  useEffect(() => { ExamAPI.myMisconceptions().then(setRep).catch(() => setRep(null)); }, [refreshKey]);
  if (!rep || (rep.misconceptions.length === 0 && rep.weakest_topics.length === 0)) return null;
  return (
    <Section icon={<Crosshair className="w-4 h-4" />} title={tr('Your patterns')} hint={tr('last {p0} days · {p1} answered', { p0: rep.days, p1: rep.answered })}>
      <div className="rounded-xl border border-border bg-card p-3 space-y-3" data-testid="mistake-patterns">
        {rep.misconceptions.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">{tr('Mistakes you repeat')}</p>
            <ul className="space-y-1">
              {rep.misconceptions.slice(0, 5).map((m) => (
                <li key={m.id} className="flex items-start gap-2 text-sm">
                  <span className="shrink-0 mt-0.5 rounded-full bg-destructive/10 text-destructive px-1.5 text-[11px] font-semibold tabular-nums">{m.count}×</span>
                  <span className="min-w-0">{m.label.charAt(0).toUpperCase() + m.label.slice(1)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {rep.weakest_topics.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">{tr('Weakest topics')}</p>
            <ul className="space-y-1.5">
              {rep.weakest_topics.slice(0, 4).map((t) => (
                <li key={t.topic} className="text-sm">
                  <div className="flex justify-between gap-2"><span className="truncate">{t.topic}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">{t.correct}/{t.attempted} · {Math.round(t.accuracy)}%</span></div>
                  <div className="mt-1 h-1.5 rounded-full bg-secondary overflow-hidden">
                    <div className="h-full bg-primary" style={{ width: `${Math.max(3, t.accuracy)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Section>
  );
}

function EntryCard({ icon, title, sub, onClick, testid }: { icon: ReactNode; title: string; sub: string; onClick: () => void; testid: string }) {
  return (
    <button type="button" onClick={onClick} data-testid={testid}
      className="w-full flex items-center gap-3 rounded-xl border border-border bg-card p-3 text-left hover:border-primary">
      {icon}
      <div className="min-w-0 flex-1"><p className="font-medium">{title}</p><p className="text-xs text-muted-foreground">{sub}</p></div>
      <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

function Section({ icon, title, hint, children }: { icon: ReactNode; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="flex items-center gap-2 text-sm font-semibold">{icon}{title}{hint && <span className="font-normal text-muted-foreground">· {hint}</span>}</h2>
      {children}
    </section>
  );
}

const Skeleton = () => <div className="h-16 rounded-xl bg-card animate-pulse" />;
