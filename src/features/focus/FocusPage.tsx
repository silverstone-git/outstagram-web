import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Bell, Coffee, Flame, Loader2, Pause, Play, Settings2, Square, Star, Timer } from 'lucide-react';
import { toast } from 'sonner';
import { savePrefs, useAccount } from '../../lib/i18n';
import { tr, uiLang } from '../../lib/tr';
import { studyOnly } from '../../lib/age';
import { askNotify, canNotify, FocusAPI, focusTimer, fmtMinutes, kindTitle, LIMITS, minutesFor, mmss, remaining, useFinished, useFocus, useFocusSettings, useNow,
  type Board, type BoardRow, type FocusSettings, type FocusStats } from './focusTimer';

const btn = 'rounded-xl px-4 py-2.5 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-90 disabled:opacity-50';
const primary = `${btn} bg-primary text-primary-foreground`;
const outline = `${btn} border border-border bg-card`;
const Card = ({ children, testid }: { children: React.ReactNode; testid?: string }) => <div data-testid={testid} className="rounded-2xl border border-border bg-card p-4">{children}</div>;

/** The study timer: focus blocks, breaks, this week's minutes and the leaderboards (app: focus_screen.dart). */
export function FocusPage({ onBack }: { onBack: () => void }) {
  const { social } = useAccount();
  const st = useFocus(), settings = useFocusSettings(), done = useFinished();
  const running = !!st.kind && st.endsAt !== null, paused = !!st.kind && st.endsAt === null;
  const now = useNow(running);
  const kind = st.kind ?? st.next;
  const total = (st.kind ? st.minutes : minutesFor(kind, settings)) * 60000;
  const left = st.kind ? remaining(st, now) : total;
  const [open, setOpen] = useState<'settings' | 'break' | null>(null);
  const [stats, setStats] = useState<FocusStats | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => { FocusAPI.stats().then((s) => { setStats(s); setFailed(!s); }).catch(() => setFailed(true)); }, []);
  const guest = studyOnly();
  useEffect(() => {
    if (guest) return; // no account: the timer just runs here
    load();
    void focusTimer.sync();
    window.addEventListener('focuslogged', load);
    return () => window.removeEventListener('focuslogged', load);
  }, [load, guest]);

  const R = 110, C = 2 * Math.PI * R;
  return (
    <div className="max-w-2xl mx-auto px-4 pt-4 pb-8 space-y-5" data-testid="focus-screen">
      <div className="flex items-center justify-between">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="w-4 h-4" />{tr('Learn')}</button>
        <button type="button" onClick={() => setOpen(open === 'settings' ? null : 'settings')} aria-label={tr('Timer settings')} aria-expanded={open === 'settings'} className="rounded-full p-2 hover:bg-secondary"><Settings2 className="w-5 h-5" /></button>
      </div>
      <h1 className="text-2xl font-bold text-primary">{tr('Study timer')}</h1>

      {done && (
        <div role="status" data-testid="focus-finished" className="rounded-2xl border border-primary bg-card p-4 flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{done.kind === 'focus' ? tr('Focus block done') : tr('Break is over')}</p>
            <p className="text-sm text-muted-foreground">{done.kind === 'focus' ? tr('Nice work. Take a {m}-minute break?', { m: minutesFor(done.next, settings) }) : tr('Ready for the next {m}-minute focus block?', { m: settings.focus })}</p>
          </div>
          <button type="button" className={outline} onClick={focusTimer.dismiss}>{tr('Later')}</button>
          <button type="button" className={primary} onClick={() => focusTimer.start(done.next)}>{tr('Start')}</button>
        </div>
      )}
      {open === 'settings' && <SettingsForm initial={settings} onClose={() => setOpen(null)} />}

      <div className="relative mx-auto w-[250px] h-[250px]">
        <svg viewBox="0 0 250 250" className="w-full h-full -rotate-90" aria-hidden="true">
          <circle cx="125" cy="125" r={R} fill="none" strokeWidth="12" className="stroke-secondary" />
          <circle cx="125" cy="125" r={R} fill="none" strokeWidth="12" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (total ? left / total : 1)}
            className={`transition-[stroke-dashoffset] duration-500 ${kind === 'focus' ? 'stroke-primary' : 'stroke-sky-500'}`} style={{ opacity: left < total ? 1 : 0 }} />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
          <p className="text-sm font-semibold text-muted-foreground truncate max-w-full">{kindTitle(kind, st.label)}</p>
          <p role="timer" data-testid="focus-clock" className="text-6xl font-extrabold tabular-nums leading-tight">{mmss(left)}</p>
          <p className="text-sm text-muted-foreground">{paused ? tr('Paused') : tr('Block {n} of {m}', { n: (st.done % settings.longEvery) + 1, m: settings.longEvery })}</p>
        </div>
      </div>

      {!st.kind ? (
        <div className="space-y-2">
          <button type="button" data-testid="focus-start" className={`${primary} w-full py-3`} onClick={() => focusTimer.start(kind)}>
            <Play className="w-4 h-4" />{tr('Start {what} ({m} min)', { what: kindTitle(kind), m: minutesFor(kind, settings) })}
          </button>
          {kind !== 'focus' && <button type="button" className="w-full py-2 text-sm text-primary" onClick={focusTimer.skipBreak}>{tr('Skip the break')}</button>}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <button type="button" data-testid="focus-pause" className={primary} onClick={paused ? focusTimer.resume : focusTimer.pause}>
            {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}{paused ? tr('Resume') : tr('Pause')}
          </button>
          <button type="button" data-testid="focus-stop" className={outline} onClick={focusTimer.stop}><Square className="w-4 h-4" />{tr('Stop')}</button>
        </div>
      )}
      <button type="button" className={`${outline} w-full`} onClick={() => setOpen(open === 'break' ? null : 'break')} aria-expanded={open === 'break'}><Coffee className="w-4 h-4" />{tr('Take a longer break')}</button>
      {open === 'break' && <BreakForm onStart={(m, l) => { focusTimer.start('custom', m, l); setOpen(null); }} />}
      {canNotify() === 'default' && (
        <button type="button" onClick={() => void askNotify()} className="w-full inline-flex items-center justify-center gap-2 text-sm text-primary py-1"><Bell className="w-4 h-4" />{tr('Notify me when a block ends')}</button>
      )}

      {guest ? null : stats ? <Stats s={stats} /> : failed ? <Card><p className="text-sm text-muted-foreground">{tr('Could not load your stats. Your blocks are saved in this browser and upload later.')}</p></Card>
        : <div className="flex justify-center py-6"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>}
      {social && <Boards isPrivate={!!stats?.private} onPrivacy={load} />}
    </div>
  );
}

function Stats({ s }: { s: FocusStats }) {
  const top = Math.max(1, ...s.days.map((d) => d.focus_minutes));
  const tiles: [string, string][] = [[fmtMinutes(s.today.focus_minutes), tr('Today')], [fmtMinutes(s.week.focus_minutes), tr('Last 7 days')], [String(s.streak_days), tr('Days in a row')]];
  return (
    <Card testid="focus-stats">
      <dl className="grid grid-cols-3 gap-2 text-center">
        {tiles.map(([v, l]) => <div key={l} className="flex flex-col-reverse"><dt className="text-xs text-muted-foreground">{l}</dt><dd className="text-lg sm:text-xl font-extrabold tabular-nums whitespace-nowrap">{v}</dd></div>)}
      </dl>
      <div className="mt-4 grid grid-cols-7 gap-2 items-end h-28">
        {s.days.map((d) => {
          const name = new Date(`${d.day}T12:00:00`).toLocaleDateString(uiLang() === 'hi-Latn' ? 'en-IN' : uiLang(), { weekday: 'short' });
          return (
            <div key={d.day} className="flex h-full flex-col items-center justify-end gap-1" title={`${name}: ${fmtMinutes(d.focus_minutes)}`}>
              <div className={`w-full max-w-8 rounded-t-md ${d.focus_minutes ? 'bg-primary' : 'bg-secondary'}`} style={{ height: `${Math.max(4, (d.focus_minutes / top) * 80)}%` }} />
              <span className="text-[11px] text-muted-foreground">{name}</span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function Boards({ isPrivate, onPrivacy }: { isPrivate: boolean; onPrivacy: () => void }) {
  const [which, setWhich] = useState<'focus' | 'path'>('focus');
  const [scope, setScope] = useState<'following' | 'everyone'>('following');
  const [board, setBoard] = useState<Board | null | 'error'>(null);
  useEffect(() => {
    let live = true;
    setBoard(null);
    FocusAPI.board(which, scope).then((b) => { if (live) setBoard(b ?? 'error'); }).catch(() => { if (live) setBoard('error'); });
    return () => { live = false; };
  }, [which, scope, isPrivate]);
  const pick = (on: boolean) => `rounded-lg px-3 py-1.5 text-sm font-semibold ${on ? 'bg-card shadow-sm' : 'text-muted-foreground'}`;
  const privacy = async (v: boolean) => {
    try { await savePrefs({ stats_private: v || null }); onPrivacy(); } catch { toast.error(tr('Could not save')); }
  };
  const row = (r: BoardRow) => (
    <li key={r.username} className={`flex items-center gap-3 py-2 ${r.is_you ? 'font-semibold' : ''}`}>
      <span className="w-7 text-right text-sm tabular-nums text-muted-foreground">{r.rank}</span>
      {r.avatar_url ? <img src={r.avatar_url} alt="" className="w-8 h-8 rounded-full object-cover" />
        : <span className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center text-xs font-semibold">{(r.fullname || r.username).charAt(0).toUpperCase()}</span>}
      <span className="min-w-0 flex-1 truncate text-sm">{r.is_you ? tr('You') : r.fullname || r.username}</span>
      <span className="inline-flex items-center gap-1 text-sm font-semibold tabular-nums">{which === 'focus' ? fmtMinutes(r.focus_minutes ?? 0) : <><Star className="w-4 h-4 text-amber-500" fill="currentColor" />{r.stars ?? 0}</>}</span>
    </li>
  );
  return (
    <Card testid="focus-boards">
      <h2 className="font-semibold">{tr('Leaderboard')}</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        <div className="rounded-xl bg-secondary p-1">
          <button type="button" aria-pressed={which === 'focus'} className={pick(which === 'focus')} onClick={() => setWhich('focus')}>{tr('Focus time')}</button>
          <button type="button" aria-pressed={which === 'path'} className={pick(which === 'path')} onClick={() => setWhich('path')}>{tr('Learning path')}</button>
        </div>
        <div className="rounded-xl bg-secondary p-1">
          <button type="button" aria-pressed={scope === 'following'} className={pick(scope === 'following')} onClick={() => setScope('following')}>{tr('Following')}</button>
          <button type="button" aria-pressed={scope === 'everyone'} className={pick(scope === 'everyone')} onClick={() => setScope('everyone')}>{tr('Everyone')}</button>
        </div>
      </div>
      {board === null ? <Loader2 className="mx-auto my-6 w-5 h-5 animate-spin text-muted-foreground" />
        : board === 'error' ? <p className="py-4 text-sm text-muted-foreground">{tr('Could not load the leaderboard')}</p>
          : (
            <>
              <ul className="mt-2 divide-y divide-border">{board.rows.map(row)}</ul>
              {board.you && !board.rows.some((r) => r.is_you) && <ul className="border-t border-border">{row(board.you)}</ul>}
              {board.rows.filter((r) => !r.is_you).length === 0 && <p className="pt-2 text-sm text-muted-foreground">{scope === 'following' ? tr('Follow friends to compare your focus time.') : tr('Nobody else is here yet this week.')}</p>}
            </>
          )}
      <label className="mt-4 flex items-center gap-3 border-t border-border pt-3 text-sm">
        <input type="checkbox" className="h-4 w-4 accent-primary" checked={isPrivate} onChange={(e) => void privacy(e.target.checked)} />
        {tr('Keep me off the leaderboards')}
      </label>
    </Card>
  );
}

function Num({ label, value, limits, onChange }: { label: string; value: number; limits: [number, number]; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 text-sm">
      {label}
      <input type="number" inputMode="numeric" min={limits[0]} max={limits[1]} value={value || ''} onChange={(e) => onChange(Number(e.target.value))}
        className="w-20 rounded-lg border border-border bg-background px-2 py-1.5 text-right tabular-nums" />
    </label>
  );
}

function SettingsForm({ initial, onClose }: { initial: FocusSettings; onClose: () => void }) {
  const [s, setS] = useState(initial);
  const field = (k: keyof FocusSettings, label: string) => <Num label={label} value={s[k]} limits={LIMITS[k]} onChange={(v) => setS({ ...s, [k]: v })} />;
  return (
    <Card>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); focusTimer.saveSettings(s); onClose(); }}>
        {field('focus', tr('Focus (minutes)'))}
        {field('short', tr('Short break (minutes)'))}
        {field('long', tr('Long break (minutes)'))}
        {field('longEvery', tr('Blocks before a long break'))}
        <button type="submit" className={`${primary} w-full`}>{tr('Save')}</button>
      </form>
    </Card>
  );
}

function BreakForm({ onStart }: { onStart: (minutes: number, label: string) => void }) {
  const [m, setM] = useState(45);
  const [label, setLabel] = useState('');
  return (
    <Card>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onStart(Math.min(600, Math.max(1, Math.round(m) || 1)), label); }}>
        <Num label={tr('Minutes')} value={m} limits={[1, 600]} onChange={setM} />
        <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} placeholder={tr('What for? (lunch, travel)')} aria-label={tr('What for? (lunch, travel)')}
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
        <button type="submit" className={`${primary} w-full`}>{tr('Start the break')}</button>
      </form>
    </Card>
  );
}

/** Header chip on the Learn page: opens the timer and shows the running block. */
export function FocusChip({ onOpen }: { onOpen: () => void }) {
  const st = useFocus(), done = useFinished();
  const now = useNow(!!st.kind && st.endsAt !== null);
  return (
    <button type="button" onClick={onOpen} data-testid="focus-chip" title={tr('Study timer')} aria-label={tr('Study timer')}
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums hover:opacity-80 ${done ? 'border border-primary text-primary' : 'bg-secondary'}`}>
      {done ? <Flame className="w-3.5 h-3.5" /> : <Timer className="w-3.5 h-3.5 text-primary" />}{st.kind ? mmss(remaining(st, now)) : done ? tr('Done') : null}
    </button>
  );
}
