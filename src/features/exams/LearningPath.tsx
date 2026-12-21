import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Check, ChevronDown, Crosshair, Flag, Loader2, Lock, Play, Settings2, Star, Target, Trophy } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Button } from '../../components/ui/button';
import { ExamAPI, type LearningPathData, type PathCheckpoint, type PathLesson, type PathNode, type PathUnit } from './examApi';
import { savePrefs, usePrefs } from '../../lib/i18n';
import { isKid, subjectName, trackById, trackTitle } from './tracks';
import { TrackPickerDialog } from '../../components/Onboarding';
import { t_, tr } from '../../lib/tr';

export const DAILY_GOAL = 10; // answers a day (2 lessons)

export type PathStart =
  | { kind: 'lesson'; topicId: number; title: string }
  | { kind: 'checkpoint'; topicIds: number[] }
  | { kind: 'notes'; group: string; title: string; topicId: number };

/** Duolingo-style learning path (user 2026-12-21): the track's subjects as units, their chapters as a winding path of
 *  nodes with 0-3 stars, a checkpoint every 4 chapters. Server: GET /me/path. Every unit is open (no locks: exam
 *  students jump around), each has its own "current" chapter. */
export function LearningPath({ busy, onStart, refreshKey }: {
  busy: string | null; onStart: (s: PathStart, key: string) => void; refreshKey: number;
}) {
  const prefs = usePrefs();
  const track = trackById(prefs.exam_track);
  const [data, setData] = useState<LearningPathData | null>(null);
  const [error, setError] = useState(false);
  const [picking, setPicking] = useState(false);
  const [subjectsOpen, setSubjectsOpen] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [sheet, setSheet] = useState<{ node: PathNode; unit: PathUnit } | null>(null);
  const subjectsKey = JSON.stringify((prefs as Record<string, unknown>).path_subjects ?? null);

  useEffect(() => {
    let live = true;
    setError(false);
    ExamAPI.learningPath(track.id).then((d) => live && setData(d)).catch(() => live && setError(true));
    return () => { live = false; };
  }, [track.id, refreshKey, subjectsKey]);

  const goal = Math.min(DAILY_GOAL, data?.today.answered ?? 0);
  const school = isKid(track);

  if (error) {
    return <div className="rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
      {tr('Could not load your path.')} <button type="button" className="text-primary underline" onClick={() => setError(false)}>{tr('Try again')}</button>
    </div>;
  }

  const units = data?.units ?? [];
  const isOpen = (u: PathUnit, i: number) => open[u.group] ?? (u.current && units.findIndex((x) => x.current) === i);
  const nextUnit = units.find((u) => data?.next && u.group === data.next.group);

  return (
    <div className="space-y-5" data-testid="learning-path">
      {/* Top: track, today's goal, stars */}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setPicking(true)} data-testid="track-chip"
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-sm hover:border-primary">
          <Crosshair className="w-3.5 h-3.5 text-primary" />{trackTitle(track)}
          <span className="text-primary font-medium">· {tr('Change')}</span>
        </button>
        {units.length > 0 && (track.subjects.length > 3 || !!(prefs as Record<string, unknown>).path_subjects) && (
          <button type="button" onClick={() => setSubjectsOpen(true)} data-testid="path-subjects"
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-sm hover:border-primary">
            <Settings2 className="w-3.5 h-3.5 text-primary" />{tr('My subjects')}
          </button>
        )}
      </div>
      <TrackPickerDialog open={picking} onOpenChange={setPicking} />
      {subjectsOpen && <SubjectsDialog trackId={track.id} onClose={() => setSubjectsOpen(false)} />}

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-border bg-card p-3 flex items-center gap-3">
          <GoalRing value={goal} max={DAILY_GOAL} />
          <div className="min-w-0">
            <p className="text-sm font-semibold">{goal >= DAILY_GOAL ? tr('Goal done! 🎉') : tr('Daily goal')}</p>
            <p className="text-xs text-muted-foreground">{tr('{p0} of {p1} questions today', { p0: goal, p1: DAILY_GOAL })}</p>
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-card p-3 flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-amber-400/15 text-amber-500"><Star className="h-5 w-5 fill-current" /></span>
          <div className="min-w-0">
            <p className="text-sm font-semibold tabular-nums">{data ? `${data.totals.stars ?? 0} / ${data.totals.max_stars ?? 0}` : '–'}</p>
            <p className="text-xs text-muted-foreground">{data ? tr('{p0} of {p1} chapters started', { p0: data.totals.done ?? 0, p1: data.totals.lessons ?? 0 }) : tr('Stars')}</p>
          </div>
        </div>
      </div>

      {/* Continue */}
      {data?.next && (
        <button type="button" disabled={!!busy} data-testid="path-continue"
          onClick={() => onStart({ kind: 'lesson', topicId: data.next!.topic_id, title: data.next!.title }, `lesson:${data.next!.topic_id}`)}
          className="w-full flex items-center gap-3 rounded-2xl border-2 border-primary/60 bg-primary/10 p-4 text-left transition hover:bg-primary/15 active:scale-[0.99] disabled:opacity-70">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
            {busy === `lesson:${data.next.topic_id}` ? <Loader2 className="h-5 w-5 animate-spin" /> : <Play className="h-5 w-5 fill-current" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-medium text-primary">{school ? tr('Up next, you\'ve got this!') : tr('Continue where you left off')}</span>
            <span className="block font-semibold truncate">{data.next.title}</span>
            {nextUnit && <span className="block text-xs text-muted-foreground">{nextUnit.title} · {tr('5 questions')}</span>}
          </span>
        </button>
      )}

      {data === null ? <PathSkeleton /> : units.length === 0 ? (
        <p className="rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
          {tr('Your path for {p0} is being built. Practise from the Practice tab meanwhile!', { p0: trackTitle(track) })}
        </p>
      ) : (
        <div className="space-y-4">
          {units.map((u, i) => (
            <section key={u.group} className="rounded-2xl border border-border bg-card overflow-hidden" data-testid={`unit-${i}`}>
              <button type="button" onClick={() => setOpen((o) => ({ ...o, [u.group]: !isOpen(u, i) }))}
                aria-expanded={isOpen(u, i)}
                className={`w-full flex items-center gap-3 p-4 text-left ${UNIT_TINTS[i % UNIT_TINTS.length]}`}>
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{tr('Unit {p0}', { p0: i + 1 })}</span>
                  <span className="block text-lg font-bold">{u.title}</span>
                  <span className="mt-2 flex items-center gap-2">
                    <span className="h-2 flex-1 rounded-full bg-secondary overflow-hidden">
                      <span className="block h-full rounded-full bg-primary transition-all" style={{ width: `${u.max_stars ? Math.max(2, (100 * u.stars) / u.max_stars) : 0}%` }} />
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{u.done}/{u.lessons}</span>
                  </span>
                </span>
                <ChevronDown className={`h-5 w-5 shrink-0 text-muted-foreground transition-transform ${isOpen(u, i) ? 'rotate-180' : ''}`} />
              </button>
              {isOpen(u, i) && <UnitPath unit={u} busy={busy} onPick={(node) => setSheet({ node, unit: u })} />}
            </section>
          ))}
        </div>
      )}

      {sheet && <NodeSheet node={sheet.node} unit={sheet.unit} busy={busy} school={school}
        onClose={() => setSheet(null)}
        onStart={(s, k) => { setSheet(null); onStart(s, k); }} />}
    </div>
  );
}

const UNIT_TINTS = ['bg-primary/5', 'bg-accent/5', 'bg-sky-500/5', 'bg-violet-500/5'];
// The zig-zag: each node's horizontal offset (rem), repeating.
const WAVE = [0, 2.6, 4.2, 2.6, 0, -2.6, -4.2, -2.6];

function UnitPath({ unit, busy, onPick }: { unit: PathUnit; busy: string | null; onPick: (n: PathNode) => void }) {
  return (
    <ol className="relative flex flex-col items-center gap-5 px-4 py-6">
      {unit.nodes.map((n, i) => {
        const x = WAVE[i % WAVE.length];
        const key = n.kind === 'lesson' ? `lesson:${n.topic_id}` : `checkpoint:${n.topic_ids.join(',')}`;
        return (
          <li key={key} className={`flex flex-col items-center ${n.kind === 'lesson' && n.state === 'current' ? 'mt-7' : ''}`} style={{ transform: `translateX(${x}rem)` }}>
            {n.kind === 'lesson'
              ? <LessonNode n={n} loading={busy === key} onClick={() => onPick(n)} />
              : <CheckpointNode n={n} loading={busy === key} onClick={() => onPick(n)} />}
          </li>
        );
      })}
    </ol>
  );
}

function LessonNode({ n, loading, onClick }: { n: PathLesson; loading: boolean; onClick: () => void }) {
  const done = n.stars > 0;
  const current = n.state === 'current';
  return (
    <div className="relative flex flex-col items-center">
      {current && (
        <span className="absolute -top-9 whitespace-nowrap rounded-xl border border-primary/40 bg-card px-2.5 py-1 text-xs font-bold text-primary shadow animate-bounce">
          {tr('START')}
        </span>
      )}
      <button type="button" onClick={onClick} data-testid={`node-${n.topic_id}`}
        aria-label={tr('{p0}, {p1} of 3 stars', { p0: n.title, p1: n.stars })}
        className={`relative grid h-16 w-16 place-items-center rounded-full border-b-4 transition active:translate-y-0.5 active:border-b-2
          ${done ? 'bg-amber-400 border-amber-600 text-amber-950'
            : current ? 'bg-primary border-primary/60 text-primary-foreground ring-4 ring-primary/25'
              : 'bg-secondary border-border text-muted-foreground hover:bg-secondary/70'}`}>
        {loading ? <Loader2 className="h-6 w-6 animate-spin" />
          : n.stars === 3 ? <Trophy className="h-7 w-7" />
            : done ? <Check className="h-7 w-7" strokeWidth={3} />
              : current ? <Play className="h-6 w-6 fill-current" />
                : <BookOpen className="h-6 w-6" />}
      </button>
      <Stars n={n.stars} />
      <span className="mt-0.5 max-w-[9rem] text-center text-xs leading-tight text-muted-foreground line-clamp-2">{n.title}</span>
    </div>
  );
}

function CheckpointNode({ n, loading, onClick }: { n: PathCheckpoint; loading: boolean; onClick: () => void }) {
  const done = n.state === 'done';
  return (
    <button type="button" onClick={onClick} data-testid="checkpoint"
      className={`flex items-center gap-2 rounded-2xl border-b-4 px-4 py-2.5 text-sm font-semibold transition active:translate-y-0.5 active:border-b-2
        ${done ? 'bg-violet-500 border-violet-700 text-white' : 'bg-card border-border text-foreground ring-1 ring-border hover:ring-violet-500/50'}`}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : done ? <Trophy className="h-4 w-4" /> : <Flag className="h-4 w-4 text-violet-500" />}
      {tr('Checkpoint')}
    </button>
  );
}

function Stars({ n }: { n: number }) {
  return (
    <span className="mt-1 flex gap-0.5" aria-hidden>
      {[0, 1, 2].map((i) => <Star key={i} className={`h-3.5 w-3.5 ${i < n ? 'fill-amber-400 text-amber-500' : 'text-muted-foreground/40'}`} />)}
    </span>
  );
}

function NodeSheet({ node, unit, busy, school, onClose, onStart }: {
  node: PathNode; unit: PathUnit; busy: string | null; school: boolean; onClose: () => void;
  onStart: (s: PathStart, key: string) => void;
}) {
  if (node.kind === 'checkpoint') {
    const key = `checkpoint:${node.topic_ids.join(',')}`;
    return (
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Flag className="h-5 w-5 text-violet-500" />{tr('Checkpoint')}</DialogTitle>
            <DialogDescription>{tr('8 mixed questions from: {p0}', { p0: node.covers.join(', ') })}</DialogDescription>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{school ? tr('A quick check to see how much has stuck. No pressure!') : tr('Mixed recall across these chapters: the best test of what has stuck.')}</p>
          <Button className="w-full h-11" disabled={!!busy} onClick={() => onStart({ kind: 'checkpoint', topicIds: node.topic_ids }, key)}>
            {busy === key ? <Loader2 className="h-4 w-4 animate-spin" /> : <Target className="h-4 w-4" />}{tr('Start checkpoint')}
          </Button>
        </DialogContent>
      </Dialog>
    );
  }
  const key = `lesson:${node.topic_id}`;
  const label = node.stars === 0 ? tr('Start lesson') : node.stars === 3 ? tr('Practise again') : tr('Level up');
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{node.title}</DialogTitle>
          <DialogDescription>{unit.title} · {tr('{p0} questions in this chapter', { p0: node.questions })}</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-3 rounded-xl bg-secondary/60 p-3">
          <Stars n={node.stars} />
          <p className="text-sm">
            {node.answered === 0 ? tr('Not started yet')
              : tr('{p0} answered · {p1}% right', { p0: node.answered, p1: node.accuracy ?? 0 })}
          </p>
        </div>
        <p className="text-xs text-muted-foreground">{tr(NEXT_STAR[node.stars])}</p>
        <div className="space-y-2">
          <Button className="w-full h-11" disabled={!!busy} onClick={() => onStart({ kind: 'lesson', topicId: node.topic_id, title: node.title }, key)}>
            {busy === key ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4 fill-current" />}{label} · {tr('5 questions')}
          </Button>
          {node.has_notes && (
            <Button variant="outline" className="w-full h-11" onClick={() => onStart({ kind: 'notes', group: unit.group, title: unit.title, topicId: node.topic_id }, `notes:${node.topic_id}`)}>
              <BookOpen className="h-4 w-4" />{tr('Read the chapter notes first')}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

const NEXT_STAR = [
  t_('First star: answer 5 questions with 60% right.'),
  t_('Second star: 12 answered with 70% right.'),
  t_('Third star: 20 answered with 80% right.'),
  t_('All three stars. Brilliant! Practise any time to keep it fresh.'),
];

function GoalRing({ value, max }: { value: number; max: number }) {
  const r = 18, c = 2 * Math.PI * r, f = Math.min(1, value / max);
  return (
    <svg viewBox="0 0 44 44" className="h-11 w-11 shrink-0 -rotate-90" aria-hidden>
      <circle cx="22" cy="22" r={r} fill="none" stroke="currentColor" strokeWidth="5" className="text-secondary" />
      <circle cx="22" cy="22" r={r} fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round"
        className="text-primary transition-all duration-700" strokeDasharray={c} strokeDashoffset={c * (1 - f)} />
    </svg>
  );
}

function PathSkeleton() {
  return <div className="space-y-4">{[0, 1].map((i) => <div key={i} className="h-28 rounded-2xl bg-card animate-pulse" />)}</div>;
}

/** Pick which of the track's subjects the path shows (synced `path_subjects`). */
function SubjectsDialog({ trackId, onClose }: { trackId: string; onClose: () => void }) {
  const prefs = usePrefs();
  const track = trackById(trackId);
  const [all, setAll] = useState<PathUnit[] | null>(null);
  const saved = (prefs as Record<string, unknown>).path_subjects as string[] | undefined;
  const [chosen, setChosen] = useState<Set<string>>(new Set(saved ?? []));
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    ExamAPI.learningPath(track.id).then((d) => {
      setAll(d?.units ?? []);
      if (!saved) setChosen(new Set((d?.units ?? []).map((u) => u.group)));
    }).catch(() => setAll([]));
  }, [track.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // the server's units are filtered by the saved choice, so list the track's full subject list
  const names = useMemo(() => track.subjects.map((g) => ({ group: g, title: subjectName(track, g) })), [track]);
  const save = async () => {
    setSaving(true);
    try {
      const list = [...chosen];
      await savePrefs({ path_subjects: list.length === 0 || list.length === names.length ? null : list });
      onClose();
    } catch {
      toast.error(tr('Could not save your subjects'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{tr('My subjects')}</DialogTitle>
          <DialogDescription>{tr('Your path shows only the subjects you pick.')}</DialogDescription>
        </DialogHeader>
        {all === null ? <Loader2 className="mx-auto h-5 w-5 animate-spin" /> : (
          <div className="grid grid-cols-2 gap-2">
            {names.map((s) => {
              const on = chosen.has(s.group);
              return (
                <button key={s.group} type="button" aria-pressed={on}
                  onClick={() => setChosen((c) => { const n = new Set(c); if (on) n.delete(s.group); else n.add(s.group); return n; })}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm capitalize ${on ? 'border-primary bg-primary/10' : 'border-border'}`}>
                  {on ? <Check className="h-4 w-4 text-primary" /> : <Lock className="h-4 w-4 opacity-0" />}{s.title}
                </button>
              );
            })}
          </div>
        )}
        <Button className="w-full" disabled={saving || chosen.size === 0} onClick={save}>{saving && <Loader2 className="h-4 w-4 animate-spin" />}{tr('Save')}</Button>
      </DialogContent>
    </Dialog>
  );
}
