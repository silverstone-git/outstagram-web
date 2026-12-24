// Studying without an account has no AI tutor (it would store the chat). Instead a missed question opens in the
// student's own AI app with the question, their answer, the right one and our explanation (user request 2026-12-23).
// It goes from this browser to that site; we never see it. ChatGPT and Grok are 13+, so this only shows from
// 13 (age.ts studyOnlyTeen). Claude is 18+: offered with a note to open it with a parent (user decision 2026-12-23). Same prompt and rules as the app's ask_other_ai.dart.
import type { ShuffledQuestion, UserAnswer } from '../features/exams/types';

export const OTHER_AI = [
  { id: 'chatgpt', label: 'ChatGPT', url: 'https://chatgpt.com/', prefill: true },
  { id: 'gemini', label: 'Gemini', url: 'https://gemini.google.com/app', prefill: false }, // pasted instead
  { id: 'claude', label: 'Claude', url: 'https://claude.ai/new', prefill: true },
  { id: 'grok', label: 'Grok', url: 'https://grok.com/', prefill: true },
] as const;
export type OtherAI = (typeof OTHER_AI)[number];

const LANG: Record<string, string> = {
  'hi-Latn': 'Hinglish (Hindi in English letters)', hi: 'Hindi', ml: 'Malayalam', ta: 'Tamil', te: 'Telugu',
  bn: 'Bengali', es: 'Spanish', fr: 'French', 'zh-Hans': 'Chinese',
};

export function otherAIPrompt(q: ShuffledQuestion, a: UserAnswer | undefined, lang: string, maxExplanation = Infinity): string {
  const opts = q.shuffledOptions?.length ? q.shuffledOptions : q.options ?? [];
  const written = q.type === 'SUBJECTIVE'; // marked against the official answer instead of explained
  const nat = q.type === 'NAT' || written;
  const text = (o: (typeof opts)[number]) => (o.figure_url && /^\s*(\(figure\))?\s*$/.test(o.value) ? '(a picture)' : o.value);
  const named = (labels: number[]) => opts.map((o, i) => (labels.includes(o.label) ? `(${String.fromCharCode(65 + i)}) ${text(o)}` : '')).filter(Boolean).join('; ');
  const picked = [...(a?.selectedOptionLabel != null ? [a.selectedOptionLabel] : []), ...(a?.selectedOptionLabels ?? [])];
  const key = [...(q.answer_label != null ? [q.answer_label] : []), ...(q.answer_labels ?? [])];
  const mine = nat ? a?.enteredAnswer ?? '' : named(picked);
  const r = q.answer_range;
  const right = nat ? (r ? (r.min === r.max ? `${r.min}` : `${r.min} to ${r.max}`) : q.answer_value ?? '') : named(key);
  const why = opts.filter((o) => picked.includes(o.label) && !key.includes(o.label) && o.feedback).map((o) => o.feedback).join(' ');
  const full = q.explanation ?? '';
  const expl = full.length <= maxExplanation ? full : maxExplanation === 0 ? '' : `${full.slice(0, maxExplanation)}...`;
  const image = q.image_path || q.figures?.some((f) => (f.where ?? 'stem') === 'stem');
  return [
    written && mine
      ? "I'm a student. Mark my written answer to this exam question step by step against the official marking scheme below, then tell me the one thing that would win me the most marks."
      : mine
      ? "I'm a student and I got this practice question wrong. Explain in simple steps why my answer is wrong and why the correct answer is right."
      : "I'm a student and I couldn't answer this practice question. Explain in simple steps how to solve it.",
    'Then give me one similar question to try, and wait for my answer.',
    ...(LANG[lang] ? [`Reply in ${LANG[lang]}.`] : []),
    `\nTopic: ${q.topic}`,
    `Question: ${q.question}`,
    ...(image ? ['(The question has a picture. Ask me for a screenshot if you need it.)'] : []),
    ...(nat ? [] : ['Options:', ...opts.map((o, i) => `(${String.fromCharCode(65 + i)}) ${text(o)}`)]),
    `\nMy answer: ${mine || 'I skipped it'}`,
    ...(right ? [`Correct answer: ${right}`] : []),
    ...(why ? [`Common mistake behind my answer: ${why}`] : []),
    ...(expl ? [`\n${written ? 'Official marking scheme (marks for each step in bold)' : 'Explanation I was given'}: ${expl}`] : []),
  ].join('\n');
}

/** The link with the prompt in it; a long explanation is shortened first (very long links are refused). */
export function otherAIUrl(ai: OtherAI, q: ShuffledQuestion, a: UserAnswer | undefined, lang: string): string {
  if (!ai.prefill) return ai.url;
  for (const max of [Infinity, 1500, 600, 0]) {
    const u = `${ai.url}?q=${encodeURIComponent(otherAIPrompt(q, a, lang, max))}`;
    if (u.length <= 6000) return u;
  }
  return ai.url;
}
