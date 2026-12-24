// The website without internet: offline/sw.js keeps the site and whatever content was opened; this file starts it,
// saves whole past papers on request, and says when there is no connection.
import { useSyncExternalStore } from 'react';
import { API_BASE_URL } from '../services/api';
import { resolveImagePath } from '../features/exams/engine';
import type { ExamConfig, Question } from '../features/exams/types';
import { fetchQuestionTexts } from './i18n';
import { tr } from './tr';

const SAVED = 'outstagram-saved-v1'; // the name offline/sw.js looks in
const paperUrl = (id: string) => `${API_BASE_URL}/pyq/papers/${encodeURIComponent(id)}?written=1`; // the address the site asks for (examApi.pyqPaper)

export function startOffline(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const go = () => { navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' }).catch(() => { /* private mode */ }); };
  if (document.readyState === 'complete') go(); else window.addEventListener('load', go, { once: true });
}

/** Saving needs both the store and the worker that reads from it. */
export const canSaveOffline = (): boolean => import.meta.env.PROD && 'serviceWorker' in navigator && 'caches' in window;

export function useOnline(): boolean {
  return useSyncExternalStore((f) => {
    window.addEventListener('online', f); window.addEventListener('offline', f);
    return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f); };
  }, () => navigator.onLine);
}

/** What to say when content didn't load. */
export const loadError = (e: unknown, other: string): string =>
  !navigator.onLine || e instanceof TypeError ? tr('This isn\'t saved in your browser yet. Open it once with internet.')
    : e instanceof Error ? e.message : other;

const questionsOf = (c: ExamConfig): Question[] => [...(c.questions ?? []), ...(c.sections ?? []).flatMap((s) => s.questions ?? [])];
const picturesOf = (c: ExamConfig): string[] => [...new Set(questionsOf(c).flatMap((q) =>
  [q.image_path, ...(q.figures ?? []).map((f) => f.url), ...(q.options ?? []).map((o) => o.figure_url)])
  .filter((u): u is string => !!u).map(resolveImagePath).filter((u) => u.startsWith('http')))];

export async function savedPapers(): Promise<Set<string>> {
  if (!canSaveOffline() || !(await caches.has(SAVED))) return new Set();
  const start = `${API_BASE_URL}/pyq/papers/`;
  return new Set((await (await caches.open(SAVED)).keys()).map((r) => r.url).filter((u) => u.startsWith(start)).map((u) => decodeURIComponent(u.slice(start.length).split('?')[0])));
}

/** The paper, its pictures and its text in the reader's languages. The paper goes in last: listed = complete. */
export async function savePaper(id: string, examLang: string, explainLang: string): Promise<void> {
  const res = await fetch(paperUrl(id));
  if (!res.ok) throw new Error(tr('Could not load the exam'));
  const config = ((await res.clone().json()) as { config: ExamConfig }).config;
  const store = await caches.open(SAVED);
  const pictures = picturesOf(config);
  for (let i = 0; i < pictures.length; i += 6) {
    await Promise.all(pictures.slice(i, i + 6).map(async (u) => store.put(u, await fetch(u, { mode: 'no-cors' }))));
  }
  const ids = questionsOf(config).map((q) => q.id ?? ''); // these two pass through sw.js, which keeps them
  await fetchQuestionTexts(ids, examLang, ['question', 'options']);
  await fetchQuestionTexts(ids, explainLang);
  await store.put(paperUrl(id), res);
  void navigator.storage?.persist?.().catch(() => false); // ask the browser not to clear it when space runs low
}

export async function removePaper(id: string): Promise<void> {
  const store = await caches.open(SAVED);
  const paper = await store.match(paperUrl(id));
  await store.delete(paperUrl(id));
  if (paper) for (const u of picturesOf(((await paper.json()) as { config: ExamConfig }).config)) await store.delete(u);
}
