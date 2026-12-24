import { API_BASE_URL, OutstagramAPI } from '../../services/api';
import { fetchWithHandling, handleResponse } from '../../services/handle-response';
import type { ExamConfig, ExamResult, ServerExam } from './types';
import { normalizeExamConfig } from './engine';
import { paywallFrom } from '../billing/billing';
import { tr } from '../../lib/tr';
import { toast } from 'sonner';
import { studyOnly } from '../../lib/age';
import * as device from './deviceStudy';

export interface AttemptSummary {
  attempt_id: string;
  exam_id: string | null;
  exam_title: string;
  score: number;
  max_score: number;
  accuracy: number;
  total_questions: number;
  total_time_seconds: number;
  datetime_taken: string;
}
export interface Attempt extends AttemptSummary {
  result: ExamResult;
  /** Question ids the student asked the AI tutor about (review badge). */
  tutor_questions?: string[];
}
/** Learning path (GET /me/path, server src/repository/learning_path.py). */
export interface PathLesson {
  kind: 'lesson'; topic_id: number; slug: string; title: string; questions: number; has_notes: boolean;
  answered: number; correct: number; accuracy: number | null; stars: number; state: 'done' | 'current' | 'upcoming';
}
export interface PathCheckpoint { kind: 'checkpoint'; topic_ids: number[]; title: string; covers: string[]; state: 'done' | 'upcoming' }
export type PathNode = PathLesson | PathCheckpoint;
export interface PathUnit { group: string; title: string; nodes: PathNode[]; stars: number; max_stars: number; done: number; lessons: number; current: boolean }
export interface LearningPathData {
  track: string; units: PathUnit[]; next: { group: string; topic_id: number; title: string } | null;
  today: { answered: number; lessons: number };
  totals: { stars?: number; max_stars?: number; done?: number; lessons?: number };
}

/** A real past paper (PYQ mode). key_source "unofficial" = answers from a coaching compilation. */
export interface PyqPaper {
  id: string; exam: string; exam_name: string; year: number; session?: string | null; title: string;
  publisher: 'official' | 'coaching'; key_source: 'official' | 'unofficial' | 'mixed' | 'none';
  n_questions: number; duration_minutes: number;
}
/** mistakes_due: due question recall cards (Daily Review 2.0, GET /me/recall?due=true&kind=question), formulas_due:
 *  due equation cards (Phase 3); 0 when that call failed. */
export interface ReviewStatus { tracked: number; due: number; next_due_at: string | null; mistakes_due?: number; formulas_due?: number }
/** Daily Review 2.0 Phase 3: a formula to recall (from a missed question's key_equations, or a saved equation). */
export interface EquationCard {
  id: number; box: number; due_at: string; learnt: boolean; lapses: number; latex: string;
  data?: { latex: string; name?: string | null; when?: string | null; source?: 'mistake' | 'saved' };
}
export interface RecallList<T> { total: number; due: number; learnt: number; cards: T[] }
export interface MisconceptionReport {
  days: number;
  answered: number;
  misconceptions: { id: string; count: number; label: string }[];
  weakest_topics: { topic: string; correct: number; attempted: number; accuracy: number }[];
}
export interface Citation { n?: number; doc?: string; section?: string; path?: string[]; url?: string; preview?: string }
export interface ChatMessage { id?: number | null; role: 'user' | 'assistant'; content: string; citations?: Citation[] | null; datetime_sent: string; model?: string | null }
/** Contributor: `unlimited` true, limit/remaining null. */
export interface Quota { limit: number | null; used: number; remaining: number | null; unlimited?: boolean; window_seconds: number; resets_at: string | null; plan?: 'free' | 'pro' | 'contributor'; byok?: boolean }

export const quotaOut = (q: Quota | null) => q !== null && !q.unlimited && (q.remaining ?? 0) <= 0;
/** "7/10" or "∞". */
export const quotaShort = (q: Quota) => (q.unlimited ? '∞' : `${q.remaining}/${q.limit}`);
export interface Skill { skill: string; title: string; documents: number }
export interface ChatThread {
  attempt_id: string; question_id: string; exam_title: string; question: string; topic?: string | null;
  messages: number; bytes: number; last_at: string; last_preview: string;
}
export interface ThreadUsage { threads: number; bytes: number; max_threads: number; max_bytes: number; plan: 'free' | 'pro' }
export interface FavoriteEquation {
  id: number; latex: string; display: boolean; skill?: string | null; context?: string | null;
  attempt_id?: string | null; question_id?: string | null; datetime_created: string;
  /** Where it was saved from: a tutor reply, the question / an option / the explanation of an exam review, or a post. */
  message_id?: number | null; post_id?: string | null; source?: 'tutor' | 'explanation' | 'question' | 'option' | 'post' | null;
}
export type Effort = 'auto' | 'low' | 'medium' | 'high';
export interface ByokConfig { api_type: 'openai' | 'anthropic' | 'gemini'; base_url?: string | null; api_key: string; model: string; label?: string | null }
export interface ByokProvider { id: string; api_type: ByokConfig['api_type']; label: string; base_url: string; models_hint: string }
export interface AIOptions {
  plan: 'free' | 'pro' | 'contributor'; allowed: boolean;
  models: { id: string; label: string; plan: 'pro' | 'contributor'; available: boolean }[];
  efforts: Effort[];
  byok: { allowed: boolean; providers: ByokProvider[]; per_hour: number; note: string };
  context: { passages: number; chars: number; history_turns: number };
  upgrade: { code: string; message: string } | null;
}
export interface AnswerCheck {
  steps: { point: string; marks: number; got: number; why: string }[];
  score: number; out_of: number; feedback: string; unreadable: string | null; quota?: Quota;
}
/** Per-request tutor choices (Pro/Contributor). */
export interface ChatChoice { model?: string | null; effort?: Effort | null; byok?: ByokConfig | null }
export interface StreamHandlers {
  onStatus?: (text: string) => void;
  onMeta?: (meta: { citations: Citation[]; skills: string[]; model?: string | null; effort?: Effort; byok?: boolean }) => void;
  onDelta: (text: string) => void;
}

/** A limit was hit; the paywall sheet has already been opened when `upgrade` is true. */
export class LimitError extends Error {
  code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}

export class QuotaError extends Error {
  quota: Quota | null;
  constructor(quota: Quota | null, message: string) {
    super(message);
    this.quota = quota;
  }
}

const auth = () => OutstagramAPI.getAuthHeaders();

export interface ServerPreset { preset_id: string; name: string; description?: string; group: string; duration_minutes?: number }

const postAttempt = async (body: string) => handleResponse<AttemptSummary>(
  await fetchWithHandling(`${API_BASE_URL}/exam-attempts`, { method: 'POST', headers: auth(), body }));

// Results finished without internet wait in this browser, for the account that took the test, and are sent later.
const UNSENT = 'unsent_attempts';
type Unsent = { user: number; body: string };
export class KeptForLater extends Error {}
const me = (): number | null => { try { return JSON.parse(localStorage.getItem('outstagram_user') ?? 'null')?.user_id ?? null; } catch { return null; } };
const unsent = (): Unsent[] => { try { return JSON.parse(localStorage.getItem(UNSENT) ?? '[]'); } catch { return []; } };
const putUnsent = (l: Unsent[]) => { if (l.length) localStorage.setItem(UNSENT, JSON.stringify(l)); else localStorage.removeItem(UNSENT); };
function keepUnsent(body: string): boolean {
  const user = me();
  if (user == null) return false;
  try { putUnsent([...unsent(), { user, body }]); return true; } catch { return false; /* storage full */ }
}
let sending: Promise<number> | null = null;
/** Send the waiting results of the signed-in account; how many arrived. The client_id inside makes a repeat harmless. */
export function sendUnsent(): Promise<number> {
  return (sending ??= (async () => {
    let sent = 0;
    for (const x of unsent().filter((u) => u.user === me())) {
      try { await postAttempt(x.body); sent += 1; } catch { break; /* still no internet, or the server is busy: next time */ }
      putUnsent(unsent().filter((u) => u.body !== x.body));
    }
    return sent;
  })().finally(() => { sending = null; }));
}

export const ExamAPI = {
  async communityExams(page = 1): Promise<ServerExam[]> {
    const r = await fetchWithHandling(`${API_BASE_URL}/pariksha?page=${page}`);
    return (await handleResponse<ServerExam[]>(r)) ?? [];
  },

  async pyqPapers(): Promise<PyqPaper[]> {
    const r = await fetchWithHandling(`${API_BASE_URL}/pyq/papers`);
    return (await handleResponse<PyqPaper[]>(r)) ?? [];
  },

  async pyqPaper(paperId: string): Promise<ExamConfig> {
    const r = await fetchWithHandling(`${API_BASE_URL}/pyq/papers/${encodeURIComponent(paperId)}?written=1`);
    const d = await handleResponse<{ paper: PyqPaper; config: ExamConfig }>(r);
    if (!d) throw new Error(tr('Paper not found'));
    return normalizeExamConfig(d.config);
  },

  async communityExam(examId: string): Promise<ExamConfig> {
    const r = await fetchWithHandling(`${API_BASE_URL}/pariksha/${examId}`);
    const d = await handleResponse<{ exam_title: string; exam_json_str: string; sections?: ExamConfig['sections'] }>(r);
    if (!d) throw new Error(tr('Exam not found'));
    if (d.sections && d.sections.length) {
      // Sectioned exams keep their settings (timer, shuffling) in exam_json_str.
      let settings: ExamConfig['settings'];
      try { const j = JSON.parse(d.exam_json_str || 'null'); if (j && !Array.isArray(j) && j.settings) settings = j.settings; } catch { /* legacy text */ }
      return normalizeExamConfig({ name: d.exam_title, sections: d.sections, ...(settings ? { settings } : {}) });
    }
    const parsed = JSON.parse(d.exam_json_str);
    const cfg: ExamConfig = Array.isArray(parsed) ? { name: d.exam_title, questions: parsed } : { name: d.exam_title, ...parsed };
    return normalizeExamConfig(cfg);
  },

  /** One client_id per finished exam: the server stores the attempt under it, so the retry after a
   *  dropped connection returns the saved attempt instead of a duplicate (outstagram#56). */
  async saveAttempt(examId: string | null, result: ExamResult, maxScore: number): Promise<AttemptSummary | null> {
    const body = JSON.stringify({
      exam_id: examId, exam_title: result.examName, score: result.score, max_score: maxScore,
      accuracy: result.accuracy, total_questions: result.totalQuestions,
      total_time_seconds: Math.round(result.totalTimeTaken),
      result: { ...result, originalConfig: undefined }, // the config duplicates the questions
      client_id: crypto.randomUUID(),
    });
    try {
      return await postAttempt(body);
    } catch (e) {
      if (!(e instanceof TypeError)) throw e; // only a network failure is worth one more try
      await new Promise((ok) => setTimeout(ok, 2000));
      try {
        return await postAttempt(body);
      } catch (again) {
        if (again instanceof TypeError && keepUnsent(body)) throw new KeptForLater();
        throw again;
      }
    }
  },

  /** Quick practice from a whole topic group (`neet_ug_biology`): no negative marking. */
  async groupPractice(group: string, title: string, count = 10, minutes = 15): Promise<ExamConfig> {
    const r = await fetchWithHandling(`${API_BASE_URL}/api/question_bank/group_sample?group=${encodeURIComponent(group)}&count=${count}`);
    const qs = (await handleResponse<ExamConfig['questions']>(r)) ?? [];
    if (!qs.length) throw new Error(tr('Questions for {p0} are still being added. Check back soon!', { p0: title }));
    return normalizeExamConfig({
      name: tr('{p0} practice', { p0: title }),
      sections: [{ id: `practice-${group}`, name: title, questions: qs, marking: { positive: 1, negative: 0 } }],
      settings: { timerHours: 0, timerMinutes: minutes, shuffleQuestions: true, shuffleOptions: true },
    });
  },

  /** Published admin presets: JEE / NEET / CUET / CBSE full papers and mini mocks. */
  async serverPresets(): Promise<ServerPreset[]> {
    const r = await fetchWithHandling(`${API_BASE_URL}/api/exam_presets`);
    return (await handleResponse<ServerPreset[]>(r)) ?? [];
  },

  /** A preset's paper, sampled by the server (sections may span several subject groups). */
  async buildPreset(p: ServerPreset): Promise<ExamConfig> {
    const r = await fetchWithHandling(`${API_BASE_URL}/api/exam_presets/${encodeURIComponent(p.preset_id)}/build`);
    const d = await handleResponse<{ sections?: ExamConfig['sections'] }>(r);
    const sections = d?.sections ?? [];
    if (!sections.reduce((k, s) => k + (s.questions?.length ?? 0), 0)) {
      throw new Error(tr('Questions for this test are still being added. Try a subject practice instead.'));
    }
    const mins = p.duration_minutes ?? 60;
    return normalizeExamConfig({ name: p.name, sections,
      settings: { timerHours: Math.floor(mins / 60), timerMinutes: mins % 60, shuffleQuestions: true, shuffleOptions: true } });
  },

  async reviewStatus(): Promise<ReviewStatus | null> {
    const due = (kind: string) => fetchWithHandling(`${API_BASE_URL}/me/recall?due=true&kind=${kind}&limit=1`, { headers: auth() })
      .then(x => handleResponse<{ due: number }>(x)).catch(() => null);
    const [r, recall, eqs] = await Promise.all([
      fetchWithHandling(`${API_BASE_URL}/me/review/status`, { headers: auth() }), due('question'), due('equation'),
    ]);
    const st = await handleResponse<ReviewStatus>(r);
    return st && { ...st, mistakes_due: recall?.due ?? 0, formulas_due: eqs?.due ?? 0 };
  },

  /** Phase 3: your equation cards (all of them; the screen picks the due ones). */
  async equationCards(): Promise<RecallList<EquationCard>> {
    if (studyOnly()) return device.equationCards();
    const r = await fetchWithHandling(`${API_BASE_URL}/me/recall?kind=equation&limit=2000`, { headers: auth() });
    return (await handleResponse<RecallList<EquationCard>>(r)) ?? { total: 0, due: 0, learnt: 0, cards: [] };
  },

  /** Self-grade a recall card: again -> box 0, hard -> same box at half the gap, good -> next box. */
  async gradeRecall(cardId: number, grade: 'again' | 'hard' | 'good'): Promise<void> {
    if (studyOnly()) return device.gradeEquation(cardId, grade);
    const r = await fetchWithHandling(`${API_BASE_URL}/me/recall/grade`, {
      method: 'POST', headers: { ...auth(), 'Content-Type': 'application/json' }, body: JSON.stringify({ card_id: cardId, grade }),
    });
    await handleResponse(r);
  },

  /** Daily Review 2.0 (mix=v2): half your due mistake cards (graded by the attempt), half opportunity questions. */
  async learningPath(track?: string): Promise<LearningPathData | null> {
    const q = track ? `?track=${encodeURIComponent(track)}` : '';
    return handleResponse<LearningPathData>(await fetchWithHandling(`${API_BASE_URL}/me/path${q}`, { headers: auth() }));
  },

  /** One topic id = a 5-question lesson; several = an 8-question checkpoint. */
  async pathLesson(topicIds: number[]): Promise<ExamConfig> {
    const r = await fetchWithHandling(`${API_BASE_URL}/me/path/lesson?topics=${topicIds.join(',')}`, { headers: auth() });
    const d = await handleResponse<{ config: ExamConfig }>(r);
    if (!d || !d.config.sections?.[0]?.questions.length) throw new Error(tr('No questions for this chapter yet'));
    return normalizeExamConfig(d.config);
  },

  async reviewSession(n = 20): Promise<ExamConfig> {
    const r = await fetchWithHandling(`${API_BASE_URL}/me/review?n=${n}&mix=v2`, { headers: auth() });
    const d = await handleResponse<{ due: number; config: ExamConfig }>(r);
    const qs = d?.config.sections?.reduce((k, s) => k + s.questions.length, 0) ?? 0;
    if (!d || qs === 0) throw new Error(tr('No verified questions to review yet'));
    return normalizeExamConfig(d.config);
  },

  async myMisconceptions(days = 90): Promise<MisconceptionReport | null> {
    const r = await fetchWithHandling(`${API_BASE_URL}/me/misconceptions?days=${days}`, { headers: auth() });
    return handleResponse<MisconceptionReport>(r);
  },

  async attempts(page = 1): Promise<AttemptSummary[]> {
    const r = await fetchWithHandling(`${API_BASE_URL}/exam-attempts?page=${page}`, { headers: auth() });
    return (await handleResponse<AttemptSummary[]>(r)) ?? [];
  },

  /** The exam to retake from a saved attempt: a community exam (or verified set) is fetched again so it keeps its
   *  sections and marking; anything else (practice, past papers, reviews) re-runs the same questions. */
  async retakeConfig(a: Attempt): Promise<ExamConfig> {
    if (a.exam_id) return ExamAPI.communityExam(a.exam_id);
    const qs = a.result.originalQuestions || [];
    if (!qs.length) throw new Error(tr('This attempt has no questions to retake'));
    // the original timer isn't stored with the attempt: 3 minutes a question, as quick practice uses
    return { name: a.result.examName, questions: qs,
      settings: { timerHours: 0, timerMinutes: Math.min(180, Math.max(10, qs.length * 3)), shuffleQuestions: false, shuffleOptions: true } };
  },

  async attempt(id: string): Promise<Attempt> {
    const r = await fetchWithHandling(`${API_BASE_URL}/exam-attempts/${id}`, { headers: auth() });
    const d = await handleResponse<Attempt>(r);
    if (!d) throw new Error(tr('Attempt not found'));
    return d;
  },

  async chat(attemptId: string, questionId: string): Promise<ChatMessage[]> {
    const r = await fetchWithHandling(
      `${API_BASE_URL}/exam-attempts/${attemptId}/chat?question_id=${encodeURIComponent(questionId)}`, { headers: auth() });
    return (await handleResponse<ChatMessage[]>(r)) ?? [];
  },

  async ask(attemptId: string, questionId: string, message: string, skills?: string[]): Promise<{ message: ChatMessage; quota: Quota }> {
    const r = await fetchWithHandling(`${API_BASE_URL}/exam-attempts/${attemptId}/chat`, {
      method: 'POST', headers: auth(), body: JSON.stringify({ question_id: questionId, message, skills }),
    });
    await limitCheck(r);
    if (r.status === 429) {
      const body = await r.json().catch(() => ({}));
      throw new QuotaError(body?.detail?.quota ?? null, body?.detail?.message ?? tr('AI prompt limit reached'));
    }
    if (r.status === 502) throw new Error(tr('The AI tutor is unavailable right now. Your prompt was not counted.'));
    const d = await handleResponse<{ message: ChatMessage; quota: Quota }>(r);
    if (!d) throw new Error(tr('Empty response'));
    return d;
  },

  /** Streams the reply (SSE). Resolves with the saved message and the new quota. */
  async askStream(attemptId: string, questionId: string, message: string, skills: string[] | undefined,
                  h: StreamHandlers, choice?: ChatChoice, lang?: string, mode?: TutorMode): Promise<{ message: ChatMessage; quota: Quota; model?: string | null }> {
    const extra = choice ? { model: choice.model || undefined, effort: choice.effort && choice.effort !== 'auto' ? choice.effort : undefined,
      byok: choice.byok || undefined } : {};
    const r = await fetchWithHandling(`${API_BASE_URL}/exam-attempts/${attemptId}/chat/stream`, {
      method: 'POST', headers: { ...auth(), Accept: 'text/event-stream' }, body: JSON.stringify({ question_id: questionId, message, skills, lang, mode, ...extra }),
    });
    await limitCheck(r);
    if (r.status === 429) {
      const body = await r.json().catch(() => ({}));
      throw new QuotaError(body?.detail?.quota ?? null, body?.detail?.message ?? tr('AI prompt limit reached'));
    }
    if (!r.ok || !r.body) {
      await handleResponse(r);
      throw new Error(tr('The AI tutor is unavailable right now.'));
    }
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    let done: { message: ChatMessage; quota: Quota; model?: string | null } | null = null;
    for (;;) {
      const { value, done: end } = await reader.read();
      if (value) buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const block = buf.slice(0, i);
        buf = buf.slice(i + 2);
        const ev = /^event: (.*)$/m.exec(block)?.[1];
        const raw = /^data: (.*)$/m.exec(block)?.[1];
        if (!ev || raw == null) continue;
        const data = JSON.parse(raw);
        if (ev === 'delta') h.onDelta(data.text);
        else if (ev === 'status') h.onStatus?.(data.text);
        else if (ev === 'notice') toast(tr("Couldn't draw that figure. The answer explains it in words."));
        else if (ev === 'meta') h.onMeta?.(data);
        else if (ev === 'done') done = data;
        else if (ev === 'error') {
          throw new Error(data.status === 502
            ? (String(data.detail || '').startsWith(tr('Your API provider')) ? `${data.detail}. Your prompt was not counted.` : tr('The AI tutor is unavailable right now. Your prompt was not counted.'))
            : (data.detail || tr('Something went wrong')));
        }
      }
      if (end) break;
    }
    if (!done) throw new Error(tr('The answer was cut off. Please try again.'));
    return done;
  },

  /** With `topic`, `defaults` are the skills the tutor uses for that question (its topic group's mapping). */
  async skills(topic?: string): Promise<{ skills: Skill[]; default: string; defaults?: string[] }> {
    const q = topic ? `?topic=${encodeURIComponent(topic.slice(0, 300))}` : '';
    const r = await fetchWithHandling(`${API_BASE_URL}/ai/skills${q}`, { headers: auth() });
    return (await handleResponse<{ skills: Skill[]; default: string; defaults?: string[] }>(r)) ?? { skills: [], default: 'physics' };
  },

  async threads(): Promise<{ threads: ChatThread[]; usage: ThreadUsage }> {
    const r = await fetchWithHandling(`${API_BASE_URL}/ai/chats`, { headers: auth() });
    const d = await handleResponse<{ threads: ChatThread[]; usage: ThreadUsage }>(r);
    if (!d) throw new Error(tr('Could not load tutor history'));
    return d;
  },

  async deleteThread(attemptId: string, questionId: string): Promise<void> {
    const q = new URLSearchParams({ attempt_id: attemptId, question_id: questionId });
    const r = await fetchWithHandling(`${API_BASE_URL}/ai/chats?${q}`, { method: 'DELETE', headers: auth() });
    await handleResponse(r);
  },

  async favorites(): Promise<FavoriteEquation[]> {
    if (studyOnly()) return device.favorites();
    const r = await fetchWithHandling(`${API_BASE_URL}/favorites/equations`, { headers: auth() });
    return (await handleResponse<FavoriteEquation[]>(r)) ?? [];
  },

  async addFavorite(f: Omit<FavoriteEquation, 'id' | 'datetime_created'>): Promise<FavoriteEquation> {
    if (studyOnly()) return device.addFavorite(f.latex, f.display);
    const r = await fetchWithHandling(`${API_BASE_URL}/favorites/equations`, { method: 'POST', headers: auth(), body: JSON.stringify(f) });
    const d = await handleResponse<FavoriteEquation>(r);
    if (!d) throw new Error(tr('Could not save'));
    return d;
  },

  async deleteFavorite(id: number): Promise<void> {
    if (studyOnly()) return device.deleteFavorite(id);
    const r = await fetchWithHandling(`${API_BASE_URL}/favorites/equations/${id}`, { method: 'DELETE', headers: auth() });
    await handleResponse(r);
  },

  async options(): Promise<AIOptions | null> {
    const r = await fetchWithHandling(`${API_BASE_URL}/ai/options`, { headers: auth() });
    return handleResponse<AIOptions>(r);
  },

  /** Checks a BYOK key and lists the provider's models (the key is not stored). */
  async byokModels(cfg: Omit<ByokConfig, 'model'>): Promise<string[]> {
    const r = await fetchWithHandling(`${API_BASE_URL}/ai/byok/models`, { method: 'POST', headers: auth(), body: JSON.stringify({ byok: { ...cfg, model: '' } }) });
    if (!r.ok) {
      const body = await r.json().catch(() => ({}));
      throw new Error(typeof body?.detail === 'string' ? body.detail : body?.detail?.message ?? tr('The provider refused the key'));
    }
    return ((await r.json()) as { models: string[] }).models;
  },

  /** AI examiner: marks a written answer against the official marking scheme (Pro / Contributor). Nothing is stored. */
  async checkAnswer(questionId: string, answer: string, images: string[], lang: string): Promise<AnswerCheck> {
    const r = await fetchWithHandling(`${API_BASE_URL}/pyq/questions/${encodeURIComponent(questionId)}/check`, {
      method: 'POST', headers: auth(), body: JSON.stringify({ answer, images, lang }) });
    await limitCheck(r);
    if (!r.ok) {
      const d = (await r.json().catch(() => ({})))?.detail;
      if (r.status === 429) throw new QuotaError(d?.quota ?? null, d?.message ?? tr('AI prompt limit reached'));
      throw new Error(r.status < 500 && typeof d === 'string' ? d : tr('The examiner could not be reached. Try again.'));
    }
    return (await r.json()) as AnswerCheck;
  },

  async quota(): Promise<Quota | null> {
    const r = await fetchWithHandling(`${API_BASE_URL}/ai/quota`, { headers: auth() });
    return handleResponse<Quota>(r);
  },
};

/** 402/413/429 paywall responses open the upgrade sheet; 402 becomes a LimitError. */
async function limitCheck(r: Response): Promise<void> {
  const pw = await paywallFrom(r);
  if (r.status === 402) {
    const body = pw ?? (await r.json().catch(() => ({})))?.detail ?? {};
    throw new LimitError(String(body.code ?? 'limit'), String(body.message ?? tr('Free plan limit reached')));
  }
}

/** Tutor modes: coach = "Why not my answer?" (M5), twist = a sibling question (M6), check = my working (M4). */
export type TutorMode = 'coach' | 'twist' | 'check';
