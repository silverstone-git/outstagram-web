import { API_BASE_URL, OutstagramAPI } from '../../services/api';
import { fetchWithHandling, handleResponse } from '../../services/handle-response';
import { PRESETS } from './engine';
import type { StartRequest } from './ExamsHome';

/** A study plan (scheduled exam) made in the app. Server: outstagram-server src/repository/schedules.py. */
export interface PlanDay { day: string; status: 'purple' | 'done' | 'frozen' | 'delayed'; questions: number }
export interface StudyPlan {
  id: number; title: string; active: boolean; summary: string; next_day: string | null; today_scheduled: boolean;
  today: { status: string; questions: number } | null; history: PlanDay[];
  exam: PlanExam;
  /** Several exams per plan (server 2026-12-14); `days` = the weekdays (0 = Mon) that exam runs on. */
  exams?: PlanExam[]; today_exams?: PlanExam[]; weekdays?: number[];
  time?: string; offline?: boolean; post_missed?: boolean;
}
export interface PlanExam { kind: string; ref?: string; title?: string; count?: number; minutes?: number; days?: number[] }

/** Every exam of a plan (older servers only send `exam`). */
export const planExams = (s: StudyPlan): PlanExam[] => (s.exams?.length ? s.exams : [s.exam]);
export const isToday = (s: StudyPlan, e: PlanExam): boolean =>
  s.today_exams ? s.today_exams.some((t) => t.kind === e.kind && (t.ref ?? '') === (e.ref ?? '')) : s.today_scheduled;
export interface PurpleStatus { current: number; longest: number; min_questions: number; scheduled_today: boolean; today_questions: number; today_purple: boolean; has_schedules: boolean }

export interface PlanBody {
  title: string; exams: PlanExam[]; exam: PlanExam; weekdays: number[]; time: string;
  offline: boolean; post_missed: boolean; announce?: boolean;
}

const auth = () => OutstagramAPI.getAuthHeaders();
const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return undefined; } };
const headers = () => ({ ...auth(), ...(tz() ? { 'X-Timezone': tz()! } : {}) });

export const PlanAPI = {
  async list(): Promise<{ schedules: StudyPlan[]; purple: PurpleStatus | null }> {
    const r = await fetchWithHandling(`${API_BASE_URL}/me/schedules`, { headers: headers() });
    return (await handleResponse<{ schedules: StudyPlan[]; purple: PurpleStatus | null }>(r)) ?? { schedules: [], purple: null };
  },
  async setActive(id: number, active: boolean): Promise<void> {
    const r = await fetchWithHandling(`${API_BASE_URL}/me/schedules/${id}`, { method: 'PUT', headers: headers(), body: JSON.stringify({ active }) });
    await handleResponse(r);
  },
  /** POST /me/schedules (body: the app's PlanEditor shape, see PlanEditor.tsx). */
  async create(body: PlanBody): Promise<void> {
    const r = await fetchWithHandling(`${API_BASE_URL}/me/schedules`, { method: 'POST', headers: headers(), body: JSON.stringify(body) });
    await handleResponse(r);
  },
  async update(id: number, body: PlanBody): Promise<void> {
    const r = await fetchWithHandling(`${API_BASE_URL}/me/schedules/${id}`, { method: 'PUT', headers: headers(), body: JSON.stringify(body) });
    await handleResponse(r);
  },
  async remove(id: number): Promise<void> {
    const r = await fetchWithHandling(`${API_BASE_URL}/me/schedules/${id}`, { method: 'DELETE', headers: headers() });
    await handleResponse(r);
  },
};

/** What a plan starts on the web; null = only the app can run it (saved papers, custom exams). */
export function planStart(e: PlanExam): StartRequest | null {
  const ref = e.ref ?? '';
  switch (e.kind) {
    case 'subject': return { kind: 'practice', subject: ref };
    case 'preset': {
      const p = PRESETS.find((x) => x.id.toLowerCase() === ref.toLowerCase());
      return p ? { kind: 'preset', id: p.id } : null;
    }
    case 'pyq': return { kind: 'pyq', paperId: ref };
    case 'community': return { kind: 'community', examId: ref };
    case 'review': return { kind: 'review' };
    case 'group': return ref ? { kind: 'group', group: ref, title: e.title ?? ref } : null;
    case 'server_preset': return ref ? { kind: 'server-preset', preset: { preset_id: ref, name: e.title ?? ref, group: '' } } : null;
    default: return null;
  }
}

