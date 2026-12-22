import { useEffect, useState } from 'react';
import { ArrowLeft, Flame, Loader2, Snowflake, Trophy, Users } from 'lucide-react';
import { toast } from 'sonner';
import { SUBJECTS } from './engine';
import { MeAPI, utc, type FriendStreak, type StreakStatus } from '../me/meApi';
import { tr, uiLang } from '../../lib/tr';

import { useAccount } from '../../lib/i18n';
/** The daily streak on the web (app: outstagram_mobile lib/features/streak/streak_screen.dart). Any finished exam
 *  counts the day; the pop quiz is the quick way. Freezes cover missed days; milestones unlock a reward. */
export function StreakPage({ onBack, onPopQuiz, busy }: { onBack: () => void; onPopQuiz: (subject: string) => void; busy: boolean }) {
  const { social } = useAccount();
  const [s, setS] = useState<StreakStatus | null>(null);
  const [friends, setFriends] = useState<FriendStreak[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    MeAPI.streak().then(setS).catch((e) => setError(e instanceof Error ? e.message : tr('Could not load your streak')));
    MeAPI.friends().then(setFriends).catch(() => setFriends([]));
  }, []);

  const choose = async (subject: string, thenQuiz: boolean) => {
    setPicking(false);
    try { const n = await MeAPI.setSubject(subject); if (n) setS(n); } catch { toast.error(tr('Could not save your subject')); }
    if (thenQuiz) onPopQuiz(subject);
  };
  const quiz = () => (s?.subject && SUBJECTS.includes(s.subject) ? onPopQuiz(s.subject) : setPicking(true));

  return (
    <div className="max-w-2xl mx-auto px-4 pt-4 pb-8 space-y-5" data-testid="streak-screen">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="w-4 h-4" />{tr('Learn')}
      </button>
      {error && !s ? <p className="text-sm text-destructive">{error}</p>
        : !s ? <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
          : (
            <>
              <Hero s={s} />
              <button type="button" onClick={quiz} disabled={busy} data-testid="pop-quiz"
                className="w-full rounded-xl bg-primary text-primary-foreground py-3 font-semibold hover:opacity-90 disabled:opacity-60 inline-flex items-center justify-center gap-2">
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {s.today_done ? tr('Another pop quiz') : tr('Take today\'s pop quiz · 5 Qs')}
              </button>
              {picking && <SubjectPicker current={s.subject} onPick={(x) => choose(x, true)} onClose={() => setPicking(false)} />}

              {(s.freezes_max ?? 0) > 0 && (
                <Card>
                  <div className="flex items-center gap-3">
                    <Snowflake className="w-5 h-5 text-sky-500 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{tr('{p0} of {p1} streak freezes', { p0: s.freezes ?? 0, p1: s.freezes_max })}</p>
                      <p className="text-xs text-muted-foreground">{tr('You earn one every {p0} days. A freeze covers a missed day by itself.', { p0: s.freeze_every ?? 7 })}</p>
                    </div>
                    <div className="flex gap-1">
                      {Array.from({ length: s.freezes_max ?? 0 }, (_, i) => (
                        <span key={i} className={`h-2.5 w-2.5 rounded-full ${i < (s.freezes ?? 0) ? 'bg-sky-500' : 'bg-secondary'}`} />
                      ))}
                    </div>
                  </div>
                </Card>
              )}

              {s.reward && (
                <Card>
                  <div className="flex items-center gap-3">
                    <Trophy className="w-5 h-5 text-primary shrink-0" />
                    <div className="min-w-0">
                      <p className="font-medium">{s.reward.unlocked ? tr('{p0}-day reward unlocked', { p0: s.reward.goal }) : tr('{p0} days to your reward', { p0: s.reward.days_left })}</p>
                      <p className="text-xs text-muted-foreground">{tr('{p0} AI prompts an hour and {p1} tutor chats, yours to keep.', { p0: s.reward.ai_prompts_per_hour, p1: s.reward.tutor_threads })}</p>
                    </div>
                  </div>
                </Card>
              )}

              {social && <><Title>{tr('Friends')}</Title>
              <Card>
                {friends === null ? <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                  : friends.filter((f) => !f.is_you).length === 0 ? <p className="text-sm text-muted-foreground flex items-center gap-2"><Users className="w-4 h-4" />{tr('Follow friends to see their streaks here.')}</p>
                    : (
                      <ul className="divide-y divide-border">
                        {friends.map((f) => (
                          <li key={f.username} className="flex items-center gap-3 py-2">
                            {f.avatar_url ? <img src={f.avatar_url} alt="" className="w-8 h-8 rounded-full object-cover" />
                              : <span className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center text-xs font-semibold">{(f.fullname || f.username).charAt(0).toUpperCase()}</span>}
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold truncate">{f.is_you ? tr('You') : f.username}</p>
                              {f.today_done && <p className="text-xs text-muted-foreground">{tr('Done today')}</p>}
                            </div>
                            <span className="inline-flex items-center gap-1 text-sm font-semibold tabular-nums"><Flame className={`w-4 h-4 ${f.streak > 0 ? 'text-orange-500' : 'text-muted-foreground'}`} />{f.streak}</span>
                          </li>
                        ))}
                      </ul>
                    )}
              </Card></>}

              {s.milestones.length > 0 && (
                <>
                  <Title>{tr('Milestones')}</Title>
                  <div className="flex flex-wrap gap-2">
                    {s.milestones.map((m) => {
                      const hit = s.longest >= m;
                      return (
                        <span key={m} className={`rounded-full px-3 py-1 text-xs font-semibold tabular-nums ${hit ? 'bg-orange-500/15 text-orange-700 dark:text-orange-300' : m === s.next_milestone ? 'border border-primary text-primary' : 'bg-secondary text-muted-foreground'}`}>
                          {hit ? '🔥 ' : ''}{tr('{n} days', { n: m })}
                        </span>
                      );
                    })}
                  </div>
                </>
              )}

              <Title>{tr('Last six weeks')}</Title>
              <Calendar s={s} />

              <Title>{tr('Settings')}</Title>
              <Card>
                <button type="button" onClick={() => setPicking(true)} className="w-full flex items-center justify-between gap-3 text-left">
                  <div><p className="font-medium">{tr('Pop-quiz subject')}</p><p className="text-xs text-muted-foreground">{s.subject ?? tr('Not chosen yet')}</p></div>
                  <span className="text-sm text-primary">{tr('Change')}</span>
                </button>
              </Card>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {tr('Finish any exam with at least one answer to count the day: a pop quiz, practice, a mock or a community exam. Days follow your time zone. Miss a day and the streak starts over unless a streak freeze covers it (one every {p0} days, up to {p1}); the {p2}-day reward stays once you earn it.',
                  { p0: s.freeze_every ?? 7, p1: s.freezes_max ?? 2, p2: s.reward?.goal ?? 30 })}
              </p>
            </>
          )}
    </div>
  );
}

const timeLeft = (end?: string | null): string => {
  if (!end) return tr('before midnight');
  const ms = utc(end).getTime() - Date.now();
  if (ms <= 0) return tr('before midnight');
  const h = Math.floor(ms / 3.6e6), m = Math.floor((ms % 3.6e6) / 6e4);
  return h > 0 ? tr('{h} h {m} min left', { h, m }) : tr('{m} min left', { m });
};

function Hero({ s }: { s: StreakStatus }) {
  const frozen = (s.frozen_days?.length ?? 0) > 0 && !s.broken && s.current > 0 && !s.today_done;
  const [title, sub] = s.today_done ? [tr('You\'re on fire!'), tr('Today is done. Come back tomorrow to make it {p0}.', { p0: s.current + 1 })]
    : frozen ? [tr('A freeze saved your streak ❄️'), tr('Missed days were covered, so all {n} days are safe. Do today\'s quiz to keep going.', { n: s.current })]
      : s.at_risk ? [tr('Your streak is at risk'), tr('{p0}. One 5-question quiz keeps all {p1} days.', { p0: timeLeft(s.day_ends_at), p1: s.current })]
        : s.broken && s.lost > 0 ? [tr('Your {p0}-day streak ended', { p0: s.lost }), tr('Start again today. Your best is {p0} days.', { p0: s.longest })]
          : [tr('Light your flame'), tr('Finish one 5-question pop quiz a day to build a streak.')];
  const lit = s.current > 0;
  return (
    <div className="rounded-2xl border border-border bg-card p-5 flex items-center gap-5" data-testid="streak-hero">
      <div className="text-center shrink-0">
        <Flame className={`w-12 h-12 mx-auto ${lit ? 'text-orange-500' : 'text-muted-foreground'}`} fill={lit && s.today_done ? 'currentColor' : 'none'} />
        <p className="text-3xl font-extrabold tabular-nums leading-none mt-1">{s.current}</p>
        <p className="text-xs text-muted-foreground">{tr('day streak')}</p>
      </div>
      <div className="min-w-0">
        <h1 className="text-xl font-bold">{title}</h1>
        <p className="text-sm text-muted-foreground">{sub}</p>
        <p className="mt-2 text-xs text-muted-foreground">{tr('Best: {p0}', { p0: s.longest })}</p>
      </div>
    </div>
  );
}

/** Six weeks, Monday first, ending this week. Days are the user's local dates (YYYY-MM-DD). */
function Calendar({ s }: { s: StreakStatus }) {
  const done = new Set(s.days);
  const frozen = new Set(s.frozen_days ?? []);
  const [y, m, d] = s.today.split('-').map(Number);
  const today = new Date(Date.UTC(y, m - 1, d));
  const monday = new Date(today);
  monday.setUTCDate(today.getUTCDate() - ((today.getUTCDay() + 6) % 7) - 35);
  const cells = Array.from({ length: 42 }, (_, i) => { const x = new Date(monday); x.setUTCDate(monday.getUTCDate() + i); return x; });
  const iso = (x: Date) => x.toISOString().slice(0, 10);
  const wk = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2024, 0, 1 + i)).toLocaleDateString(uiLang(), { weekday: 'narrow', timeZone: 'UTC' }));
  return (
    <Card>
      <div className="grid grid-cols-7 gap-1.5 text-center" data-testid="streak-calendar">
        {wk.map((w, i) => <span key={i} className="text-[11px] text-muted-foreground">{w}</span>)}
        {cells.map((c) => {
          const k = iso(c);
          const future = c > today;
          const cls = done.has(k) ? 'bg-orange-500 text-white font-semibold' : frozen.has(k) ? 'bg-sky-500/20 text-sky-700 dark:text-sky-300' : future ? 'text-muted-foreground/40' : 'bg-secondary/60 text-muted-foreground';
          return (
            <span key={k} title={k} className={`aspect-square rounded-lg flex items-center justify-center text-xs tabular-nums ${cls} ${k === s.today ? 'ring-2 ring-primary' : ''}`}>
              {frozen.has(k) && !done.has(k) ? '❄' : c.getUTCDate()}
            </span>
          );
        })}
      </div>
    </Card>
  );
}

function SubjectPicker({ current, onPick, onClose }: { current?: string | null; onPick: (s: string) => void; onClose: () => void }) {
  return (
    <div className="rounded-2xl border border-primary bg-card p-4 space-y-3" data-testid="subject-picker">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold">{tr('Your pop-quiz subject')}</p>
          <p className="text-xs text-muted-foreground">{tr('Daily quizzes pick 5 questions from it. Change it any time.')}</p>
        </div>
        <button type="button" onClick={onClose} className="text-sm text-muted-foreground hover:text-foreground">{tr('Close')}</button>
      </div>
      <div className="flex flex-wrap gap-2">
        {SUBJECTS.map((x) => (
          <button key={x} type="button" onClick={() => onPick(x)}
            className={`rounded-full px-3 py-1.5 text-sm border ${x === current ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:border-primary'}`}>{x}</button>
        ))}
      </div>
    </div>
  );
}

const Card = ({ children }: { children: React.ReactNode }) => <div className="rounded-2xl border border-border bg-card p-4">{children}</div>;
const Title = ({ children }: { children: React.ReactNode }) => <h2 className="text-sm font-semibold text-muted-foreground pt-1">{children}</h2>;
