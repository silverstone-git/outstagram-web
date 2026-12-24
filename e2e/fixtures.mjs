// Deterministic API fixtures so screenshots never depend on a live backend.
const now = Date.parse('2026-11-20T10:00:00Z');
const ago = (h) => new Date(now - h * 3600e3).toISOString();

export const user = { user_id: 1, username: 'aryan', fullname: 'Aryan Demo', bio: 'PG physics aspirant' };

const img = (seed) =>
  'data:image/svg+xml;utf8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><rect width="800" height="800" fill="hsl(${seed * 67 % 360},55%,45%)"/><text x="50%" y="50%" font-size="64" fill="white" text-anchor="middle" font-family="sans-serif">post ${seed}</text></svg>`);

export const posts = [
  { post_id: 'p1', author: 'aryan', author_user_id: 1, post_category: 'exam_result', highlighted_by_author: true, is_liked: false,
    caption: 'GATE Physics mock #4 done 📊 72/100. Quantum finally clicking!', datetime_posted: ago(3), media_urls: [{ post_id: 'p1', url: img(1) }] },
  { post_id: 'p2', author: 'meera', author_user_id: 2, post_category: 'academic', highlighted_by_author: false, is_liked: true,
    caption: 'Notes on the hydrogen atom, with every derivation step written out.', datetime_posted: ago(20), media_urls: [{ post_id: 'p2', url: img(2) }] },
  { post_id: 'p3', author: 'kabir', author_user_id: 3, post_category: 'achievement', highlighted_by_author: false, is_liked: false,
    caption: 'Cleared CSIR NET 🎉 thank you all!', datetime_posted: ago(50), media_urls: [] },
];

export const profile = { user_id: 1, fullname: user.fullname, username: user.username, bio: user.bio,
  posts_count: 1, followers_count: 12, following_count: 9, they_follow_you: 0, you_follow_them: 0 };

const attemptsList = [
  { attempt_id: 'att-0', exam_id: null, exam_title: 'GATE Physics Mock', score: 41.67, max_score: 100, accuracy: 58, total_questions: 65, total_time_seconds: 9800, datetime_taken: ago(30) },
  { attempt_id: 'att-00', exam_id: null, exam_title: 'Electromagnetic Theory · quick practice', score: 7, max_score: 10, accuracy: 70, total_questions: 10, total_time_seconds: 1500, datetime_taken: ago(80) },
];

// Two questions per topic (MCQ/MSQ/NAT rotate), ids unique per topic so scoring keys never collide.
let n = 0;
const sample = (url) => {
  const topic = new URL(url).searchParams.get('topic') || 'topic';
  const name = topic.replace(/_/g, ' ');
  return [0, 1].map((k) => {
    const i = n++;
    const kind = ['MCQ', 'MSQ', 'NAT'][i % 3];
    const base = { id: `${topic}-${k}`, topic: name, difficulty: 'medium', type: kind,
      explanation: 'Using $E_n = \\hbar\\omega\\left(n + \\tfrac{1}{2}\\right)$ with $n = 0$ gives the zero-point energy.' };
    if (kind === 'NAT') return { ...base, question: `(${name}) Compute $\\frac{E_1}{E_0}$ for the 1D harmonic oscillator.`, answer_range: { min: 2.99, max: 3.01 } };
    return { ...base,
      question: `(${name}) For a particle in the potential $V(x) = \\tfrac{1}{2} m \\omega^2 x^2$, which ${kind === 'MSQ' ? 'statements are' : 'statement is'} correct about the ground state $\\psi_0(x) \\propto e^{-m\\omega x^2 / 2\\hbar}$?`,
      options: [
        { label: 1, value: 'Its energy is zero', misconception_id: 'QM.CLASSICAL_REST', feedback: 'A quantum oscillator can\'t sit at rest: $\\Delta x\\,\\Delta p \\ge \\hbar/2$ forces a zero-point energy $\\hbar\\omega/2$.' },
        { label: 2, value: 'Its energy is $\\hbar\\omega/2$' },
        { label: 3, value: 'It saturates $\\Delta x\\, \\Delta p = \\hbar/2$', ...(kind === 'MSQ' ? {} : { misconception_id: 'QM.TRUE_BUT_NOT_ASKED', feedback: 'True, but only one statement is the intended answer here.' }) },
        { label: 4, value: 'It has one node', misconception_id: 'QM.NODE_COUNT', feedback: 'The $n$-th state has $n$ nodes, so the ground state has none.' },
      ],
      hints: ['What does the uncertainty principle say about a particle at rest at the minimum?', 'Use $E_n = \\hbar\\omega(n + \\tfrac12)$.'],
      verified: true,
      ...(kind === 'MSQ' ? { answer_labels: [2, 3] } : { answer_label: 2 }) };
  });
};

export const chatReply = {
  message: { role: 'assistant', datetime_sent: ago(0),
    content: '### 1. Why not zero?\nA classical oscillator can rest at $x = 0$, but quantum mechanically $[\\hat x, \\hat p] = i\\hbar$ forbids $\\Delta x = \\Delta p = 0$ [1].\n\n### 2. Step-by-step\n1. **Uncertainty:** $\\Delta x\\,\\Delta p \\ge \\hbar/2$\n2. **Minimise** $\\langle H \\rangle$ under that constraint:\n\n$$E_0 = \\frac{\\hbar\\omega}{2}.$$\n\nSo option A ignores the zero-point energy [2].',
    citations: [{ n: 1, doc: 'Griffiths QM', section: 'The Harmonic Oscillator' }, { n: 2, doc: 'Sakurai', section: 'Simple Harmonic Oscillator' }] },
  quota: { limit: 10, used: 4, remaining: 6, window_seconds: 3600, resets_at: null },
};

const sse = (events) => ({ __raw: events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join(''), type: 'text/event-stream' });
const streamReply = sse([
  ['status', { text: 'Checking the textbooks…' }],
  ['meta', { citations: chatReply.message.citations, skills: ['physics'] }],
  ...chatReply.message.content.match(/[\s\S]{1,40}/g).map((t) => ['delta', { text: t }]),
  ['done', chatReply],
]);

export const stats = { posts: 1, posts_this_week: 1, achievements: 1, achievements_this_month: 1, study_groups: 0, study_groups_this_month: 0,
  followers: 12, following: 9, exams_taken: 2, exams_this_week: 1, avg_accuracy: 64, best_score_pct: 70, favorite_equations: 2 };
const freeLimits = { ai_prompts_per_hour: 10, tutor_threads: 10, tutor_bytes: 100000, media_bytes: 200000 };
export const billing = { plan: 'free', valid_until: null, limits: freeLimits, free_limits: freeLimits,
  pro_limits: { ai_prompts_per_hour: 60, tutor_threads: 1000, tutor_bytes: 25000000, media_bytes: 15000000 },
  usage: { ai: { limit: 10, used: 3, remaining: 7, resets_at: null }, tutor_threads: 2, tutor_bytes: 41000 },
  payments_enabled: true, test_mode: true, price: { amount: 9900, currency: 'INR', days: 30 } };

// [method, regex on pathname+search, body or (url) => body]; a body {__raw, type} is sent verbatim.
const followRequests = [
  { request_id: 41, requester_user_id: 2, requested_user_id: 1, datetime_requested: ago(2), status: 'pending', requester_username: 'meera', requester_avatar_url: null },
  { request_id: 42, requester_user_id: 4, requested_user_id: 1, datetime_requested: ago(30), status: 'pending', requester_username: 'rohan_physics_2027', requester_avatar_url: null },
];
const comments = [
  { comment_id: 7, post_id: 'p1', content: 'Congrats! Which book did you use for QM?', author_user_id: 2, author: 'meera', author_avatar_url: null, datetime_commented: ago(2) },
  { comment_id: 8, post_id: 'p1', content: 'Griffiths, then Sakurai for the harder bits.', author_user_id: 1, author: 'aryan', author_avatar_url: null, datetime_commented: ago(1) },
];
const searchResults = [
  { user_id: 2, username: 'meera', fullname: 'Meera Iyer', bio: null, avatar_url: null },
  { user_id: 5, username: 'meghna.s', fullname: 'Meghna Sharma', bio: 'CSIR NET 2026', avatar_url: null },
];
const me = { user_id: 1, username: user.username, fullname: user.fullname, bio: user.bio, email: 'aryan@example.com',
  email_verified: true, verification_required: true, avatar_url: null, prefs: { lang: 'en', onboarded: true } };


// --- admin panel mocks (/admin/) ---
const adminPost = (id, author, caption, score, labels, extra = {}) => ({
  post_id: id, caption, post_category: 'Lifestyle', datetime_posted: ago(1), author_user_id: author === 'quickcash99' ? 7 : 3, author,
  author_frozen: false, author_avatar_url: null, media: [], like_count: 2, comment_count: 1,
  scan: { score, labels, providers: 'rules,ml', scanned_at: ago(1) }, open_flags: labels.length ? 2 : 0, ...extra });
const spam = adminPost('p-spam', 'quickcash99', 'BUY FOLLOWERS 💸 crypto giveaway, DM me on telegram https://x.xyz https://y.xyz https://z.xyz', 0.93, ['scam', 'spam']);
const risk7 = { score: 7, reasons: ['2 open auto-flags', 'reported by 2 users', 'email not confirmed', 'random-looking username'] };
const adminUser = { user_id: 7, username: 'quickcash99', fullname: 'Quick Cash', email: 'qc99@example.com', avatar_url: null,
  created_at: ago(1), email_verified: false, frozen: false, frozen_at: null, frozen_reason: null, plan: 'free', posts: 4, comments: 31, risk: risk7 };
const flag = (id, source, score, labels, note, reporter = null) => ({ id, kind: 'post', target_id: 'p-spam', target_user_id: 7, source,
  reporter_user_id: reporter ? 9 : null, reporter, labels, score, note, status: 'open', created_at: ago(1), resolved_at: null, resolved_by: null });
const adminRoutes = [
  ['POST', /^\/admin\/session/, { token: 'admin-token', email: 'admin@example.com', expires_at: new Date(Date.now() + 7200e3).toISOString() }],
  ['GET', /^\/admin\/overview/, { users: { total: 128, new_24h: 6, new_7d: 31, verified: 110, frozen: 2, paid: 9 },
    posts: { total: 540, new_24h: 22, new_7d: 140, unscanned: 12 }, comments: { total: 1900, new_24h: 80 }, likes_24h: 410,
    exams_24h: 57, ai_prompts_24h: 230, revenue_30d_paise: 89100, queue: { open: 3, post: 2, comment: 1 }, suspicious: 1,
    moderation: { rules: true, ml: true, ml_model: 'gemini-flash-lite', vision: true, autoscan: true, threshold: 0.6,
      vision_usage: { month: '2026-11', used: 900, cap: 900, remaining: 0, exhausted: true, near: true } }, mail: true, you: 'admin@example.com' }],
  ['GET', /^\/admin\/moderation\/queue/, { total: 2, items: [
    { kind: 'post', target_id: 'p-spam', score: 0.93, labels: ['scam', 'spam'], sources: ['ml', 'report', 'rules'], gone: false, post: spam,
      user: { user_id: 7, username: 'quickcash99', frozen: false, avatar_url: null, risk: risk7 },
      flags: [flag(1, 'ml', 0.93, ['scam'], 'Selling followers and crypto scheme'), flag(2, 'rules', 1, ['scam', 'spam'], '3 links; scam words: buy followers, crypto, giveaway, telegram'),
        flag(3, 'report', 0.5, ['spam'], 'spam: keeps posting this', 'meera')] },
    { kind: 'comment', target_id: '42', score: 0.81, labels: ['harassment'], sources: ['ml'], gone: false,
      comment: { comment_id: 42, post_id: 'p1', content: 'nobody likes you, just quit', datetime_commented: ago(2) },
      user: { user_id: 3, username: 'troll_acc', frozen: false, avatar_url: null, risk: { score: 2, reasons: ['1 open auto-flag'] } },
      flags: [{ ...flag(4, 'ml', 0.81, ['harassment'], 'Insulting another user'), kind: 'comment', target_id: '42' }] },
  ] }],
  ['GET', /^\/admin\/users\/\d+/, { ...adminUser, bio: 'earn daily', date_of_birth: '2001-01-01', email_verified_at: null, followers: 0, following: 212,
    plan_valid_until: null, posts_recent: [spam], comments_recent: [{ comment_id: 50, post_id: 'p1', content: 'check my bio 💸', datetime_commented: ago(1) }],
    payments: [], flags: [flag(1, 'ml', 0.93, ['scam'], 'Selling followers')], actions: [], ai_prompts_24h: 0, exam_attempts: 0, active_sessions: 2 }],
  ['GET', /^\/admin\/users/, { total: 2, users: [adminUser, { ...adminUser, user_id: 1, username: 'aryan', fullname: 'Aryan Demo', email: 'aryan@example.com',
    email_verified: true, plan: 'pro', posts: 12, comments: 40, created_at: ago(40), risk: { score: 0, reasons: [] } }] }],
  ['GET', /^\/admin\/posts/, { total: 2, posts: [spam, adminPost('p-ok', 'aryan', 'Finally cracked the harmonic oscillator ladder operators', 0.04, [])] }],
  ['GET', /^\/admin\/audit/, { total: 2, actions: [
    { id: 2, admin: 'admin@example.com', action: 'delete_post', target_kind: 'post', target_id: 'p-old', detail: { reason: 'spam', author: 'quickcash99' }, created_at: ago(1) },
    { id: 1, admin: 'admin@example.com', action: 'freeze', target_kind: 'user', target_id: '5', detail: { reason: 'scam ring', username: 'freecoins' }, created_at: ago(3) }] }],
  ['POST', /^\/posts\/[^/]+\/report/, { reported: true }],
  ['DELETE', /^\/posts\/[^/]+$/, { deleted: true }],
];

// Languages (outsie GET /languages, POST /i18n/questions, PATCH /me/preferences)
const languages = { default: 'en', languages: [
  { code: 'en', name: 'English', native: 'English', disclaimer: {} },
  { code: 'hi-Latn', name: 'Hinglish', native: 'Hinglish (Hindi in English letters)', disclaimer: {
    badge: 'AI-translated', title: 'AI ne translate kiya hai',
    body: 'Yeh text official English paper se AI ne translate kiya hai. Translation mein kabhi kabhi meaning, terms ya numbers badal sakte hain. Exam mein English original hi maana jaata hai.',
    show_original: 'Original dekho', report: 'Galat translation report karo' } },
] };
const questionTexts = (_url, req) => {
  const { ids = [], lang = 'en', fields = [] } = JSON.parse(req?.postData() || '{}');
  if (lang === 'en') return { lang, questions: {} };
  if (fields.includes('question')) return { lang, questions: Object.fromEntries(ids.map((id, i) => [id, id.endsWith('NAT') ? {
    lang, translated: ['question'], ai_translated: i % 2 === 0,
    fields: { question: 'Ek dimension ke harmonic oscillator ke liye $\\frac{E_1}{E_0}$ nikalo.' } } : {
    lang, translated: ['options', 'question'], ai_translated: i % 2 === 0, option_labels: [4, 3, 2, 1],
    fields: { question: 'Potential $V(x) = \\tfrac{1}{2} m \\omega^2 x^2$ mein particle ke ground state ke baare mein kaunsa statement sahi hai?',
      options: ['Iska ek node hai', 'Yeh $\\Delta x\\, \\Delta p = \\hbar/2$ ko saturate karta hai', 'Iski energy $\\hbar\\omega/2$ hai', 'Iski energy zero hai'] } }])) };
  return { lang, questions: Object.fromEntries(ids.map((id, i) => [id, {
    lang, translated: ['explanation', 'hints'], ai_translated: i % 2 === 0,
    fields: { explanation: 'Is sawaal mein pehle energy levels likho: $E_n = n^2 E_1$. Phir ground state se compare karo.',
      hints: ['Pehle quantum number socho.'] } }])) };
};

// NCERT chapter notes (outsie GET /notes?group=, GET /notes/{id})
export const notesMe = { ...me, prefs: { ...me.prefs, exam_track: 'neet_ug' } };
const notesList = [
  { topic_id: 501, title: 'Units and Measurement', book: 'NCERT Physics, Class 11 (Part 1)', lang: 'en', langs: ['en', 'hi-Latn'] },
  { topic_id: 502, title: 'Motion in a Straight Line', book: 'NCERT Physics, Class 11 (Part 1)', lang: 'en', langs: ['en'] },
  { topic_id: 503, title: 'Laws of Motion', book: 'NCERT Physics, Class 11 (Part 1)', lang: 'en', langs: ['en'] },
];
const noteBody = String.raw`## Key ideas

- A body moves with **uniform acceleration** when $a$ is constant.
- The three equations of motion:

$$
v = u + at, \qquad s = ut + \tfrac{1}{2}at^2, \qquad v^2 = u^2 + 2as
$$

| Quantity | Symbol | SI unit |
|---|---|---|
| Displacement | $s$ | m |
| Velocity | $v$ | m s$^{-1}$ |
| Acceleration | $a$ | m s$^{-2}$ |

> **Exam tip:** the area under a $v$–$t$ graph is the displacement.
`;
const note = (url) => { const id = Number(new URL(url).pathname.split('/').pop()); const n = notesList.find((x) => x.topic_id === id) ?? notesList[0];
  return { ...n, topic: 'kinematics', markdown: noteBody, updated_at: ago(30) }; };

// Study group G1 public page (/g/<slug>) and the member view of the same group.
const groupMembers = [
  { username: 'aryan', fullname: 'Aryan Demo', avatar_url: null, role: 'owner', purple: { current: 12, longest: 21, scheduled_today: true, today_questions: 20, min_questions: 20, today_purple: true, today_status: 'done', has_schedules: true } },
  { username: 'meera', fullname: 'Meera Nair', avatar_url: null, role: 'member', purple: { current: 8, longest: 9, scheduled_today: true, today_questions: 11, min_questions: 20, today_purple: false, today_status: 'pending', has_schedules: true } },
  { username: 'riya', fullname: 'Riya Kapoor', avatar_url: null, role: 'member', purple: { current: 0, longest: 4, scheduled_today: false, today_questions: 0, min_questions: 20, today_purple: false, today_status: 'rest', has_schedules: true } },
];
export const publicGroup = {
  slug: 'neet-warriors-abc123', name: 'NEET Warriors', description: 'Daily 20 questions together before the boards. Physics, Chemistry, Biology.',
  visibility: 'public', track: 'neet_ug', member_count: 3, max_members: 20,
  creator: { username: 'aryan', fullname: 'Aryan Demo', avatar_url: null }, created_at: ago(20),
  card_url: '/public/groups/neet-warriors-abc123/card.png', private: false, invite_valid: true,
  members: groupMembers, combined_purple_days: 20,
};
export const myGroup = { ...publicGroup, id: 1, invite_code: null, me: { role: 'owner', joined_at: ago(2), brought: 2 },
  members: groupMembers.map((m, i) => ({ ...m, joined_at: ago(3 - i), brought: [2, 1, 0][i] ?? 0 })) };

// G5: invite-link growth for the owner (brought = members joined via the link, opens = link opens, conversion)
export const groupGrowth = {
  slug: 'neet-warriors-abc123', name: 'NEET Warriors', total_brought: 3, total_opens: 7, conversion: 0.429,
  members: [
    { username: 'aryan', fullname: 'Aryan Demo', avatar_url: null, role: 'owner', brought: 2, opens: 5, conversion: 0.4 },
    { username: 'meera', fullname: 'Meera Nair', avatar_url: null, role: 'member', brought: 1, opens: 2, conversion: 0.5 },
    { username: 'riya', fullname: 'Riya Kapoor', avatar_url: null, role: 'member', brought: 0, opens: 0, conversion: null },
  ],
};

// G5: best public groups on Explore
export const discoverGroups = [
  { slug: 'physics-posse-abc123', name: 'Physics Posse', description: 'Daily NEET physics drills and Sunday mocks.',
    track: 'neet_ug', member_count: 12, max_members: 20, combined_purple_days: 34,
    creator: { username: 'ishita', fullname: 'Ishita Rao', avatar_url: null },
    member_previews: [{ username: 'ishita', fullname: 'Ishita Rao', avatar_url: null }], created_at: ago(48) },
  { slug: 'jee-night-owls-def456', name: 'JEE Night Owls', description: 'Late-night problem solving for JEE Main.',
    track: 'jee_main', member_count: 5, max_members: 20, combined_purple_days: 9,
    creator: { username: 'kabir', fullname: 'Kabir Shah', avatar_url: null },
    member_previews: [{ username: 'kabir', fullname: 'Kabir Shah', avatar_url: null }], created_at: ago(30) },
];

// G2: posts written in the group (the group page feed; group-only and public) and the composer's picker.
export const groupPosts = [
  { post_id: 'gp-1', caption: 'Today: 20 questions before 9pm. Who is in?', post_category: 'Study Group',
    datetime_posted: ago(3), author_user_id: 2, author: 'meera', highlighted_by_author: false, is_liked: false,
    media_urls: [], audience: 'group', group_slug: 'neet-warriors-abc123', group_name: 'NEET Warriors' },
  { post_id: 'gp-2', caption: 'Biology doubts at 7pm today — bring your NCERT.', post_category: 'Study Group',
    datetime_posted: ago(26), author_user_id: 3, author: 'riya', highlighted_by_author: false, is_liked: true,
    media_urls: [], audience: 'public', group_slug: 'neet-warriors-abc123', group_name: 'NEET Warriors' },
];
export const myGroups = [{ slug: 'neet-warriors-abc123', name: 'NEET Warriors', description: publicGroup.description,
  visibility: 'public', track: 'neet_ug', member_count: 3, max_members: 20, role: 'member',
  creator: publicGroup.creator, joined_at: ago(2), created_at: ago(20) }];

// G3: the accountability board (members) — Meera is pending and can be nudged; Aryan and Riya cannot.
const dayAgo = (n) => new Date(Date.now() - n * 86400e3).toISOString().slice(0, 10);
export const groupBoard = {
  today: '2026-12-16', member_count: 3, max_members: 20,
  members: [
    { ...groupMembers[1], is_me: false, muted: false, nudgeable: true, nudged_today: false }, // Meera
    { ...groupMembers[0], is_me: true, muted: false, nudgeable: false, nudged_today: false, appealable_days: [] }, // Aryan (me)
    { ...groupMembers[2], is_me: false, muted: false, nudgeable: false, nudged_today: false, appealable_days: [dayAgo(1)] }, // Riya missed yesterday -> Ask why
  ],
};
export const myNudges = [];

// G4: Riya missed her purple day, the group asked why, she explained and the vote is open (Aryan can vote).
export const groupAppeals = [
  { id: 7, group_slug: 'neet-warriors-abc123', group_name: 'NEET Warriors', username: 'riya', fullname: 'Riya Kapoor',
    avatar_url: null, day: dayAgo(2), weekday: 'Tue', text: 'Fever, slept early. Back on the plan today.',
    status: 'open', reason: null, created_at: ago(26), opened_at: ago(20), decided_at: null,
    deadline: new Date(Date.now() + 30 * 3600e3).toISOString(),
    asked_by: { username: 'meera', fullname: 'Meera Nair', avatar_url: null }, is_mine: false, my_vote: null,
    can_explain: false, can_vote: true, tally: { yes: 1, no: 0, counted: 2, needed: 2, group_size: 3 } },
];
export const myAppeals = [];


// Learning path (GET /me/path, /me/path/lesson)
const lessonNode = (id, title, stars, answered, state) => ({ kind: 'lesson', topic_id: id, slug: `t${id}`, title, questions: 40,
  has_notes: id < 13, answered, correct: Math.round(answered * 0.8), accuracy: answered ? 80 : null, stars, state });
export const learningPath = {
  track: 'pg_physics',
  units: [
    { group: 'Quantum Mechanics', title: 'Quantum Mechanics', stars: 4, max_stars: 15, done: 2, lessons: 5, current: true, nodes: [
      lessonNode(11, 'Wave functions & operators', 3, 24, 'done'), lessonNode(12, 'Harmonic oscillator', 1, 6, 'done'),
      lessonNode(13, 'Angular momentum', 0, 0, 'current'), lessonNode(14, 'Hydrogen atom', 0, 0, 'upcoming'),
      { kind: 'checkpoint', topic_ids: [11, 12, 13, 14], title: 'Checkpoint', covers: ['Wave functions & operators', 'Harmonic oscillator', 'Angular momentum', 'Hydrogen atom'], state: 'upcoming' },
      lessonNode(15, 'Perturbation theory', 0, 0, 'upcoming')] },
    { group: 'Classical Mechanics', title: 'Classical Mechanics', stars: 0, max_stars: 9, done: 0, lessons: 3, current: true, nodes: [
      lessonNode(21, 'Lagrangian mechanics', 0, 0, 'current'), lessonNode(22, 'Central forces', 0, 0, 'upcoming'), lessonNode(23, 'Rigid bodies', 0, 0, 'upcoming')] },
  ],
  next: { group: 'Quantum Mechanics', topic_id: 13, title: 'Angular momentum' },
  today: { answered: 6, lessons: 1 }, totals: { stars: 4, max_stars: 24, done: 2, lessons: 8 }, rules: {},
};
const lq = (i, ans) => ({ id: `lq${i}`, type: 'MCQ', topic: 'Angular momentum', difficulty: 'easy',
  question: i === 0 ? 'What are the eigenvalues of $L^2$?' : `Which commutator is zero? (${i + 1})`,
  options: i === 0 ? [{ label: 1, value: '$\\hbar^2 l(l+1)$' }, { label: 2, value: '$\\hbar l$' }, { label: 3, value: '$\\hbar^2 l^2$' }, { label: 4, value: '$l(l+1)$' }]
    : [{ label: 1, value: '$[L^2, L_z]$' }, { label: 2, value: '$[L_x, L_y]$' }, { label: 3, value: '$[x, p_x]$' }, { label: 4, value: '$[L_z, x]$' }],
  answer_label: ans, explanation: i === 0 ? '*AI-written solution (not an official solution).*\n\n**Idea:** for orbital angular momentum, $L^2 Y_{lm} = \\hbar^2 l(l+1) Y_{lm}$.\nThe two numbers do different jobs:\n\n- $l$ fixes the length\n- $m$ fixes the $z$ part, with $M = \\begin{pmatrix}1&0\\\\0&-1\\end{pmatrix}$ for spin\n\n| State | Value |\n|---|---|\n| $|1,0\\rangle$ | $2\\hbar^2$ |\n| $|2,0\\rangle$ | $6\\hbar^2$ |\n\n**Answer:** $\\hbar^2 l(l+1)$' : '$L^2$ commutes with every component of $\\mathbf L$.' });
export const pathLesson = { kind: 'lesson', topic_ids: [13], config: { name: 'Angular momentum', duration_minutes: 15,
  sections: [{ name: 'Lesson', marking: { positive: 1, negative: 0 }, questions: [0, 1, 2, 3, 4].map((i) => lq(i, 1)) }] } };


// App-parity screens (2026-12-22): streak, tutor answers, weekly recap, mistake flashcards
const dayIso = (d) => new Date(Date.now() + d * 864e5).toLocaleDateString('en-CA');
const streak = {
  current: 6, longest: 11, today_done: false, at_risk: true, broken: false, lost: 0, today: dayIso(0),
  day_ends_at: new Date(Date.now() + 5.5 * 36e5).toISOString().replace('Z', ''), subject: 'Quantum Mechanics',
  days: [-1, -2, -3, -5, -6, -9, -10, -11, -12, -13, -14, -15].map(dayIso), frozen_days: [dayIso(-4)],
  milestones: [3, 7, 14, 30, 60, 100], next_milestone: 7, prev_milestone: 3,
  reward: { goal: 30, unlocked: false, days_left: 24, ai_prompts_per_hour: 20, tutor_threads: 5 },
  freezes: 1, freezes_max: 2, freeze_every: 7, freezes_used: 1,
};
const focusDays = [25, 50, 0, 75, 100, 40, 50].map((m, i) => ({ day: new Date(Date.now() - (6 - i) * 864e5).toISOString().slice(0, 10), focus_minutes: m, break_minutes: 10, sessions: Math.ceil(m / 25) }));
const focusStats = { days: focusDays, today: { focus_minutes: 50, break_minutes: 10, sessions: 2 }, week: { focus_minutes: 340, sessions: 14 }, streak_days: 4, recent: [], private: false };
const focusBoard = { scope: 'following', days: 7, private: false, rows: [
  { rank: 1, username: 'riya.k', fullname: 'Riya K', avatar_url: null, is_you: false, focus_minutes: 610, sessions: 24, stars: 31, done: 14 },
  { rank: 2, username: 'me', fullname: 'Me', avatar_url: null, is_you: true, focus_minutes: 340, sessions: 14, stars: 22, done: 9 }], you: null };
const streakFriends = [
  { username: 'riya.k', fullname: 'Riya K', streak: 14, today_done: true, is_you: false },
  { username: 'me', fullname: 'Me', streak: 6, today_done: false, is_you: true },
  { username: 'meghna.s', fullname: 'Meghna S', streak: 2, today_done: false, is_you: false },
];
const tutorAnswers = [{ id: 7, attempt_id: 'att-0', question_id: 'card-q1', exam_title: 'GATE Physics Mock',
  question: 'A particle in a box of width $L$: what is the ground-state energy?', preview: 'Start from $E_n = \\frac{n^2\\pi^2\\hbar^2}{2mL^2}$ and put $n = 1$. Your answer used $n = 0$, which is not allowed…', at: ago(2) }];
const cardQ = { id: 'card-q1', type: 'MCQ', topic: 'Quantum Mechanics', question: 'A particle in a 1D box of width $L$. Its ground-state energy is',
  options: [{ label: 0, value: '$0$' }, { label: 1, value: '$\\frac{\\pi^2\\hbar^2}{2mL^2}$' }, { label: 2, value: '$\\frac{\\pi^2\\hbar^2}{mL^2}$' }, { label: 3, value: '$\\frac{\\hbar^2}{2mL^2}$' }],
  answer_label: 1, explanation: 'The lowest allowed state is $n = 1$ ($n = 0$ gives $\\psi = 0$ everywhere), so $E_1 = \\frac{\\pi^2\\hbar^2}{2mL^2}$.' };
const attemptDetail = (url) => ({ ...attemptsList[0], attempt_id: url.split('/').pop().split('?')[0], tutor_questions: [],
  result: { id: 'r1', examName: 'GATE Physics Mock', date: Date.now(), score: 0, totalQuestions: 1, correctAnswers: 0, incorrectAnswers: 1, accuracy: 0,
    totalTimeTaken: 60, timePerTopic: {}, accuracyPerTopic: {}, swot: { strengths: [], weaknesses: [], opportunities: [], threats: [] },
    answers: [{ questionId: 'card-q1', type: 'MCQ', selectedOptionLabel: 0, isCorrect: false, timeSpent: 60 }],
    originalQuestions: [{ ...cardQ, shuffledOptions: cardQ.options }] } });
const recap = { id: 'pod-1', status: 'ready', model: 'template', lang: 'en', week_start: dayIso(-3), title: 'Your week in review', est_seconds: 420,
  script: { title: 'Your week in review', lang: 'en', voice_locale: 'en-IN', est_seconds: 420, questions: 2, segments: [
    { kind: 'intro', text: 'Hi! This week you answered 34 questions. Let us look at the two that tripped you up.' },
    { kind: 'topic', topic: 'Quantum Mechanics', text: 'First, quantum mechanics.', parts: [{ kind: 'question', question_id: 'card-q1', text: 'Question one. A particle in a box…',
      show: { n: 1, qtype: 'MCQ', stem: cardQ.question, picked: ['$0$'], right: ['$\\frac{\\pi^2\\hbar^2}{2mL^2}$'], misconception: 'Taking n = 0 as the ground state', explanation: cardQ.explanation,
        equations: [{ name: 'Box energy levels', latex: 'E_n = \\frac{n^2\\pi^2\\hbar^2}{2mL^2}' }] } }] },
    { kind: 'outro', text: 'That is it for this week. Keep your streak going!' },
  ] } };

export const routes = [
  // Report + block (2026-12-22, server #121)
  ['GET', /^\/me\/blocks$/, [{ username: 'spam_bot_42', fullname: 'Free Followers', avatar_url: null, blocked_at: '2026-12-21T10:00:00' }]],
  ['POST', /^\/(posts|comments|users)\/[^/]+\/report$/, { reported: true }],
  ['POST', /^\/users\/[^/]+\/block$/, { blocked: true }],
  ['GET', /^\/me\/streak\/friends$/, streakFriends],
  ['GET', /^\/me\/focus(\?|$)/, focusStats],
  ['POST', /^\/me\/focus$/, { saved: 1, skipped: 0, stats: focusStats }],
  ['GET', /^\/leaderboard\/(focus|path)(\?|$)/, focusBoard],
  ['GET', /^\/me\/streak$/, streak],
  ['PUT', /^\/me\/streak$/, (_url, req) => ({ ...streak, ...JSON.parse(req?.postData() || '{}') })],
  ['GET', /^\/me\/tutor-answers$/, tutorAnswers],
  ['POST', /^\/me\/podcasts\/weekly$/, recap],
  ['GET', /^\/me\/recall\?kind=question/, { total: 1, due: 1, learnt: 0, gaps: [1, 3, 7, 14, 30], cards: [] }],
  ['GET', /^\/exam-attempts\/[^/?]+$/, attemptDetail],
  ['POST', /^\/me\/schedules$/, { id: 2 }],
  ['PUT', /^\/me\/schedules\/\d+$/, { id: 1 }],
  ['GET', /^\/me\/path\/lesson/, pathLesson],
  ['GET', /^\/me\/path(\?.*)?$/, learningPath],
  ['GET', /^\/public\/groups\/[^/?]+(\?.*)?$/, publicGroup],
  ['GET', /^\/groups\/neet-warriors-abc123\/posts/, groupPosts],
  ['GET', /^\/groups\/neet-warriors-abc123\/board$/, groupBoard],
  ['GET', /^\/groups\/neet-warriors-abc123\/growth$/, groupGrowth],
  ['GET', /^\/explore\/groups/, discoverGroups],
  ['POST', /^\/groups\/neet-warriors-abc123\/nudge\/[^/]+$/, { ok: true, duplicate: false, recipient: 'meera' }],
  ['GET', /^\/groups\/neet-warriors-abc123\/appeals$/, groupAppeals],
  ['POST', /^\/groups\/neet-warriors-abc123\/appeals$/, groupAppeals[0]],
  ['POST', /^\/appeals\/\d+\/explain$/, (url, req) => ({ ...groupAppeals[0], text: JSON.parse(req?.postData() || '{}').text, my_vote: null })],
  ['POST', /^\/appeals\/\d+\/vote$/, (_url, req) => ({ ...groupAppeals[0], my_vote: JSON.parse(req?.postData() || '{}').vote })],
  ['GET', /^\/me\/appeals$/, myAppeals],
  ['GET', /^\/groups\/neet-warriors-abc123$/, myGroup],
  ['GET', /^\/groups\/mine$/, myGroups],
  ['GET', /^\/me\/nudges$/, myNudges],
  ['GET', /^\/notes\?/, notesList],
  ['GET', /^\/notes\/\d+/, note],
  ['GET', /^\/languages$/, languages],
  ['POST', /^\/i18n\/questions$/, questionTexts],
  ['PATCH', /^\/me\/preferences$/, (_url, req) => ({ prefs: { lang: 'en', ...JSON.parse(req?.postData() || '{}') } })],
  ['POST', /^\/translations\/report$/, { reported: true, reports: 1, hidden: false }],
  ...adminRoutes,
  ['POST', /^\/auth\/email\/link/, { access_token: 'test-token', token_type: 'bearer', user, created: false, next: null }],
  ['POST', /^\/exam-attempts\/[^/]+\/chat\/stream/, streamReply],
  ['GET', /^\/me\/stats/, stats],
  ['GET', /^\/trending/, [{ tag: '#ExamPrep', posts: 14 }, { tag: '#Physics', posts: 9 }, { tag: '#StudyGroup', posts: 4 }]],
  ['GET', /^\/ai\/skills/, { skills: [{ skill: 'physics', title: 'Physics', documents: 13 }, { skill: 'history', title: 'History', documents: 3 }, { skill: 'geography', title: 'Geography', documents: 2 }], default: 'physics' }],
  ['GET', /^\/ai\/chats/, { threads: [
    { attempt_id: 'att-0', question_id: 'q1', exam_title: 'GATE Physics Mock', question: 'Ground-state energy of $V = \\tfrac12 m\\omega^2 x^2$?', messages: 4, bytes: 2400, last_at: ago(5), last_preview: 'Because…' },
  ], usage: { threads: 2, bytes: 41000, max_threads: 10, max_bytes: 100000, plan: 'free' } }],
  ['GET', /^\/ai\/options/, { plan: 'free', allowed: false, efforts: ['auto', 'low', 'medium', 'high'],
    models: [{ id: 'gemini-flash-lite', label: 'Flash Lite · fastest', plan: 'pro', available: false },
      { id: 'gemini-flash', label: 'Gemini Flash · smarter', plan: 'pro', available: false },
      { id: 'heavy', label: 'Heavy · strongest (can take a minute)', plan: 'contributor', available: false }],
    byok: { allowed: false, per_hour: 300, note: 'Your key stays on this device.', providers: [
      { id: 'openai', api_type: 'openai', label: 'OpenAI', base_url: 'https://api.openai.com/v1', models_hint: 'model id' },
      { id: 'anthropic', api_type: 'anthropic', label: 'Anthropic (Claude)', base_url: 'https://api.anthropic.com', models_hint: 'claude-sonnet-5-5' }] },
    context: { passages: 8, chars: 16000, history_turns: 12 },
    upgrade: { code: 'ai_options', message: 'Choosing the model, the thinking level and using your own API key come with Pro or Contributor.', upgrade: true } }],
  ['GET', /^\/favorites\/equations/, [
    { id: 1, latex: 'E_0 = \\frac{\\hbar\\omega}{2}', display: true, skill: 'physics', context: 'Harmonic oscillator ground state', datetime_created: ago(2) },
    { id: 2, latex: '\\nabla \\cdot \\mathbf{E} = \\rho/\\varepsilon_0', display: false, skill: 'physics', context: "Gauss's law", datetime_created: ago(9) },
  ]],
  ['POST', /^\/favorites\/equations/, { id: 3, latex: 'x', display: false, datetime_created: ago(0) }],
  ['GET', /^\/billing\/status/, billing],
  ['GET', /^\/billing\/plans/, { currency: 'INR', plans: [
    { id: 'free', price: 0, days: null, limits: freeLimits },
    { id: 'pro', price: 99, days: 30, limits: { ai_prompts_per_hour: 60, tutor_threads: 1000, tutor_bytes: 25000000, media_bytes: 15000000 } }] }],
  ['GET', /^\/api\/question_bank\/topics$/, [{ name: 'Quantum Mechanics', slug: 'quantum_mechanics', count: 120 }, { name: 'Electrodynamics', slug: 'electrodynamics', count: 80 }]],
  ['GET', /^\/auth\/providers/, { supabase_url: null, providers: [] }],
  ['GET', /^\/api\/question_bank\/sample/, sample],
  ['GET', /^\/me\/review\/status/, { tracked: 12, due: 3, next_due_at: '2026-12-01T09:00:00' }],
  // Daily Review 2.0: due counts per kind, the equation cards (Phase 3) and self-grading
  ['GET', /^\/me\/recall\?due=true&kind=question/, { total: 9, due: 4, learnt: 1, cards: [] }],
  ['GET', /^\/me\/recall\?due=true&kind=equation/, { total: 3, due: 2, learnt: 0, cards: [] }],
  ['GET', /^\/me\/recall\?kind=equation/, { total: 3, due: 2, learnt: 0, gaps: [1, 3, 7, 14, 30], cards: [
    { id: 31, kind: 'equation', box: 0, due_at: '2026-01-01T00:00:00', learnt: false, lapses: 1, latex: 'M\\ddot u_s = K\\,(u_{s+1} + u_{s-1} - 2u_s)',
      data: { latex: 'M\\ddot u_s = K\\,(u_{s+1} + u_{s-1} - 2u_s)', name: 'Equation of motion of a monatomic chain', when: 'a 1D lattice of identical masses with nearest-neighbour springs', source: 'mistake' } },
    { id: 32, kind: 'equation', box: 1, due_at: '2026-01-02T00:00:00', learnt: false, lapses: 0, latex: 'E_0 = \\frac{\\hbar\\omega}{2}',
      data: { latex: 'E_0 = \\frac{\\hbar\\omega}{2}', name: null, when: 'Harmonic oscillator ground state', source: 'saved' } },
    { id: 33, kind: 'equation', box: 2, due_at: '2099-01-01T00:00:00', learnt: false, lapses: 0, latex: 'F = ma', data: { latex: 'F = ma', name: "Newton's second law", source: 'mistake' } },
  ] }],
  ['POST', /^\/me\/recall\/grade/, { id: 31, kind: 'equation', box: 1 }],
  ['GET', /^\/me\/misconceptions/, {
    days: 90, answered: 42,
    misconceptions: [
      { id: 'QM.ZERO_POINT', count: 3, label: 'forgets the zero-point energy and takes the ground state at zero' },
      { id: 'EM.IMAGE_SIGN', count: 2, label: 'uses the wrong sign for the image charge' },
    ],
    weakest_topics: [
      { topic: 'Electromagnetic Theory', correct: 2, attempted: 7, accuracy: 28.6 },
      { topic: 'Quantum Mechanics', correct: 6, attempted: 11, accuracy: 54.5 },
    ],
  }],
  ['GET', /^\/pyq\/papers$/, [
    { id: 'cbse_12_phy_2025', exam: 'CBSE_12', exam_name: 'CBSE Class 12', year: 2025, session: null, title: 'CBSE Class 12 Physics 2025', publisher: 'official', key_source: 'official', n_questions: 33, duration_minutes: 180 },
    { id: 'gate_2024', exam: 'GATE_PH', exam_name: 'GATE Physics', year: 2024, session: null, title: 'GATE Physics 2024', publisher: 'official', key_source: 'official', n_questions: 65, duration_minutes: 180 },
    { id: 'gate_2010', exam: 'GATE_PH', exam_name: 'GATE Physics', year: 2010, session: null, title: 'GATE Physics 2010', publisher: 'official', key_source: 'official', n_questions: 65, duration_minutes: 180 },
    { id: 'net_2025_03', exam: 'CSIR_NET_PS', exam_name: 'CSIR NET Physical Sciences', year: 2025, session: '03', title: 'CSIR NET Physical Sciences 2025 (Mar)', publisher: 'coaching', key_source: 'unofficial', n_questions: 75, duration_minutes: 180 },
  ]],
  ['GET', /^\/pyq\/papers\/cbse_12[^/]*written=1$/, {
    paper: { id: 'cbse_12_phy_2025', exam: 'CBSE_12', exam_name: 'CBSE Class 12', year: 2025, title: 'CBSE Class 12 Physics 2025', key_source: 'official' },
    config: { name: 'CBSE Class 12 Physics 2025', settings: { timerHours: 3, timerMinutes: 0, shuffleQuestions: false, shuffleOptions: false }, sections: [
      { id: 'c:0', name: 'Section A (+1)', marking: { positive: 1, negative: 0 }, questions: [
        { id: 'c_q1', type: 'MCQ', topic: 'Electrostatics', question: 'The SI unit of electric flux is', explanation: '',
          options: [{ label: 1, value: 'N m$^2$ C$^{-1}$' }, { label: 2, value: 'N C$^{-1}$' }], answer_label: 1 }] },
      { id: 'c:1', name: 'Section B (+2)', marking: { positive: 2, negative: 0 }, questions: [
        { id: 'c_q17', type: 'SUBJECTIVE', topic: 'Current Electricity', explanation_source: 'marking_scheme',
          question: 'A cell of emf $E$ and internal resistance $r$ gives 0.5 A through 9 $\\Omega$ and 0.25 A through 19 $\\Omega$. Find $E$ and $r$.',
          explanation: '$E = I(R + r)$ **[½]**\n\n$0.5(9 + r) = 0.25(19 + r)$ **[½]**\n\n$r = 1\\ \\Omega$ **[½]**\n\n$E = 5$ V **[½]**' }] }] } }],
  ['POST', /^\/pyq\/questions\/[^/]+\/check$/, { score: 1.5, out_of: 2, unreadable: null, feedback: 'You set up both equations well. Next time, write the unit with the final answer.',
    steps: [{ point: 'Formula $E = I(R + r)$', marks: 0.5, got: 0.5, why: 'Right formula.' }, { point: 'Two equations', marks: 0.5, got: 0.5, why: 'Both are correct.' },
      { point: '$r = 1\\ \\Omega$', marks: 0.5, got: 0.5, why: 'Correct value.' }, { point: '$E = 5$ V', marks: 0.5, got: 0, why: 'You did not work out $E$.' }],
    quota: { limit: 60, used: 1, remaining: 59, window_seconds: 3600, resets_at: null } }],
  ['GET', /^\/pyq\/papers\/[^/?]+/, () => ({
    paper: { id: 'gate_2010', exam: 'GATE_PH', exam_name: 'GATE Physics', year: 2010, title: 'GATE Physics 2010', key_source: 'official' },
    config: { name: 'GATE Physics 2010', settings: { timerHours: 3, timerMinutes: 0, shuffleQuestions: false, shuffleOptions: false },
      sections: [{ id: 'gate_2010:0', name: 'Physics (+1/−0.3333)', marking: { positive: 1, negative: 1 / 3 }, questions: [
        { id: 'gate_2010_q04', type: 'MCQ', topic: 'Mathematical Methods', explanation: '',
          question: 'If $f(x) = \\begin{cases} 0 & x < 3 \\\\ x-3 & x \\ge 3 \\end{cases}$ then the Laplace transform of $f(x)$ is',
          options: [{ label: 1, value: '$s^{-2}e^{3s}$' }, { label: 2, value: '$s^{2}e^{-3s}$' }, { label: 3, value: '$s^{-2}$' }, { label: 4, value: '$s^{-2}e^{-3s}$' }],
          answer_label: 4 },
        { id: 'gate_2010_q05', type: 'MCQ', topic: 'Solid State Physics', explanation: '',
          question: 'The valence electrons do not directly determine the following property of a metal.',
          options: [{ label: 1, value: 'Electrical conductivity' }, { label: 2, value: 'Thermal conductivity' }, { label: 3, value: 'Shear modulus' }, { label: 4, value: 'Metallic lustre' }],
          answer_label: 3 },
      ] }] },
  })],
  ['GET', /^\/ai\/quota/, { limit: 10, used: 3, remaining: 7, window_seconds: 3600, resets_at: null }],
  ['GET', /^\/me\/schedules$/, {
    purple: { current: 3, longest: 5, min_questions: 11, scheduled_today: true, today_questions: 4, today_purple: false, has_schedules: true },
    schedules: [{
      id: 1, title: 'Quantum Mechanics practice', active: true, summary: 'Mon, Wed, Fri at 7:00 PM', next_day: null, today_scheduled: true,
      today: null, exam: { kind: 'subject', ref: 'Quantum Mechanics', count: 25 },
      history: [-2, -4, -7, -9, -11].map((d, i) => ({ day: new Date(Date.now() + d * 864e5).toLocaleDateString('en-CA'), status: ['purple', 'done', 'delayed', 'purple', 'frozen'][i], questions: [25, 6, 0, 20, 0][i] })),
    }],
  }],
  ['GET', /^\/exam-attempts\?/, attemptsList],
  ['POST', /^\/exam-attempts$/, { ...attemptsList[0], attempt_id: 'att-1', exam_title: 'Quantum Mechanics · quick practice' }],
  ['GET', /^\/exam-attempts\/[^/]+\/chat/, []],
  ['POST', /^\/exam-attempts\/[^/]+\/chat/, chatReply],
  ['GET', /^\/pariksha\?page=/, [
    { exam_id: 'c1', exam_title: 'Mathematical Methods – Complex Analysis Drill', datetime_uploaded: ago(100) },
    { exam_id: 'c2', exam_title: 'Statistical Mechanics: Ensembles and Partition Functions (long title to test truncation on phones)', datetime_uploaded: ago(200) },
  ]],
  ['GET', /^\/dashboard\/\d+/, posts.filter((p) => p.author_user_id === 1)],
  ['GET', /^\/feed/, posts],
  ['GET', /^\/users\/[^/]+\/posts\/\d+/, posts.filter((p) => p.author_user_id === 1)],
  ['GET', /^\/users\/search\?/, searchResults],
  ['GET', /^\/me$/, me],
  ['GET', /^\/me\/email-news$/, { subscribed: true }],
  ['GET', /^\/api\/exam_presets$/, []],
  ['PUT', /^\/me$/, me],
  ['GET', /^\/users\/[^/]+$/, profile],
  ['GET', /^\/follow-requests/, followRequests],
  ['GET', /^\/posts\/p\d$/, posts[0]],
  ['GET', /^\/posts\/[^/]+\/comments\/\d+/, comments],
  ['GET', /^\/posts\/[^/]+\/likes\/\d+/, []],
  ['GET', /^\/pariksha(\?|$)/, []],
  ['GET', /^\/api\/question_bank\/groups/, ['pg_physics']],
];
