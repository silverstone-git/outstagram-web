import { API_BASE_URL, OutstagramAPI } from '../../services/api';
import { fetchWithHandling, handleResponse } from '../../services/handle-response';
import { PRESETS } from './engine';
import type { StartRequest } from './ExamsHome';

/** A study plan (scheduled exam) made in the app. Server: outstagram-server src/repository/schedules.py. */
export interface PlanDay { day: string; status: 'purple' | 'done' | 'frozen' | 'delayed'; questions: number }
export interface StudyPlan {
  id: number; title: string; active: boolean; summary: string; next_day: string | null; today_scheduled: boolean;
  today: { status: string; questions: number } | null; history: PlanDay[];
  exam: { kind: string; ref?: string; title?: string; count?: number; minutes?: number };
}
export interface PurpleStatus { current: number; longest: number; min_questions: number; scheduled_today: boolean; today_questions: number; today_purple: boolean; has_schedules: boolean }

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
  async remove(id: number): Promise<void> {
    const r = await fetchWithHandling(`${API_BASE_URL}/me/schedules/${id}`, { method: 'DELETE', headers: headers() });
    await handleResponse(r);
  },
};

/** What a plan starts on the web; null = only the app can run it (school groups, admin mocks, saved papers). */
export function planStart(e: StudyPlan['exam']): StartRequest | null {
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
    default: return null;
  }
}

