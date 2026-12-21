// App-parity endpoints for the web (streak, tutor answers, weekly recap, question recall cards).
// Shapes follow the server (outstagram-server main.py) and the app's models (outstagram_mobile lib/features/streak,
// tutor/tutor_answers.dart, podcast/podcast_models.dart).
import { API_BASE_URL, OutstagramAPI } from '../../services/api';
import { fetchWithHandling, handleResponse } from '../../services/handle-response';
import type { PurpleStatus } from '../exams/planApi';

const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return undefined; } };
const headers = () => ({ ...OutstagramAPI.getAuthHeaders(), ...(tz() ? { 'X-Timezone': tz()! } : {}) });

/** GET /me/streak. Days are YYYY-MM-DD in the user's time zone (sent as X-Timezone). */
export interface StreakStatus {
  current: number; longest: number; today_done: boolean; at_risk: boolean; broken: boolean; lost: number;
  today: string; day_ends_at?: string | null; subject?: string | null; days: string[];
  milestones: number[]; next_milestone?: number | null; prev_milestone: number;
  reward?: { goal: number; unlocked: boolean; days_left: number; ai_prompts_per_hour: number; tutor_threads: number };
  frozen_days?: string[]; freezes?: number; freezes_max?: number; freeze_every?: number; freezes_used?: number;
  purple?: PurpleStatus | null;
}
export interface FriendStreak { username: string; fullname: string; streak: number; today_done: boolean; is_you: boolean; avatar_url?: string | null }

/** GET /me/tutor-answers: answers from the last 3 days, newest first. */
export interface TutorAnswer { id: number; attempt_id: string; question_id: string; exam_title: string; question: string; preview: string; at: string }

/** Mistake Podcast script (server podcast.py, app podcast_models.dart). `text` is for speech (maths in words);
 *  `show` is what a screen renders (original Markdown + LaTeX). */
export interface QuestionShow { n?: number; qtype?: string; stem?: string; picked?: string[]; picked_value?: string | null; right?: string[]; misconception?: string | null; explanation?: string; equations?: { name?: string; latex: string }[] }
export interface PodcastPart { kind?: string; text: string; question_id?: string; show?: QuestionShow }
export interface PodcastSegment { kind: 'intro' | 'topic' | 'outro' | string; text: string; topic?: string; parts?: PodcastPart[] }
export interface PodcastScript { title?: string; lang?: string; voice_locale?: string; est_seconds?: number; questions?: number; segments: PodcastSegment[] }
export interface PodcastInfo { id: string; status: string; model?: string; lang?: string; week_start?: string; title?: string; est_seconds?: number; created_at?: string; script?: PodcastScript }

/** A question recall card (Leitner box 0-4, 5 = learnt). `ref` is the question id. */
export interface QuestionCard { id: number; kind: 'question'; ref: string; box: number; due_at: string; learnt: boolean; lapses: number }

/** Thrown for the 409 the weekly recap answers before there is enough to talk about. */
export class RecapNotReady extends Error {
  code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}

async function json<T>(path: string, init?: RequestInit): Promise<T | null> {
  const r = await fetchWithHandling(`${API_BASE_URL}${path}`, { ...init, headers: { ...headers(), ...(init?.headers ?? {}) } });
  return handleResponse<T>(r);
}

export const MeAPI = {
  streak: () => json<StreakStatus>('/me/streak'),
  friends: async () => (await json<FriendStreak[]>('/me/streak/friends')) ?? [],
  setSubject: (subject: string) => json<StreakStatus>('/me/streak', { method: 'PUT', body: JSON.stringify({ subject }) }),

  tutorAnswers: async () => (await json<TutorAnswer[]>('/me/tutor-answers')) ?? [],

  podcasts: async () => (await json<{ podcasts: PodcastInfo[] }>('/me/podcasts'))?.podcasts ?? [],
  podcast: (id: string) => json<PodcastInfo>(`/me/podcasts/${encodeURIComponent(id)}`),
  /** This week's recap, built on first open. 409 {code: cold_start | nothing_to_review} -> RecapNotReady. */
  async weeklyRecap(refresh = false): Promise<PodcastInfo> {
    const r = await fetchWithHandling(`${API_BASE_URL}/me/podcasts/weekly`, { method: 'POST', headers: headers(), body: JSON.stringify({ refresh }) });
    if (r.status === 409) {
      const d = await r.json().catch(() => ({}));
      const detail = (d?.detail ?? d) as { code?: string; message?: string } | string;
      const code = typeof detail === 'string' ? 'not_ready' : detail.code ?? 'not_ready';
      throw new RecapNotReady(code, typeof detail === 'string' ? detail : detail.message ?? '');
    }
    const p = await handleResponse<PodcastInfo>(r);
    if (!p) throw new Error('No recap');
    return p;
  },

  async questionCards(): Promise<{ total: number; due: number; learnt: number; cards: QuestionCard[] }> {
    return (await json<{ total: number; due: number; learnt: number; cards: QuestionCard[] }>('/me/recall?kind=question&limit=2000'))
      ?? { total: 0, due: 0, learnt: 0, cards: [] };
  },
  /** Grade by card id, or by question id (the server creates the card if it didn't have it). */
  gradeQuestion: (g: 'again' | 'hard' | 'good', card: { card_id?: number; question_id?: string }) =>
    json('/me/recall/grade', { method: 'POST', body: JSON.stringify({ grade: g, ...card }) }),
};

/** Server timestamps are naive UTC (no Z). */
export const utc = (s: string) => new Date(s + (/[zZ]|[+-]\d\d:\d\d$/.test(s) ? '' : 'Z'));
