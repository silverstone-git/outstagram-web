// The exam a student prepares for (synced `exam_track` preference), same list as the app's lib/features/exams/tracks.dart.
// Topic groups are named <track>_<subject>; PG physics keeps the built-in subject lists and mocks (engine.ts).
import { tr } from '../../lib/tr';

// soon: listed but can't be picked yet (UPSC until its past papers are live; user decision 2026-12-22).
// hidden: not listed at all (Classes 6-9 until opening to under-14s is decided).
// school: subject-group structure (not the PG physics lists). kid: friendly school-age copy (default = school).
export interface ExamTrack { id: string; subjects: string[]; school: boolean; kid?: boolean; soon?: boolean; hidden?: boolean }

const humanities = (t: string) =>
  ['accountancy', 'economics', 'history', 'geography', 'political_science', 'psychology', 'sociology'].map((s) => `${t}_${s}`);

export const PG_TRACK: ExamTrack = { id: 'pg_physics', subjects: [], school: false };

const junior = (cls: number): ExamTrack => ({
  id: `school_class_${cls}`, school: true, hidden: true,
  subjects: ['science', 'maths', 'social_science'].map((s) => `school_class_${cls}_${s}`),
});

export const EXAM_TRACKS: ExamTrack[] = [
  { id: 'cbse_board_exam_10', school: true, subjects: ['cbse_board_exam_10_science', 'cbse_board_exam_10_maths', 'cbse_board_exam_10_social_science'] },
  { id: 'cbse_board_exam_12', school: true, subjects: ['cbse_board_exam_12_physics', 'cbse_board_exam_12_chemistry', 'cbse_board_exam_12_biology', 'cbse_board_exam_12_maths', ...humanities('cbse_board_exam_12')] },
  { id: 'jee_main', school: true, subjects: ['jee_main_physics', 'jee_main_chemistry', 'jee_main_maths'] },
  { id: 'neet_ug', school: true, subjects: ['neet_ug_physics', 'neet_ug_chemistry', 'neet_ug_biology'] },
  { id: 'cuet_ug', school: true, subjects: ['cuet_ug_physics', 'cuet_ug_chemistry', 'cuet_ug_biology', 'cuet_ug_maths', ...humanities('cuet_ug')] },
  { id: 'upsc_cse', school: true, kid: false, soon: true, subjects: ['polity', 'modern_history', 'ancient_medieval_history', 'art_culture', 'geography', 'economy', 'environment', 'science_tech'].map((s) => `upsc_cse_${s}`) },
  PG_TRACK,
  junior(9), junior(8), junior(7), junior(6),
];

/** The tracks a student can see in a picker. */
export const LISTED_TRACKS = EXAM_TRACKS.filter((t) => !t.hidden);

/** Friendly school-age copy (school tracks except UPSC). */
export const isKid = (t: ExamTrack): boolean => t.kid ?? t.school;

export const trackById = (id?: string | null): ExamTrack => EXAM_TRACKS.find((t) => t.id === id) ?? PG_TRACK;

export const trackTitle = (t: ExamTrack): string => ({
  neet_ug: tr('NEET UG'), jee_main: tr('JEE Main'), cuet_ug: tr('CUET UG'),
  cbse_board_exam_12: tr('CBSE Class 12'), cbse_board_exam_10: tr('CBSE Class 10'), upsc_cse: tr('UPSC CSE'),
  school_class_6: tr('Class 6'), school_class_7: tr('Class 7'), school_class_8: tr('Class 8'), school_class_9: tr('Class 9'),
} as Record<string, string>)[t.id] ?? tr('PG Physics');

export const trackBlurb = (t: ExamTrack): string => ({
  neet_ug: tr('Class 11–12 · Physics, Chemistry, Biology'), jee_main: tr('Class 11–12 · Physics, Chemistry, Maths'),
  cuet_ug: tr('Class 12 · science, maths, humanities and commerce'),
  cbse_board_exam_12: tr('Board exam practice'), cbse_board_exam_10: tr('Board exam practice'),
  upsc_cse: tr('Civil Services Prelims · GS Paper I'),
  ...Object.fromEntries([6, 7, 8, 9].map((c) => [`school_class_${c}`, tr('Science, Maths and Social Science')])),
} as Record<string, string>)[t.id] ?? tr('GATE · CSIR NET · TIFR · JEST');

const SUBJECT_LABELS: Record<string, string> = {
  physics: 'Physics', chemistry: 'Chemistry', biology: 'Biology', maths: 'Maths', science: 'Science',
  social_science: 'Social Science', accountancy: 'Accountancy', economics: 'Economics', history: 'History',
  geography: 'Geography', political_science: 'Political Science', psychology: 'Psychology', sociology: 'Sociology',
  polity: 'Indian Polity', modern_history: 'Modern History', ancient_medieval_history: 'Ancient & Medieval History',
  art_culture: 'Art & Culture', economy: 'Indian Economy', environment: 'Environment & Ecology',
  science_tech: 'Science & Technology',
};

/** "neet_ug_biology" -> "Biology". */
export const subjectName = (t: ExamTrack, group: string): string => {
  const s = group.slice(t.id.length + 1);
  return SUBJECT_LABELS[s] ? tr(SUBJECT_LABELS[s]) : s.replace(/_/g, ' ');
};

/** The track a topic group belongs to (longest matching prefix). */
export const trackOfGroup = (group: string): ExamTrack | null => {
  let best: ExamTrack | null = null;
  for (const t of EXAM_TRACKS) {
    if ((group === t.id || group.startsWith(`${t.id}_`)) && (!best || t.id.length > best.id.length)) best = t;
  }
  return best;
};

/** Past-paper exam codes (pyqpaper.exam) shown for a school track; PG physics shows every other exam. */
export const SCHOOL_PYQ_EXAMS: Record<string, string[]> = {
  jee_main: ['JEE_MAIN', 'JEE_ADV'], neet_ug: ['NEET_UG'], cuet_ug: ['CUET_UG'],
  cbse_board_exam_12: ['CBSE_12'], cbse_board_exam_10: ['CBSE_10'], upsc_cse: ['UPSC_CSE'],
};
const ALL_SCHOOL_PYQ = new Set(Object.values(SCHOOL_PYQ_EXAMS).flat());
export const paperFitsTrack = (t: ExamTrack, exam: string): boolean =>
  t.school ? (SCHOOL_PYQ_EXAMS[t.id] ?? []).includes(exam) : !ALL_SCHOOL_PYQ.has(exam);
