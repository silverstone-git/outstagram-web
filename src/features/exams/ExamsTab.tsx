import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Flame, Sparkles } from 'lucide-react';
import { DailyReview, ExamsHome, type HomeSection, type StartRequest } from './ExamsHome';
import { LearningPath, type PathStart } from './LearningPath';
import { LessonRunner } from './LessonRunner';
import { openPaywall } from '../billing/billing';
import { quotaOut, quotaShort } from './examApi';
import { ExamRunner } from './ExamRunner';
import { NotesReader } from './ChapterNotes';
import { FormulaCards } from './FormulaCards';
import { QuestionCards } from './QuestionCards';
import { WeeklyRecap } from './WeeklyRecap';
import { StreakPage } from './StreakPage';
import { FocusChip, FocusPage } from '../focus/FocusPage';
import { MeAPI, type StreakStatus } from '../me/meApi';
import { ExamResults } from './ExamResults';
import { ExamAPI, KeptForLater, sendUnsent, type FavoriteEquation, type Quota } from './examApi';
import { generatePracticeExam, generatePresetExam } from './engine';
import type { ExamConfig, ExamResult } from './types';
import { tr } from '../../lib/tr';
import { loadError } from '../../lib/offline';

type View =
  | { name: 'home' }
  | { name: 'notes'; group: string; title: string; topicId?: number }
  | { name: 'lesson'; config: ExamConfig; title: string; key: number }
  | { name: 'formulas' }
  | { name: 'flashcards' }
  | { name: 'recap' }
  | { name: 'streak' }
  | { name: 'focus' }
  | { name: 'running'; config: ExamConfig; examId: string | null; key: number }
  | { name: 'results'; result: ExamResult; maxScore: number; attemptId: string | null; retake?: () => void; chat?: string; focus?: FavoriteEquation; tutorQs?: string[] };

/** Exams tab: home → runner (full-screen) → results with the per-question AI tutor. */
export function ExamsTab({ onImmersive, onShareResult }: {
  onImmersive: (on: boolean) => void;
  onShareResult?: (card: File, caption: string) => void;
}) {
  const [view, setView] = useState<View>({ name: 'home' });
  const [tab, setTabState] = useState<Tab>(() => (TABS.includes(localStorage.getItem(TAB_KEY) as Tab) ? localStorage.getItem(TAB_KEY) as Tab : 'path'));
  const setTab = (t: Tab) => { setTabState(t); localStorage.setItem(TAB_KEY, t); window.scrollTo({ top: 0 }); };
  const [pathKey, setPathKey] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [quota, setQuota] = useState<Quota | null>(null);
  const [streak, setStreak] = useState<StreakStatus | null>(null);
  useEffect(() => { if (view.name === 'home') MeAPI.streak().then(setStreak).catch(() => {}); }, [view.name]);

  useEffect(() => {
    const load = () => ExamAPI.quota().then(setQuota).catch(() => {});
    load();
    window.addEventListener('planchange', load);
    return () => window.removeEventListener('planchange', load);
  }, []);
  // Results finished without internet: sent when it is back
  useEffect(() => {
    const send = () => { sendUnsent().then((n) => { if (n) toast.success(tr('Saved the results you got while offline.')); }).catch(() => {}); };
    send();
    window.addEventListener('online', send);
    return () => window.removeEventListener('online', send);
  }, []);
  useEffect(() => { onImmersive(!PAGES.includes(view.name)); return () => onImmersive(false); }, [view.name, onImmersive]);

  const startPath = async (s: PathStart, key: string) => {
    if (s.kind === 'notes') { setView({ name: 'notes', group: s.group, title: s.title, topicId: s.topicId }); window.scrollTo({ top: 0 }); return; }
    setBusy(key);
    try {
      const config = await ExamAPI.pathLesson(s.kind === 'lesson' ? [s.topicId] : s.topicIds);
      setView({ name: 'lesson', config, title: s.kind === 'lesson' ? s.title : tr('Checkpoint'), key: Date.now() });
      window.scrollTo({ top: 0 });
    } catch (e) {
      toast.error(loadError(e, tr('Could not load the lesson')));
    } finally {
      setBusy(null);
    }
  };
  const saveLesson = async (result: ExamResult, max: number): Promise<string | null> => {
    const saved = await ExamAPI.saveAttempt(null, result, max);
    return saved?.attempt_id ?? null;
  };

  const run = (config: ExamConfig, examId: string | null) => setView({ name: 'running', config, examId, key: Date.now() });

  const start = async (r: StartRequest, key: string) => {
    if (r.kind === 'formulas' || r.kind === 'flashcards' || r.kind === 'recap') { setView({ name: r.kind } as View); window.scrollTo({ top: 0 }); return; }
    if (r.kind === 'notes') { setView({ name: 'notes', group: r.group, title: r.title }); window.scrollTo({ top: 0 }); return; }
    setBusy(key);
    try {
      const config = r.kind === 'preset' ? await generatePresetExam(r.id)
        : r.kind === 'practice' ? await generatePracticeExam(r.subject)
          : r.kind === 'group' ? await ExamAPI.groupPractice(r.group, r.title)
          : r.kind === 'server-preset' ? await ExamAPI.buildPreset(r.preset)
          : r.kind === 'pyq' ? await ExamAPI.pyqPaper(r.paperId)
          : r.kind === 'review' ? await ExamAPI.reviewSession()
          : r.kind === 'popquiz' ? await popQuiz(r.subject)
            : await ExamAPI.communityExam(r.examId);
      run(config, r.kind === 'community' ? r.examId : null);
    } catch (e) {
      toast.error(loadError(e, tr('Could not load the exam')));
    } finally {
      setBusy(null);
    }
  };

  const finish = useCallback(async (result: ExamResult, maxScore: number, config: ExamConfig, examId: string | null) => {
    const retake = () => run(config, examId);
    setView({ name: 'results', result, maxScore, attemptId: null, retake });
    window.scrollTo({ top: 0 });
    try {
      const saved = await ExamAPI.saveAttempt(examId, result, maxScore);
      if (saved) setView((v) => (v.name === 'results' && v.result === result ? { ...v, attemptId: saved.attempt_id } : v));
    } catch (e) {
      if (e instanceof KeptForLater) toast.info(tr('You\'re offline. This result is kept in this browser and saved to your account when you\'re back online.'));
      else toast.error(tr('Couldn\'t save this attempt. Review works, but the AI tutor needs a saved attempt.'));
    }
  }, []);

  const openAttempt = async (id: string, questionId?: string, focus?: FavoriteEquation) => {
    setBusy(`attempt:${id}`);
    try {
      const a = await ExamAPI.attempt(id);
      const retake = () => {
        ExamAPI.retakeConfig(a).then((config) => run(config, a.exam_id))
          .catch((e) => toast.error(e instanceof Error ? e.message : tr('Could not load the exam')));
      };
      setView({ name: 'results', result: a.result, maxScore: a.max_score, attemptId: a.attempt_id, retake, chat: questionId, focus, tutorQs: a.tutor_questions });
      window.scrollTo({ top: 0 });
    } catch {
      toast.error(tr('Could not open that attempt'));
    } finally {
      setBusy(null);
    }
  };

  if (view.name === 'formulas') return <FormulaCards onBack={() => setView({ name: 'home' })} />;
  if (view.name === 'flashcards') return <QuestionCards onBack={() => setView({ name: 'home' })} />;
  if (view.name === 'recap') return <WeeklyRecap onBack={() => setView({ name: 'home' })} />;
  if (view.name === 'focus') return <FocusPage onBack={() => setView({ name: 'home' })} />;
  if (view.name === 'streak') {
    return <StreakPage busy={busy === 'popquiz'} onBack={() => setView({ name: 'home' })} onPopQuiz={(subject) => start({ kind: 'popquiz', subject }, 'popquiz')} />;
  }
  if (view.name === 'notes') {
    return <NotesReader group={view.group} title={view.title} initialTopic={view.topicId} onBack={() => setView({ name: 'home' })} />;
  }
  if (view.name === 'lesson') {
    return <LessonRunner key={view.key} config={view.config} title={view.title} onFinish={saveLesson}
      onQuit={() => { setPathKey((k) => k + 1); setView({ name: 'home' }); }} />;
  }
  if (view.name === 'running') {
    return <ExamRunner key={view.key} config={view.config}
      onFinish={(res, max) => finish(res, max, view.config, view.examId)}
      onQuit={() => setView({ name: 'home' })} />;
  }
  if (view.name === 'results') {
    return <ExamResults result={view.result} maxScore={view.maxScore} attemptId={view.attemptId}
      quota={quota} onQuota={setQuota} onBack={() => setView({ name: 'home' })} onRetake={view.retake}
      onPostCard={onShareResult} openChatFor={view.chat} focus={view.focus} tutorQuestions={view.tutorQs} />;
  }
  return (
    <div className="max-w-3xl mx-auto">
      <div className="px-4 pt-6 space-y-4">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-primary">{tr('Learn')}</h1>
            <p className="text-sm text-muted-foreground">{TAB_BLURB[tab]()}</p>
          </div>
          <div className="shrink-0 flex items-center gap-1.5">
          <FocusChip onOpen={() => { setView({ name: 'focus' }); window.scrollTo({ top: 0 }); }} />
          {streak && (
            <button type="button" onClick={() => { setView({ name: 'streak' }); window.scrollTo({ top: 0 }); }} data-testid="streak-chip"
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums hover:opacity-80 ${streak.at_risk ? 'border border-orange-500 text-orange-700 dark:text-orange-300' : 'bg-secondary'}`}
              title={tr('Daily streak')} aria-label={tr('{n}-day streak', { n: streak.current })}>
              <Flame className={`w-3.5 h-3.5 ${streak.current > 0 ? 'text-orange-500' : 'text-muted-foreground'}`} fill={streak.today_done ? 'currentColor' : 'none'} />{streak.current}
            </button>
          )}
          {quota && (
            <button type="button" onClick={() => openPaywall({ code: quotaOut(quota) ? 'ai_quota' : 'manual' })}
              className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs state"
              title={tr('AI prompts left this hour')} aria-label={quota.unlimited ? 'Unlimited AI prompts' : tr('{p0} of {p1} AI prompts left this hour. Upgrade', { p0: quota.remaining, p1: quota.limit })}>
              <Sparkles className="w-3.5 h-3.5 text-primary" />{quotaShort(quota)}
            </button>
          )}
          </div>
        </header>
        <div role="tablist" aria-label={tr('Learn sections')} className="grid grid-cols-3 gap-1 rounded-2xl bg-secondary p-1 sticky top-2 z-10">
          {TABS.map((t) => (
            <button key={t} role="tab" type="button" aria-selected={tab === t} onClick={() => setTab(t)} data-testid={`tab-${t}`}
              className={`rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${tab === t ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
              {TAB_LABEL[t]()}
            </button>
          ))}
        </div>
      </div>
      {tab === 'path' ? (
        <div className="px-4 pt-4 pb-8 space-y-4">
          <LearningPath busy={busy} onStart={startPath} refreshKey={pathKey} />
          <DailyReview busy={busy} onStart={start} refreshKey={pathKey} />
        </div>
      ) : (
        <ExamsHome busy={busy} quota={quota} onStart={start} onOpenAttempt={openAttempt} section={tab as HomeSection} />
      )}
    </div>
  );
}

/** Views that keep the app's nav (not full-screen runners). */
const PAGES: View['name'][] = ['home', 'notes', 'formulas', 'flashcards', 'recap', 'streak', 'focus'];

/** 5 questions from the pop-quiz subject, 5 minutes (app: exam_api.dart popQuiz). */
async function popQuiz(subject: string): Promise<ExamConfig> {
  const p = await generatePracticeExam(subject, 5);
  return { ...p, name: tr('Pop quiz · {subject}', { subject }), settings: { timerMinutes: 5, timerHours: 0, shuffleQuestions: true, shuffleOptions: true } };
}

type Tab = 'path' | 'practice' | 'review';
const TABS: Tab[] = ['path', 'practice', 'review'];
const TAB_KEY = 'learn_tab';
const TAB_LABEL: Record<Tab, () => string> = { path: () => tr('Path'), practice: () => tr('Practice'), review: () => tr('Review') };
const TAB_BLURB: Record<Tab, () => string> = {
  path: () => tr('Short lessons, chapter by chapter. Earn your stars.'),
  practice: () => tr('Mock tests, past papers and subject practice.'),
  review: () => tr('Fix your mistakes, revisit attempts, ask the tutor.'),
};
