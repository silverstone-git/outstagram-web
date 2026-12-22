import { useEffect, useMemo, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Switch } from '../../components/ui/switch';
import { PRESETS, SUBJECTS } from './engine';
import { ExamAPI, type PyqPaper, type ServerPreset } from './examApi';
import { PlanAPI, planExams, type PlanBody, type PlanExam, type StudyPlan } from './planApi';
import { paperFitsTrack, subjectName, trackById, trackOfGroup } from './tracks';
import { useAccount, usePrefs } from '../../lib/i18n';
import { tr, uiLang } from '../../lib/tr';

/** Create or edit a study plan on the web, same options and body as the app's PlanEditor
 *  (outstagram_mobile lib/features/schedule/schedule_screen.dart). Server: POST/PUT /me/schedules. */
interface Option { key: string; label: string; group: string; exam: PlanExam; sized?: boolean }
type Item = Omit<PlanExam, 'days'> & { days?: number[] | null };

const keyOf = (e: { kind: string; ref?: string }) => `${e.kind}:${e.ref ?? ''}`;
const MAX_EXAMS = 8;

export function PlanEditor({ plan, open, onClose, onSaved }: { plan: StudyPlan | null; open: boolean; onClose: () => void; onSaved: () => void }) {
  const track = trackById(usePrefs().exam_track);
  const [presets, setPresets] = useState<ServerPreset[]>([]);
  const [papers, setPapers] = useState<PyqPaper[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4]);
  const [time, setTime] = useState('19:00');
  const [title, setTitle] = useState('');
  const [titleEdited, setTitleEdited] = useState(false);
  const { social } = useAccount(); // no feed posts from under-18 accounts
  const [postMissed, setPostMissed] = useState(true);
  const [announce, setAnnounce] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    ExamAPI.serverPresets().then(setPresets).catch(() => setPresets([]));
    ExamAPI.pyqPapers().then(setPapers).catch(() => setPapers([]));
    setItems(plan ? planExams(plan).map((e) => ({ ...e, days: e.days ?? null })) : []);
    setDays(plan?.weekdays?.length ? [...plan.weekdays] : [0, 1, 2, 3, 4]);
    setTime(plan?.time || '19:00');
    setTitle(plan?.title ?? '');
    setTitleEdited(!!plan);
    setPostMissed(plan?.post_missed ?? true);
    setAnnounce(true);
  }, [open, plan]);

  const options: Option[] = useMemo(() => {
    const practice = tr('Practice'), mocks = tr('Mock tests');
    const o: Option[] = [];
    if (track.school) {
      for (const g of track.subjects) {
        const name = subjectName(track, g);
        o.push({ key: `group:${g}`, label: tr('{subject} practice', { subject: name }), group: practice, exam: { kind: 'group', ref: g, title: name }, sized: true });
      }
    } else {
      for (const s of SUBJECTS) o.push({ key: `subject:${s}`, label: tr('{subject} practice', { subject: s }), group: practice, exam: { kind: 'subject', ref: s, title: s }, sized: true });
    }
    o.push({ key: 'review:', label: tr('Daily review (your mistakes first)'), group: practice, exam: { kind: 'review', ref: '', title: tr('Daily review') }, sized: true });
    for (const p of presets.filter((p) => trackOfGroup(p.group)?.id === track.id)) {
      o.push({ key: `server_preset:${p.preset_id}`, label: p.name, group: mocks, exam: { kind: 'server_preset', ref: p.preset_id, title: p.name } });
    }
    if (!track.school) for (const p of PRESETS) o.push({ key: `preset:${p.id}`, label: p.name, group: mocks, exam: { kind: 'preset', ref: p.id, title: p.name } });
    for (const p of papers.filter((p) => paperFitsTrack(track, p.exam))) {
      o.push({ key: `pyq:${p.id}`, label: p.title, group: tr('Past papers'), exam: { kind: 'pyq', ref: p.id, title: p.title } });
    }
    return o;
  }, [track, presets, papers]);

  const labelOf = (e: Item) => options.find((o) => o.key === keyOf(e))?.label ?? e.title ?? e.ref ?? e.kind;
  const autoTitle = (next: Item[]) => {
    if (titleEdited) return;
    setTitle(next.length === 0 ? '' : next.length === 1 ? labelOf(next[0]) : tr('{first} + {n} more', { first: labelOf(next[0]), n: next.length - 1 }));
  };
  const toggle = (o: Option) => {
    const has = items.some((e) => keyOf(e) === o.key);
    if (!has && items.length >= MAX_EXAMS) { toast.error(tr('Up to {n} exams in one plan', { n: MAX_EXAMS })); return; }
    const next = has ? items.filter((e) => keyOf(e) !== o.key) : [...items, { ...o.exam, ...(o.sized ? { count: 25 } : {}), days: null }];
    setItems(next);
    autoTitle(next);
  };
  const setItem = (i: number, patch: Partial<Item>) => setItems((l) => l.map((e, k) => (k === i ? { ...e, ...patch } : e)));

  // 0 = Monday (server); 2024-01-01 was a Monday
  const WD = [0, 1, 2, 3, 4, 5, 6].map((d) => new Date(2024, 0, 1 + d).toLocaleDateString(uiLang(), { weekday: 'short' }));

  const save = async () => {
    if (items.length === 0) { toast.error(tr('Pick an exam')); return; }
    if (days.length === 0) { toast.error(tr('Pick at least one day of the week')); return; }
    const exams: PlanExam[] = [];
    for (const e of items) {
      const d = e.days ? e.days.filter((x) => days.includes(x)) : null;
      if (d && d.length === 0) { toast.error(tr('"{exam}" has no days left. Pick a day for it or remove it.', { exam: labelOf(e) })); return; }
      const count = e.count ?? undefined;
      exams.push({
        kind: e.kind, ...(e.ref != null ? { ref: e.ref } : {}), ...(e.title ? { title: e.title } : {}),
        ...(count != null ? { count, minutes: Math.min(120, Math.max(10, Math.round(count * 1.2))) } : {}),
        ...(d && d.length < days.length ? { days: [...d].sort() } : {}),
      });
    }
    const body: PlanBody = {
      title: title.trim() || labelOf(items[0]), exams, exam: exams[0], weekdays: [...days].sort(), time,
      offline: plan?.offline ?? false, post_missed: social && postMissed, ...(plan ? {} : { announce: social && announce }),
    };
    setSaving(true);
    try {
      if (plan) await PlanAPI.update(plan.id, body); else await PlanAPI.create(body);
      toast.success(plan ? tr('Plan saved') : tr('Plan created'));
      onSaved();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr('Could not save the plan'));
    } finally {
      setSaving(false);
    }
  };

  const groups = [...new Set(options.map((o) => o.group))];
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto" data-testid="plan-editor">
        <DialogHeader>
          <DialogTitle>{plan ? tr('Edit plan') : tr('New study plan')}</DialogTitle>
          <DialogDescription>{tr('Pick the exams, the days and a time. Finish them on a planned day for a purple day.')}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <label className="block space-y-1">
            <span className="text-sm font-medium">{tr('Title')}</span>
            <input value={title} maxLength={120} onChange={(e) => { setTitle(e.target.value); setTitleEdited(true); }}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" placeholder={tr('My study plan')} />
          </label>

          <div className="space-y-1.5">
            <p className="text-sm font-medium">{tr('Days')}</p>
            <div className="flex flex-wrap gap-1.5">
              {WD.map((w, d) => (
                <button key={d} type="button" aria-pressed={days.includes(d)} onClick={() => setDays((l) => (l.includes(d) ? l.filter((x) => x !== d) : [...l, d]))}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold border ${days.includes(d) ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'}`}>{w}</button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">{tr('Time')}</span>
            <input type="time" value={time} onChange={(e) => setTime(e.target.value || '19:00')}
              className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm" />
          </label>

          {items.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm font-medium">{tr('In this plan')}</p>
              {items.map((e, i) => (
                <div key={keyOf(e)} className="rounded-xl border border-border p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium min-w-0 truncate">{labelOf(e)}</span>
                    <button type="button" aria-label={tr('Remove')} onClick={() => { const next = items.filter((_, k) => k !== i); setItems(next); autoTitle(next); }}
                      className="p-1 rounded-full hover:bg-secondary text-muted-foreground"><X className="w-4 h-4" /></button>
                  </div>
                  {e.count != null && (
                    <label className="flex items-center gap-2 text-xs text-muted-foreground">
                      {tr('Questions')}
                      <input type="number" min={5} max={100} value={e.count} onChange={(ev) => setItem(i, { count: Math.max(5, Math.min(100, +ev.target.value || 25)) })}
                        className="w-16 rounded-md border border-border bg-background px-2 py-1 text-sm text-foreground" />
                    </label>
                  )}
                  {days.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-xs text-muted-foreground mr-1">{tr('On')}</span>
                      {[...days].sort().map((d) => {
                        const on = !e.days || e.days.includes(d);
                        return (
                          <button key={d} type="button" aria-pressed={on}
                            onClick={() => { const cur = e.days ?? [...days]; const next = on ? cur.filter((x) => x !== d) : [...cur, d]; setItem(i, { days: next.length >= days.length ? null : next }); }}
                            className={`rounded-full px-2 py-0.5 text-[11px] border ${on ? 'border-primary text-primary' : 'border-border text-muted-foreground'}`}>{WD[d]}</button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2">
            <p className="text-sm font-medium">{tr('Pick one or more exams')}</p>
            {groups.map((g) => (
              <div key={g} className="space-y-1">
                <p className="text-xs font-semibold text-muted-foreground">{g}</p>
                <div className="flex flex-wrap gap-1.5">
                  {options.filter((o) => o.group === g).map((o) => {
                    const on = items.some((e) => keyOf(e) === o.key);
                    return (
                      <button key={o.key} type="button" aria-pressed={on} onClick={() => toggle(o)}
                        className={`rounded-full px-3 py-1.5 text-xs border text-left ${on ? 'border-primary bg-primary/10 text-primary font-semibold' : 'border-border hover:border-primary'}`}>{o.label}</button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {social && <label className="flex items-start justify-between gap-3">
            <span><span className="block text-sm font-medium">{tr('Post "Delayed" when I miss a day')}</span>
              <span className="block text-xs text-muted-foreground">{tr('A motivating post on your feed, so friends can cheer you on')}</span></span>
            <Switch checked={postMissed} onCheckedChange={setPostMissed} />
          </label>}
          {social && !plan && (
            <label className="flex items-start justify-between gap-3">
              <span><span className="block text-sm font-medium">{tr('Announce on the feed')}</span>
                <span className="block text-xs text-muted-foreground">{tr('Tell your friends about the plan')}</span></span>
              <Switch checked={announce} onCheckedChange={setAnnounce} />
            </label>
          )}

          <button type="button" onClick={save} disabled={saving} data-testid="plan-save"
            className="w-full rounded-xl bg-primary text-primary-foreground py-3 font-semibold hover:opacity-90 disabled:opacity-60 inline-flex items-center justify-center gap-2">
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}{plan ? tr('Save plan') : tr('Create plan')}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
