// Study timer (Pomodoro) on the web. Same rules as the app (outstagram_mobile lib/features/focus/focus_timer.dart):
// focus blocks with short breaks, a long break every `longEvery` blocks, and a longer break of any length with a
// label. The browser runs the timer; finished blocks go to POST /me/focus. It keeps running while you use the rest of
// the site, and the state is saved on every change, so a reload picks up where it was.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { API_BASE_URL, OutstagramAPI } from '../../services/api';
import { fetchWithHandling, handleResponse } from '../../services/handle-response';
import { tr } from '../../lib/tr';
import { studyOnly } from '../../lib/age';

export type FocusKind = 'focus' | 'short' | 'long' | 'custom';
export interface FocusSettings { focus: number; short: number; long: number; longEvery: number }
/** Idle = kind null; paused = endsAt null with leftMs set. `id` is the block's client_id, so two open tabs log it once. */
export interface FocusState {
  kind: FocusKind | null; minutes: number; startedAt: number; endsAt: number | null; leftMs: number;
  label: string | null; done: number; next: FocusKind; id: string;
}
export interface Finished { kind: FocusKind; next: FocusKind }

export interface DayStat { day: string; focus_minutes: number; break_minutes: number; sessions: number }
export interface FocusStats { days: DayStat[]; today: Omit<DayStat, 'day'>; week: { focus_minutes: number; sessions: number }; streak_days: number; private: boolean }
export interface BoardRow { rank: number; username: string; fullname: string; avatar_url?: string | null; is_you: boolean; focus_minutes?: number; sessions?: number; stars?: number; done?: number }
export interface Board { rows: BoardRow[]; you: BoardRow | null; private: boolean; lessons?: number }
interface Block { client_id: string; kind: 'focus' | 'break'; minutes: number; started_at: string; label?: string }

const STATE = 'focus_timer_v1', SETTINGS = 'focus_settings_v1', QUEUE = 'focus_queue_v1';
const DEFAULTS: FocusSettings = { focus: 25, short: 5, long: 15, longEvery: 4 };
export const LIMITS: Record<keyof FocusSettings, [number, number]> = { focus: [5, 120], short: [1, 30], long: [5, 60], longEvery: [2, 8] };
const IDLE: FocusState = { kind: null, minutes: 0, startedAt: 0, endsAt: null, leftMs: 0, label: null, done: 0, next: 'focus', id: '' };

function read<T>(key: string, fallback: T): T {
  try { const v = JSON.parse(localStorage.getItem(key) ?? 'null'); return v ?? fallback; } catch { return fallback; }
}
function write(key: string, v: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage full or blocked: the timer still runs */ }
}
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
const clamp = (v: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, Math.round(v) || lo));

let state: FocusState = { ...IDLE, ...read<Partial<FocusState>>(STATE, {}) };
let settings: FocusSettings = { ...DEFAULTS, ...read<Partial<FocusSettings>>(SETTINGS, {}) };
let finished: Finished | null = null;
let ticker: number | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

export const useFocus = () => useSyncExternalStore(subscribe, () => state);
export const useFocusSettings = () => useSyncExternalStore(subscribe, () => settings);
export const useFinished = () => useSyncExternalStore(subscribe, () => finished);
/** Repaints twice a second while a block runs. */
export function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!running) return;
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [running]);
  return now;
}

export const minutesFor = (k: FocusKind, s: FocusSettings) => (k === 'focus' ? s.focus : k === 'short' ? s.short : s.long);
export const remaining = (s: FocusState, now: number) => (!s.kind ? 0 : s.endsAt === null ? s.leftMs : Math.max(0, s.endsAt - now));
export const nextAfter = (k: FocusKind, done: number, s: FocusSettings): FocusKind =>
  (k !== 'focus' ? 'focus' : done > 0 && done % s.longEvery === 0 ? 'long' : 'short');
/** Minutes really spent: planned minus what is left, so pauses don't count. */
export const workedMinutes = (s: FocusState, now: number) => Math.min(s.minutes, Math.max(0, Math.round((s.minutes * 60000 - remaining(s, now)) / 60000)));

export const kindTitle = (k: FocusKind, label?: string | null) =>
  (k === 'focus' ? tr('Focus') : k === 'short' ? tr('Short break') : k === 'long' ? tr('Long break') : label ? tr('Break: {label}', { label }) : tr('Longer break'));
export const mmss = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
export const fmtMinutes = (m: number) => (m < 60 ? tr('{m} min', { m }) : m % 60 === 0 ? tr('{h} h', { h: m / 60 }) : tr('{h} h {m} min', { h: Math.floor(m / 60), m: String(m % 60).padStart(2, '0') }));

function set(next: FocusState) {
  state = next;
  write(STATE, state);
  window.clearInterval(ticker);
  if (state.kind && state.endsAt !== null) ticker = window.setInterval(check, 1000);
  emit();
}

function check() {
  if (state.kind && state.endsAt !== null && state.endsAt <= Date.now()) finish(state.minutes, true);
}

function finish(minutes: number, rang: boolean) {
  const s = state;
  if (!s.kind) return;
  const late = s.endsAt !== null && Date.now() - s.endsAt > 60000; // ended while the page was closed: no sound now
  const done = s.kind === 'focus' && rang ? s.done + 1 : s.done;
  const next = rang ? nextAfter(s.kind, done, settings) : 'focus';
  if (rang) finished = { kind: s.kind, next };
  set({ ...IDLE, done, next });
  if (minutes >= 1 && !studyOnly()) {
    write(QUEUE, [...read<Block[]>(QUEUE, []), {
      client_id: s.id || newId(), kind: s.kind === 'focus' ? 'focus' : 'break', minutes,
      started_at: new Date(s.startedAt).toISOString(), ...(s.label ? { label: s.label } : {}),
    } satisfies Block].slice(-200));
    void focusTimer.sync();
  }
  if (rang && !late) ring(s.kind);
}

// --- the alarm: three soft beeps, plus a browser notification when the page is in the background ---
let audio: AudioContext | null = null;
/** Browsers only allow sound after a click, so Start opens the audio. */
function unlockAudio() {
  try { audio ??= new AudioContext(); if (audio.state === 'suspended') void audio.resume(); } catch { audio = null; }
}
function ring(k: FocusKind) {
  if (audio) {
    for (let i = 0; i < 3; i++) {
      const at = audio.currentTime + i * 0.45, osc = audio.createOscillator(), gain = audio.createGain();
      osc.frequency.value = k === 'focus' ? 880 : 660;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.25, at + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.35);
      osc.connect(gain).connect(audio.destination);
      osc.start(at); osc.stop(at + 0.4);
    }
  }
  if (document.hidden && canNotify() === 'granted') {
    try {
      const n = new Notification(k === 'focus' ? tr('Focus block done') : tr('Break is over'),
        { body: k === 'focus' ? tr('Nice work. Time for a break.') : tr('Back to it: start your next focus block.'), tag: 'focus-timer' });
      n.onclick = () => { window.focus(); n.close(); };
    } catch { /* some phones only allow notifications from a service worker */ }
  }
}
export const canNotify = (): NotificationPermission | 'none' => (typeof Notification === 'undefined' ? 'none' : Notification.permission);
export const askNotify = async () => { if (canNotify() === 'default') await Notification.requestPermission(); emit(); };

// --- server ---
async function json<T>(path: string, init?: RequestInit): Promise<T | null> {
  const r = await fetchWithHandling(`${API_BASE_URL}${path}`, { ...init, headers: { ...OutstagramAPI.getAuthHeaders(), ...(init?.headers ?? {}) } });
  return handleResponse<T>(r);
}
export const FocusAPI = {
  stats: () => json<FocusStats>('/me/focus?days=7'),
  board: (which: 'focus' | 'path', scope: 'following' | 'everyone') => json<Board>(`/leaderboard/${which}?scope=${scope}`),
};
let syncing = false;

export const focusTimer = {
  start(kind: FocusKind, minutes?: number, label?: string) {
    if (state.kind) focusTimer.stop();
    unlockAudio();
    finished = null;
    const m = minutes ?? minutesFor(kind, settings), now = Date.now();
    set({ ...state, kind, minutes: m, startedAt: now, endsAt: now + m * 60000, leftMs: 0, label: kind === 'custom' ? label?.trim() || null : null, id: newId() });
  },
  pause() { if (state.kind && state.endsAt !== null) set({ ...state, leftMs: remaining(state, Date.now()), endsAt: null }); },
  resume() { if (state.kind && state.endsAt === null) { unlockAudio(); set({ ...state, endsAt: Date.now() + state.leftMs, leftMs: 0 }); } },
  /** Stops early; the minutes spent so far still count (if at least one). */
  stop() { finish(workedMinutes(state, Date.now()), false); },
  skipBreak() { set({ ...IDLE, done: state.done, next: 'focus' }); },
  dismiss() { finished = null; emit(); },
  saveSettings(s: FocusSettings) {
    settings = { focus: clamp(s.focus, LIMITS.focus), short: clamp(s.short, LIMITS.short), long: clamp(s.long, LIMITS.long), longEvery: clamp(s.longEvery, LIMITS.longEvery) };
    write(SETTINGS, settings);
    emit();
  },
  /** Uploads finished blocks. A failure keeps them for the next try; client_id makes repeats safe. */
  async sync(): Promise<void> {
    const q = read<Block[]>(QUEUE, []);
    if (syncing || !q.length) return;
    syncing = true;
    try {
      const batch = q.slice(0, 50);
      if (await json('/me/focus', { method: 'POST', body: JSON.stringify({ sessions: batch }) })) {
        const sent = new Set(batch.map((b) => b.client_id));
        write(QUEUE, read<Block[]>(QUEUE, []).filter((b) => !sent.has(b.client_id)));
        window.dispatchEvent(new Event('focuslogged'));
      }
    } catch { /* offline: kept */ } finally { syncing = false; }
  },
  /** Sign-out on a shared computer: the next person must not inherit this timer. */
  reset() { finished = null; try { localStorage.removeItem(QUEUE); } catch { /* */ } set(IDLE); },
};

window.addEventListener('storage', (e) => { // another tab changed the timer
  if (e.key === STATE) set({ ...IDLE, ...read<Partial<FocusState>>(STATE, {}) });
  if (e.key === SETTINGS) { settings = { ...DEFAULTS, ...read<Partial<FocusSettings>>(SETTINGS, {}) }; emit(); }
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
if (state.kind && state.endsAt !== null) { ticker = window.setInterval(check, 1000); }
