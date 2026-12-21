import { useEffect, useState } from 'react';
import { CalendarClock, Loader2, Pause, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import { PlanEditor } from './PlanEditor';
import { toast } from 'sonner';
import type { StartRequest } from './ExamsHome';
import { tr, uiLang } from '../../lib/tr';
import { PlanAPI, planStart, planExams, isToday, type PlanDay, type StudyPlan, type PurpleStatus } from './planApi';

const DOT: Record<string, string> = {
  purple: 'bg-purple-500', done: 'bg-primary', frozen: 'bg-sky-400', delayed: 'bg-destructive/70',
};
const LABEL = (s: string) => ({ purple: tr('Purple day'), done: tr('Done'), frozen: tr('Freeze used'), delayed: tr('Delayed') } as Record<string, string>)[s] ?? s;

/** Last 14 days: a dot per scheduled day that has a result. */
function History14({ history }: { history: PlanDay[] }) {
  const byDay = new Map(history.map((h) => [h.day, h]));
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() - (13 - i));
    return d.toLocaleDateString('en-CA'); // YYYY-MM-DD in local time
  });
  return (
    <div className="flex gap-1" aria-label={tr('Last 14 days')}>
      {days.map((d) => {
        const h = byDay.get(d);
        return <span key={d} title={h ? `${d} · ${LABEL(h.status)} · ${h.questions} Qs` : d}
          className={`h-2.5 w-2.5 rounded-full ${h ? DOT[h.status] ?? 'bg-muted' : 'bg-secondary'}`} />;
      })}
    </div>
  );
}

export function StudyPlans({ busy, onStart }: { busy: string | null; onStart: (r: StartRequest, key: string) => void }) {
  const [data, setData] = useState<{ schedules: StudyPlan[]; purple: PurpleStatus | null } | null>(null);
  const [working, setWorking] = useState<number | null>(null);
  const [editing, setEditing] = useState<StudyPlan | 'new' | null>(null);
  const load = () => PlanAPI.list().then(setData).catch(() => setData({ schedules: [], purple: null }));
  useEffect(() => { load(); }, []);

  if (!data) return null;
  const editor = <PlanEditor open={editing !== null} plan={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={load} />;
  if (data.schedules.length === 0) {
    return (
      <section className="space-y-2">
        <button type="button" onClick={() => setEditing('new')} data-testid="plan-new"
          className="w-full flex items-center gap-3 rounded-xl border border-dashed border-border bg-card p-3 text-left hover:border-primary">
          <CalendarClock className="w-5 h-5 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">{tr('Make a study plan')}</p>
            <p className="text-xs text-muted-foreground">{tr('Pick exams and days. Planned days you finish turn purple.')}</p>
          </div>
          <Plus className="w-4 h-4 shrink-0 text-muted-foreground" />
        </button>
        {editor}
      </section>
    );
  }
  const p = data.purple;
  const act = async (id: number, f: () => Promise<void>) => {
    setWorking(id);
    try { await f(); await load(); } catch (e) { toast.error(e instanceof Error ? e.message : tr('Something went wrong')); } finally { setWorking(null); }
  };
  // 0 = Monday (server); 2024-01-01 was a Monday
  const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6].map((d) => new Date(2024, 0, 1 + d).toLocaleDateString(uiLang(), { weekday: 'short' }));
  const nextDay = (s: string | null) => s ? new Date(`${s}T00:00:00`).toLocaleDateString(uiLang(), { weekday: 'short', day: 'numeric', month: 'short' }) : '';

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><CalendarClock className="w-4 h-4" />{tr('Study plans')}</h2>
        {data.schedules.length < 10 && (
          <button type="button" onClick={() => setEditing('new')} data-testid="plan-new"
            className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs font-medium hover:border-primary">
            <Plus className="w-3.5 h-3.5" />{tr('New plan')}
          </button>
        )}
      </div>
      {p && (
        <div className="rounded-xl bg-purple-500/10 border border-purple-500/30 px-4 py-3 text-sm">
          <p className="font-semibold text-purple-700 dark:text-purple-300">{tr('Purple streak: {n} days', { n: p.current })}
            <span className="font-normal text-muted-foreground"> · {tr('best {n}', { n: p.longest })}</span></p>
          <p className="text-xs text-muted-foreground">
            {!p.scheduled_today ? tr('No plan today. Purple days need {n}+ questions on a planned day.', { n: p.min_questions })
              : p.today_purple ? tr('Today is purple 💜 ({n} questions)', { n: p.today_questions })
                : tr('{done}/{n} questions today for a purple day', { done: p.today_questions, n: p.min_questions })}
          </p>
        </div>
      )}
      <div className="space-y-2">
        {data.schedules.map((s) => {
          const exams = planExams(s);
          return (
            <div key={s.id} className={`rounded-xl bg-card px-4 py-3 space-y-2 ${s.active ? '' : 'opacity-60'}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium truncate">{s.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {s.summary}{exams.length === 1 && s.exam.count ? ` · ${s.exam.count} Qs` : ''}
                    {s.active && s.next_day && !s.today_scheduled ? ` · ${tr('next {date}', { date: nextDay(s.next_day) })}` : ''}
                    {s.active && s.today_scheduled ? ` · ${s.today ? LABEL(s.today.status) : tr('due today')}` : ''}
                    {!s.active ? ` · ${tr('Paused')}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button type="button" onClick={() => setEditing(s)} data-testid="plan-edit"
                    className="rounded-full p-2 hover:bg-secondary" title={tr('Edit')} aria-label={tr('Edit')}>
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button type="button" disabled={working === s.id} onClick={() => act(s.id, () => PlanAPI.setActive(s.id, !s.active))}
                    className="rounded-full p-2 hover:bg-secondary" title={s.active ? tr('Pause') : tr('Resume')} aria-label={s.active ? tr('Pause') : tr('Resume')}>
                    {s.active ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  </button>
                  <button type="button" disabled={working === s.id}
                    onClick={() => { if (confirm(tr('Delete the plan "{t}"?', { t: s.title }))) act(s.id, () => PlanAPI.remove(s.id)); }}
                    className="rounded-full p-2 hover:bg-secondary text-muted-foreground" title={tr('Delete')} aria-label={tr('Delete')}>
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <History14 history={s.history} />
              <ul className="space-y-1">
                {exams.map((e, i) => {
                  const start = planStart(e);
                  const key = `plan-${s.id}-${i}`;
                  const today = s.active && isToday(s, e);
                  const days = e.days && s.weekdays && e.days.length < s.weekdays.length
                    ? e.days.map((d) => WEEKDAYS[d]).join(', ') : '';
                  return (
                    <li key={key} className="flex items-center justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate">
                        {e.title ?? e.ref ?? e.kind}{e.count ? ` · ${e.count} Qs` : ''}
                        {days && <span className="text-xs text-muted-foreground"> · {days}</span>}
                      </span>
                      {start ? (
                        <button type="button" disabled={!!busy} onClick={() => onStart(start, key)}
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-xs font-medium disabled:opacity-60 ${today ? 'bg-primary text-primary-foreground' : 'bg-secondary'}`}>
                          {busy === key && <Loader2 className="w-3 h-3 animate-spin" />}{tr('Start')}
                        </button>
                      ) : <span className="shrink-0 text-[11px] text-muted-foreground">{tr('Start it in the app')}</span>}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
      {editor}
    </section>
  );
}
