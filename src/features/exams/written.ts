// Written (SUBJECTIVE) questions: small helpers shared by the review screen and WrittenAnswer.tsx
export const isWritten = (q: { type?: string }) => q.type === 'SUBJECTIVE';

const KEY = 'written_marks_v1:'; // marks a student gave their own written answers, per attempt, in this browser only
export const loadWrittenMarks = (attempt: string): Record<string, number> => {
  try { return JSON.parse(localStorage.getItem(KEY + attempt) || '{}'); } catch { return {}; }
};
export const saveWrittenMarks = (attempt: string, m: Record<string, number>) => {
  try { localStorage.setItem(KEY + attempt, JSON.stringify(m)); } catch { /* storage full: still works this visit */ }
};
