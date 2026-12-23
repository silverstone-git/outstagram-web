// Flashcards, saved equations and the streak without an account (lib/age.ts): all in localStorage, nothing sent, and
// leaveStudyOnly() clears it. Same boxes and gaps as the server's recall cards (src/repository/recall.py).
import { GUEST_DAYS, GUEST_EQUATIONS, GUEST_RESULTS, GUEST_SCHEDULE } from '../../lib/age';
import type { EquationCard, FavoriteEquation, RecallList } from './examApi';
import type { ExamResult } from './types';

export type Grade = 'again' | 'hard' | 'good';
const GAPS = [1, 3, 7, 14, 30]; // days until a card comes back, by the box it moved out of
const DAY = 86_400_000;
const KEEP_RESULTS = 20, KEEP_EQUATIONS = 300, KEEP_DAYS = 400;

function read<T>(key: string, fallback: T): T {
  try { return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? fallback; } catch { return fallback; }
}
/** False when the browser has no room for it. */
function write(key: string, v: unknown): boolean {
  try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch { return false; }
}

export interface SavedResult { at: number; max: number; result: ExamResult }
export const savedResults = (): SavedResult[] => read<SavedResult[]>(GUEST_RESULTS, []);
/** Newest first; drops old results until it fits. A question missed again comes back as a card straight away. */
export function saveResult(s: SavedResult): SavedResult[] {
  const wrong = new Set(s.result.answers.filter((a) => !a.isCorrect).map((a) => a.questionId));
  write(GUEST_SCHEDULE, Object.fromEntries(Object.entries(schedule()).filter(([id]) => !wrong.has(id))));
  markStudied();
  let list = [s, ...savedResults()].slice(0, KEEP_RESULTS);
  while (list.length && !write(GUEST_RESULTS, list)) list = list.slice(0, -1);
  return list;
}
export function clearResults(): void { for (const k of [GUEST_RESULTS, GUEST_SCHEDULE]) localStorage.removeItem(k); }

interface Slot { box: number; due: number }
/** Question id -> its box and when it is due. A missed question that isn't here is due now. */
export const schedule = (): Record<string, Slot> => read<Record<string, Slot>>(GUEST_SCHEDULE, {});
export const isLearnt = (box: number): boolean => box >= GAPS.length;

function next(box: number, g: Grade, now = Date.now()): Slot {
  if (g === 'again') return { box: 0, due: now };
  if (g === 'hard') return { box, due: now + Math.max(1, Math.floor(GAPS[Math.min(box, GAPS.length - 1)] / 2)) * DAY };
  return { box: Math.min(box + 1, GAPS.length), due: now + GAPS[Math.min(box, GAPS.length - 1)] * DAY };
}
export function gradeQuestion(id: string, g: Grade): void {
  const s = schedule();
  if (!write(GUEST_SCHEDULE, { ...s, [id]: next(s[id]?.box ?? 0, g) })) throw new Error('storage full');
  markStudied();
}

interface SavedEquation { id: number; latex: string; display: boolean; box: number; due: number }
const equations = (): SavedEquation[] => read<SavedEquation[]>(GUEST_EQUATIONS, []);
const favorite = (e: SavedEquation): FavoriteEquation =>
  ({ id: e.id, latex: e.latex, display: e.display, datetime_created: new Date(e.id).toISOString() });
export const favorites = (): FavoriteEquation[] => equations().map(favorite);
export function addFavorite(latex: string, display: boolean): FavoriteEquation {
  const all = equations();
  const old = all.find((e) => e.latex.trim() === latex.trim());
  if (old) return favorite(old);
  const e = { id: Math.max(Date.now(), ...all.map((x) => x.id + 1)), latex, display, box: 0, due: Date.now() };
  if (!write(GUEST_EQUATIONS, [e, ...all].slice(0, KEEP_EQUATIONS))) throw new Error('storage full');
  return favorite(e);
}
export function deleteFavorite(id: number): void { write(GUEST_EQUATIONS, equations().filter((e) => e.id !== id)); }
export function equationCards(): RecallList<EquationCard> {
  const cards = equations().map((e): EquationCard => ({
    id: e.id, box: e.box, due_at: new Date(e.due).toISOString(), learnt: isLearnt(e.box), lapses: 0, latex: e.latex,
    data: { latex: e.latex, source: 'saved' },
  }));
  return { total: cards.length, due: cards.filter((c) => !c.learnt && Date.parse(c.due_at) <= Date.now()).length,
    learnt: cards.filter((c) => c.learnt).length, cards };
}
export function gradeEquation(id: number, g: Grade): void {
  if (!write(GUEST_EQUATIONS, equations().map((e) => (e.id === id ? { ...e, ...next(e.box, g) } : e)))) throw new Error('storage full');
  markStudied();
}

const dayKey = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Finishing a test or reviewing a card counts as studying that day. */
function markStudied(): void {
  const days = read<string[]>(GUEST_DAYS, []), today = dayKey(new Date());
  if (!days.includes(today)) write(GUEST_DAYS, [...days, today].slice(-KEEP_DAYS));
}
/** Days in a row, up to today; yesterday still counts until today is over. */
export function streak(now = new Date()): { days: number; today: boolean } {
  const done = new Set(read<string[]>(GUEST_DAYS, []));
  const at = (back: number) => dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - back));
  const today = done.has(at(0));
  let days = 0;
  while (done.has(at(days + (today ? 0 : 1)))) days++;
  return { days, today };
}
