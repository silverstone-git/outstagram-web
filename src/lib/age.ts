// Age, kept in this browser only (user decision 2026-12-23): an under-18 gets no account and we store nothing about
// them (DPDP Act 2023, Section 9). They answer "When were you born?" here, the answer never leaves the browser, and
// the site switches to studying without an account (features/exams/GuestStudy.tsx), which only fetches content.
const UNDER = 'study_only_dob'; // an under-18's birth date: the switch opens by itself on their 18th birthday
const ADULT = 'age_ok';         // an adult's answer on the way to a new account; short-lived, cleared after signing in
const KNOWN = 'signed_in_before'; // someone signed in here: don't ask again before Google / an emailed code
const ADULT_MS = 60 * 60 * 1000;

const get = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k: string, v: string | null) => {
  try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ }
};

/** 18 or older today. `dob` is YYYY-MM-DD (same rule as the server's minors.py). */
export const isAdult = (dob: string, now = new Date()): boolean => ageAtLeast(18, dob, now);
function ageAtLeast(years: number, dob: string, now = new Date()): boolean {
  const [y, m, d] = dob.split('-').map(Number);
  if (!y || !m || !d) return false;
  const age = now.getFullYear() - y - (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d) ? 1 : 0);
  return age >= years;
}

/** True while this browser studies without an account. */
export function studyOnly(): boolean {
  const dob = get(UNDER);
  if (!dob) return false;
  if (!isAdult(dob)) return true;
  leaveStudyOnly(); // happy 18th
  return false;
}

/** 13 or older without an account: the outside AI apps don't take anyone younger. */
export const studyOnlyTeen = (): boolean => studyOnly() && ageAtLeast(13, get(UNDER) ?? '');

export function enterStudyOnly(dob: string): void { put(ADULT, null); put(KNOWN, null); put(UNDER, dob); }

/** Someone else uses this browser now (or they turned 18): forget the birth date and everything saved with it. */
export function leaveStudyOnly(): void { for (const k of [UNDER, GUEST_PREFS, GUEST_RESULTS, GUEST_SCHEDULE, GUEST_EQUATIONS, GUEST_DAYS]) put(k, null); }

export const GUEST_PREFS = 'guest_prefs', GUEST_RESULTS = 'guest_results',
  GUEST_SCHEDULE = 'guest_card_schedule', GUEST_EQUATIONS = 'guest_equations', GUEST_DAYS = 'guest_study_days'; // exams/deviceStudy.ts

export const rememberAdult = (dob: string): void => put(ADULT, JSON.stringify({ dob, at: Date.now() }));
/** The birth date an adult just gave, for the request that may create their account. */
export function adultDob(): string | undefined {
  try {
    const v = JSON.parse(get(ADULT) ?? 'null') as { dob: string; at: number } | null;
    return v && Date.now() - v.at < ADULT_MS && isAdult(v.dob) ? v.dob : undefined;
  } catch { return undefined; }
}
export const signedInHere = (): void => { put(ADULT, null); put(KNOWN, '1'); leaveStudyOnly(); };
/** Ask before a sign-in that could make a new account? */
export const mustAskAge = (): boolean => !adultDob() && get(KNOWN) !== '1';
