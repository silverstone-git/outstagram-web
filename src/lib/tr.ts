// Site text in the user's language (languages plan Phase 3: ../outstagram_mobile/docs/i18n.md). The English text
// is the key: tr('Save'), tr('{n} answered', { n }). Translations are pre-made into public/i18n/<code>.json
// (outstagram-server: python -m forge.translate.ui); a missing key shows English. The page re-renders from the
// root (main.tsx keys <App/> by the language) when it changes.
import { useSyncExternalStore } from 'react';

/** Languages with a bundled public/i18n/<code>.json (keep in step with the server registry). */
export const UI_LANGUAGES = ['en', 'hi-Latn', 'hi', 'ml', 'ta', 'te', 'bn', 'es', 'fr', 'zh-Hans'];
export const UI_LANGUAGE_NAMES: Record<string, string> = {
  en: 'English', 'hi-Latn': 'Hinglish', hi: 'हिन्दी', ml: 'മലയാളം', ta: 'தமிழ்', te: 'తెలుగు', bn: 'বাংলা', es: 'Español', fr: 'Français', 'zh-Hans': '中文',
};
const KEY = 'ui_lang';

let strings: Record<string, string> = {};
let lang = 'en';
const listeners = new Set<() => void>();

export function tr(en: string, args?: Record<string, unknown>): string {
  const s = strings[en] ?? en;
  return args ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in args ? String(args[k]) : m)) : s;
}

/** Marks module-level text for the catalog without translating it (it would run once, at import, before the
 * language loads). Translate where it's shown: tr(VALUE). */
export const t_ = (en: string): string => en;

export const uiLang = () => lang;

/** Switch the site text (no-op when unchanged). Remembered on this browser. */
export async function setUiLang(code: string): Promise<void> {
  if (!UI_LANGUAGES.includes(code)) code = 'en';
  if (code === lang) return;
  let next: Record<string, string> = {};
  if (code !== 'en') {
    try {
      const r = await fetch(`${import.meta.env.BASE_URL}i18n/${code}.json`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      next = await r.json();
    } catch {
      return; // keep the current language
    }
  }
  strings = next;
  lang = code;
  try { localStorage.setItem(KEY, code); } catch { /* private mode */ }
  document.documentElement.lang = code;
  listeners.forEach((f) => f());
}

/** Before the first render: the language this browser used last. */
export function initUiLang(): Promise<void> {
  let saved = 'en';
  try { saved = localStorage.getItem(KEY) || 'en'; } catch { /* private mode */ }
  return setUiLang(saved);
}

export function useUiLang(): string {
  return useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => lang);
}
