import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ExamsHome, type StartRequest } from './ExamsHome';
import { ExamRunner } from './ExamRunner';
import { NotesReader } from './ChapterNotes';
import { FormulaCards } from './FormulaCards';
import { ExamResults } from './ExamResults';
import { ExamAPI, type FavoriteEquation, type Quota } from './examApi';
import { generatePracticeExam, generatePresetExam } from './engine';
import type { ExamConfig, ExamResult } from './types';
import { tr } from '../../lib/tr';

type View =
  | { name: 'home' }
  | { name: 'notes'; group: string; title: string }
  | { name: 'formulas' }
  | { name: 'running'; config: ExamConfig; examId: string | null; key: number }
  | { name: 'results'; result: ExamResult; maxScore: number; attemptId: string | null; retake?: () => void; chat?: string; focus?: FavoriteEquation };

/** Exams tab: home → runner (full-screen) → results with the per-question AI tutor. */
export function ExamsTab({ onImmersive, onShareResult }: {
  onImmersive: (on: boolean) => void;
  onShareResult?: (card: File, caption: string) => void;
}) {
  const [view, setView] = useState<View>({ name: 'home' });
  const [busy, setBusy] = useState<string | null>(null);
  const [quota, setQuota] = useState<Quota | null>(null);

  useEffect(() => {
    const load = () => ExamAPI.quota().then(setQuota).catch(() => {});
    load();
    window.addEventListener('planchange', load);
    return () => window.removeEventListener('planchange', load);
  }, []);
  useEffect(() => { onImmersive(view.name !== 'home' && view.name !== 'notes' && view.name !== 'formulas'); return () => onImmersive(false); }, [view.name, onImmersive]);

  const run = (config: ExamConfig, examId: string | null) => setView({ name: 'running', config, examId, key: Date.now() });

  const start = async (r: StartRequest, key: string) => {
    if (r.kind === 'formulas') { setView({ name: 'formulas' }); window.scrollTo({ top: 0 }); return; }
    if (r.kind === 'notes') { setView({ name: 'notes', group: r.group, title: r.title }); window.scrollTo({ top: 0 }); return; }
    setBusy(key);
    try {
      const config = r.kind === 'preset' ? await generatePresetExam(r.id)
        : r.kind === 'practice' ? await generatePracticeExam(r.subject)
          : r.kind === 'group' ? await ExamAPI.groupPractice(r.group, r.title)
          : r.kind === 'server-preset' ? await ExamAPI.buildPreset(r.preset)
          : r.kind === 'pyq' ? await ExamAPI.pyqPaper(r.paperId)
          : r.kind === 'review' ? await ExamAPI.reviewSession()
            : await ExamAPI.communityExam(r.examId);
      run(config, r.kind === 'community' ? r.examId : null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr('Could not load the exam'));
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
    } catch {
      toast.error(tr('Couldn\'t save this attempt. Review works, but the AI tutor needs a saved attempt.'));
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
      setView({ name: 'results', result: a.result, maxScore: a.max_score, attemptId: a.attempt_id, retake, chat: questionId, focus });
      window.scrollTo({ top: 0 });
    } catch {
      toast.error(tr('Could not open that attempt'));
    } finally {
      setBusy(null);
    }
  };

  if (view.name === 'formulas') return <FormulaCards onBack={() => setView({ name: 'home' })} />;
  if (view.name === 'notes') {
    return <NotesReader group={view.group} title={view.title} onBack={() => setView({ name: 'home' })} />;
  }
  if (view.name === 'running') {
    return <ExamRunner key={view.key} config={view.config}
      onFinish={(res, max) => finish(res, max, view.config, view.examId)}
      onQuit={() => setView({ name: 'home' })} />;
  }
  if (view.name === 'results') {
    return <ExamResults result={view.result} maxScore={view.maxScore} attemptId={view.attemptId}
      quota={quota} onQuota={setQuota} onBack={() => setView({ name: 'home' })} onRetake={view.retake}
      onPostCard={onShareResult} openChatFor={view.chat} focus={view.focus} />;
  }
  return <ExamsHome busy={busy} quota={quota} onStart={start} onOpenAttempt={openAttempt} />;
}
