// Languages, logic and hooks (UI: components/LanguageUI.tsx; plan: outstagram_mobile/docs/i18n.md): synced preferences (theme too), translated question text,
// the AI-translated badge and translation reports. Same API as the app: GET /languages, PATCH /me/preferences,
// POST /i18n/questions, POST /translations/report.
import { useEffect, useState, useSyncExternalStore } from 'react';
import Cookies from 'js-cookie';
import { toast } from 'sonner';
import { API_BASE_URL, OutstagramAPI, type Me } from '../services/api';
import { fetchWithHandling, handleResponse } from '../services/handle-response';
import { focusTimer } from '../features/focus/focusTimer';
import { setTheme } from './theme';
import { setUiLang } from './tr';
import { tr } from './tr';
import { GUEST_PREFS, studyOnly } from './age';

export interface Language {
  code: string;
  name: string;
  native: string;
  disclaimer: Record<string, string>;
}

export type Surface = 'exam' | 'explain' | 'tutor' | 'ui';
export type Prefs = Record<string, string>;

export const ENGLISH: Language = {
  code: 'en', name: 'English', native: 'English',
  disclaimer: {
    badge: 'AI-translated',
    title: 'Translated by AI',
    body: 'This text was translated by AI from the official English paper. Some meaning, terms or numbers can get lost in translation. The English original is what counts in the exam.',
    show_original: 'Show original',
    report: 'Report translation',
  },
};

const signedIn = () => !!Cookies.get('outstagram_token');
const authHeaders = (): HeadersInit => OutstagramAPI.getAuthHeaders();

// --- languages ----------------------------------------------------------------------------------
let languagesCache: Promise<Language[]> | null = null;

export function fetchLanguages(): Promise<Language[]> {
  languagesCache ??= fetchWithHandling(`${API_BASE_URL}/languages`)
    .then((r) => handleResponse<{ languages: Language[] }>(r))
    .then((d) => (d?.languages?.length ? d.languages : [ENGLISH]))
    .catch(() => { languagesCache = null; return [ENGLISH]; });
  return languagesCache;
}

export function useLanguages(): Language[] {
  const [list, setList] = useState<Language[]>([ENGLISH]);
  useEffect(() => { let live = true; fetchLanguages().then((l) => live && setList(l)); return () => { live = false; }; }, []);
  return list;
}

export const languageOf = (all: Language[], code: string) => all.find((l) => l.code === code) ?? ENGLISH;
export const shortName = (l: Language) => (l.code === 'en' ? 'EN' : l.name);
export const disclaimerOf = (l: Language) => ({ ...ENGLISH.disclaimer, ...l.disclaimer });

// --- synced preferences (a tiny store, so every component sees the same prefs) --------------------
// Studying without an account: preferences stay in this browser.
const guestPrefs = (): Prefs => { try { return JSON.parse(localStorage.getItem(GUEST_PREFS) ?? '{}') as Prefs; } catch { return {}; } };
let prefs: Prefs = studyOnly() ? guestPrefs() : {};
let loaded: 'no' | 'loading' | 'yes' = 'no';
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

/** Which features the account has, from GET /me. Under 18 = studying only, nothing social. */
export interface Account { social: boolean; reason: 'under_18' | 'age_needed' | null; needsBirthDate: boolean }
const OPEN: Account = { social: true, reason: null, needsBirthDate: false };
let account: Account = studyOnly() ? { social: false, reason: 'under_18', needsBirthDate: false } : OPEN;
const readAccount = (me: Me) => {
  account = { social: me.social?.enabled !== false, reason: me.social?.reason ?? null, needsBirthDate: me.needs_birth_date === true };
};
export const useAccount = (): Account =>
  useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => account);

export async function saveBirthDate(date: string): Promise<void> {
  readAccount(await OutstagramAPI.setBirthDate(date));
  emit();
}

function applyTheme(p: Prefs) {
  const t = p.theme === 'system'
    ? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : p.theme;
  if (t === 'dark' || t === 'light') setTheme(t, false);
}

/** Loads the signed-in user's preferences once (GET /me) and applies the saved theme. */
export function loadPrefs(force = false): void {
  if (!signedIn() || loaded === 'loading' || (loaded === 'yes' && !force)) return;
  loaded = 'loading';
  OutstagramAPI.getMe()
    .then((me) => {
      prefs = { ...((me as unknown as { prefs?: Prefs }).prefs ?? {}) };
      readAccount(me);
      loaded = 'yes';
      applyTheme(prefs);
      if (prefs.ui_lang || prefs.lang) void setUiLang(prefs.ui_lang || prefs.lang);
      emit();
    })
    .catch(() => { loaded = 'no'; });
}

/** True once GET /me answered for this session (so a missing key really means "never chose"). */
export const prefsLoaded = (): boolean => loaded === 'yes';

/** Forget preferences (sign-out). */
export function resetPrefs(): void { prefs = {}; account = OPEN; loaded = 'no'; focusTimer.reset(); emit(); }

export function usePrefs(): Prefs {
  useEffect(() => loadPrefs(), []);
  return useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => prefs);
}

export const langFor = (p: Prefs, s: Surface) => p[`${s}_lang`] || p.lang || 'en';

/** Profile → Exams → "Show hints during exams" (synced `exam_hints`, a boolean; off by default). */
export const examHintsOn = (p: Prefs): boolean => (p as Record<string, unknown>).exam_hints === true;

/** PATCH /me/preferences (null removes a key). Optimistic; reverts on failure. */
export async function savePrefs(patch: Record<string, string | boolean | string[] | null>): Promise<void> {
  const before = prefs;
  const next: Prefs = { ...prefs };
  for (const [k, v] of Object.entries(patch)) { if (v == null) delete next[k]; else next[k] = v as string; }
  prefs = next; emit();
  if ('ui_lang' in patch || 'lang' in patch) void setUiLang(next.ui_lang || next.lang || 'en');
  if (!signedIn()) {
    if (studyOnly()) { try { localStorage.setItem(GUEST_PREFS, JSON.stringify(next)); } catch { /* storage full */ } }
    return;
  }
  try {
    const r = await fetchWithHandling(`${API_BASE_URL}/me/preferences`, {
      method: 'PATCH', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify(patch),
    });
    const d = await handleResponse<{ prefs: Prefs }>(r);
    if (d?.prefs) { prefs = d.prefs; emit(); }
    // The exam can change which features are open while the age is unknown.
    if ('exam_track' in patch) { readAccount(await OutstagramAPI.getMe()); emit(); }
  } catch (e) {
    prefs = before; emit();
    throw e;
  }
}

/** "Explanations in Hinglish · Make this my default" after switching on one page. */
export function offerMakeDefault(all: Language[], surface: Surface, code: string, what: string): void {
  if (langFor(prefs, surface) === code || !(signedIn() || studyOnly())) return;
  toast(`${what} in ${languageOf(all, code).name}`, {
    action: {
      label: tr('Make this my default'),
      onClick: () => { savePrefs({ [`${surface}_lang`]: code }).catch((e) => toast.error(e instanceof Error ? e.message : tr('Could not save'))); },
    },
  });
}

// --- translated question text --------------------------------------------------------------------
export interface QuestionText {
  lang: string;
  fields: { question?: string; options?: string[]; explanation?: string; hints?: string[] };
  translated: string[];
  ai_translated: boolean;
  /** The label of each entry of fields.options (clients shuffle options, so texts are matched by label). */
  option_labels?: number[];
}

/** Translated text of the option with `label`, or undefined (not translated, or the lists don't line up). */
export function optionText(t: QuestionText | undefined, label: number): string | undefined {
  const opts = t?.fields.options, labels = t?.option_labels;
  if (!t || !t.translated.includes('options') || !opts || !labels || labels.length !== opts.length) return undefined;
  const i = labels.indexOf(label);
  return i < 0 ? undefined : opts[i];
}

export async function fetchQuestionTexts(ids: string[], lang: string, fields = ['explanation', 'hints']):
  Promise<Record<string, QuestionText>> {
  const out: Record<string, QuestionText> = {};
  const list = ids.filter(Boolean);
  if (lang === 'en' || !list.length) return out;
  for (let i = 0; i < list.length; i += 300) {
    const r = await fetchWithHandling(`${API_BASE_URL}/i18n/questions`, {
      method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: list.slice(i, i + 300), lang, fields }),
    });
    Object.assign(out, (await handleResponse<{ questions: Record<string, QuestionText> }>(r))?.questions ?? {});
  }
  return out;
}

export function useQuestionTexts(ids: string[], lang: string, fields = ['explanation', 'hints']): Record<string, QuestionText> {
  const [texts, setTexts] = useState<Record<string, QuestionText>>({});
  const key = ids.join(',');
  const fkey = fields.join(',');
  useEffect(() => {
    let live = true;
    setTexts({});
    fetchQuestionTexts(key.split(','), lang, fkey.split(',')).then((t) => live && setTexts(t)).catch(() => {});
    return () => { live = false; };
  }, [key, lang, fkey]);
  return texts;
}

export async function reportTranslation(entityId: string, lang: string, field?: string, note?: string): Promise<void> {
  const r = await fetchWithHandling(`${API_BASE_URL}/translations/report`, {
    method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ entity_id: entityId, lang, field, note: note?.trim() || undefined }),
  });
  await handleResponse(r);
}
