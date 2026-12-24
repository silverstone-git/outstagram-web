// Builds nothing: serves ../dist under BASE, fakes the API, and screenshots each screen at
// phone + desktop size. Output: e2e/out/<viewport>-<screen>.png and e2e/out/report.json.
// Usage: node e2e/screens.mjs   (env: BASE=/outstagram/, API=<VITE_API_BASE_URL used for the build>)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { notesMe, routes, user } from './fixtures.mjs';
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = '1'; // the fake API also answers sw.js
const { chromium } = await import('playwright');

const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(here, '../dist');
const OUT = path.resolve(here, 'out');
const BASE = process.env.BASE || '/';
const API = new URL(process.env.API || 'http://localhost:3000');
fs.mkdirSync(OUT, { recursive: true });

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
let offline = false; // the 'offline' screens: the server and the fake API stop answering
const server = http.createServer((req, res) => {
  if (offline) { req.socket.destroy(); return; }
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!p.startsWith(BASE)) { res.writeHead(404).end(); return; }
  let f = path.join(DIST, p.slice(BASE.length));
  if (!f.startsWith(DIST)) { res.writeHead(403).end(); return; }
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIST, 'index.html');
  res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
const PORT = Number(process.env.PORT || 4173); // set it to run two groups of screens side by side
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${PORT}`;

const viewports = {
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  tablet: { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, hasTouch: true },
  desktop: { viewport: { width: 1280, height: 800 } },
  ...(process.env.SMALL ? { small: { viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } } : {}),
};
const nav = (label) => async (page) => {
  await page.getByRole('button', { name: label, exact: true }).click();
  await page.waitForLoadState('networkidle');
};
const giveAge = async (p, dob) => { await p.locator('#birth-date-input').fill(dob); await p.getByTestId('birth-date-save').click(); };
const KID = `${new Date().getFullYear() - 14}-06-15`;
/** Under 18, no account: every request to the API must only fetch (translated text is a lookup by question id). */
const asKid = async (p, track = 'PG Physics') => {
  const sent = [];
  p.on('request', (r) => { if (r.url().startsWith(API.origin) && r.method() !== 'GET' && !r.url().endsWith('/i18n/questions')) sent.push(`${r.method()} ${r.url()}`); });
  await p.getByTestId('under-18').click(); await giveAge(p, KID); await p.getByTestId('under-18-go').click();
  await p.getByTestId('guest-study').waitFor(); await p.getByRole('dialog').getByText(track, { exact: true }).click();
  await p.getByRole('dialog').waitFor({ state: 'hidden' });
  return sent;
};
const fresh = async (p) => {
  let prefs = { lang: 'en' };
  await p.context().route('**/me', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ...notesMe, prefs }) }));
  await p.context().route('**/me/preferences', (r) => { prefs = { ...prefs, ...(r.request().postDataJSON()?.prefs ?? r.request().postDataJSON()) }; return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ prefs }) }); });
  await p.reload({ waitUntil: 'networkidle' }); await p.getByTestId('onboarding').waitFor();
};
const startPractice = async (page) => {
  await nav('Exams')(page);
  await page.getByRole('button', { name: 'Quantum Mechanics', exact: true }).click();
  await page.getByText('Q1', { exact: false }).first().waitFor();
};
// Questions are shuffled, so answer whatever type comes up.
const adminOpen = (after) => async (p) => {
  await p.evaluate(() => sessionStorage.setItem('outsie_admin_token', JSON.stringify({ token: 'admin-token', email: 'admin@example.com',
    expires_at: new Date(Date.now() + 7200e3).toISOString() })));
  await p.goto(ORIGIN + BASE + 'admin/', { waitUntil: 'networkidle' });
  await p.getByText('Review queue').first().waitFor();
  if (after) await after(p);
  await p.waitForTimeout(300);
};
const adminTab = (name) => adminOpen(async (p) => { await p.getByRole('tab', { name: new RegExp(`^${name}`) }).click(); await p.waitForLoadState('networkidle'); });
const answerCurrent = async (page) => {
  if (await page.getByRole('radio').count()) await page.getByRole('radio').nth(1).click();
  else if (await page.getByRole('checkbox').count()) await page.getByRole('checkbox').nth(1).click();
  else await page.locator('input[inputmode=decimal]').fill('3');
};
const openWritten = async (p) => {
  await p.context().route('**/me', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ...notesMe, prefs: { ...notesMe.prefs, exam_track: 'cbse_board_exam_12' } }) }));
  await p.reload({ waitUntil: 'networkidle' });
  await nav('Exams')(p);
  await p.getByRole('tab', { name: /Past papers/ }).click();
  await p.getByRole('button', { name: /^CBSE Class 12 Physics 2025/ }).click();
  await p.getByRole('radio').first().click(); await p.getByRole('button', { name: 'Next' }).click();
  await p.getByTestId('written-input').waitFor();
};
const answerAndSubmit = async (page) => {
  await startPractice(page);
  await answerCurrent(page);
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Finish', exact: true }).first().click();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByText('Score', { exact: true }).waitFor();
  await page.waitForLoadState('networkidle');
};
// [name, signed-in?, steps]. Steps drive the real UI; only the public pages are opened by URL.
const screens = [
  ['landing', false, null],
  ['landing-answer', false, async (p) => { await p.getByTestId('try-zero').click(); await p.getByTestId('try-answer').getByText('gravity never switches off').waitFor(); }],
  // every scene of the scroll story shows when its text is read
  ['landing-story', false, async (p) => {
    const steps = p.locator('.lp-step'); const n = await steps.count(); if (n < 5) throw new Error('story steps: ' + n);
    for (let i = 0; i < n; i++) {
      await steps.nth(i).evaluate((e) => { const small = innerWidth < 768, b = e.getBoundingClientRect(); scrollBy(0, small ? b.top - innerHeight * 0.7 : b.top + b.height / 2 - innerHeight / 2); });
      await p.waitForTimeout(1700);
      const on = await p.locator('.lp-scene').evaluateAll((a) => a.findIndex((e) => e.classList.contains('is-on')));
      if (on !== i) throw new Error(`step ${i} shows scene ${on}`);
      await p.screenshot({ path: path.join(OUT, `${p.viewportSize().width}-story-${i}.png`) });
    }
  }],
  ['landing-offline', false, async (p) => { await p.getByTestId('airplane').click(); await p.getByText('Needs internet').waitFor(); await p.getByTestId('free-offline').scrollIntoViewIfNeeded(); }],
  ['site-language', false, async (p) => { await p.getByTestId('site-language').selectOption('hi'); await p.waitForFunction(() => document.documentElement.lang === 'hi'); await p.getByTestId('hero').waitFor(); }],
  // hovering (or opening) anything keeps its text readable: every visible button and link on three pages, by contrast ratio
  ['hover', true, async (p) => {
    if (p.viewportSize().width < 1000) return;
    const bad = [];
    for (const page of ['Home', 'Exams', 'Profile']) {
      await nav(page)(p);
      for (const b of (await p.locator('button:visible:not([disabled]), a:visible').all()).slice(0, 45)) {
        if (!(await b.hover({ timeout: 700 }).then(() => true, () => false))) continue;
        await p.waitForTimeout(230);
        const r = await b.evaluate((el) => {
          const cv = document.createElement('canvas'); cv.width = cv.height = 1; const g = cv.getContext('2d', { willReadFrequently: true });
          const layers = []; for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e); if (e === el && c.backgroundImage.includes('color-mix')) layers.push(c.backgroundImage.match(/color-mix.*?\)(?= 0)/)?.[0]); layers.push(c.backgroundColor); }
          const lum = () => { const d = g.getImageData(0, 0, 1, 1).data, f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(d[0]) + 0.7152 * f(d[1]) + 0.0722 * f(d[2]); };
          for (const l of layers.reverse()) if (l) { g.fillStyle = l; g.fillRect(0, 0, 1, 1); }
          const back = lum(); g.fillStyle = getComputedStyle(el).color; g.fillRect(0, 0, 1, 1); const text = lum();
          return { ratio: (Math.max(back, text) + 0.05) / (Math.min(back, text) + 0.05), name: (el.innerText || el.ariaLabel || '').slice(0, 30), hovered: el.matches(':hover'), layer: getComputedStyle(el).getPropertyValue('--state') };
        });
        if (r.hovered && r.ratio < 4) bad.push(`${page}: "${r.name}" ${r.ratio.toFixed(1)}`);
      }
    }
    if (bad.length) throw new Error('hard to read when hovered: ' + bad.join('; '));
    await nav('Home')(p); await p.locator('[data-slot=button]:visible').first().hover();
  }],
  // first sign-in: language, exam, done; a new language re-renders the site and must not go back a step
  ['onboarding', true, async (p) => { await fresh(p); await p.getByTestId('ob-lang-hi-Latn').click(); await p.getByText('Namaste!').waitFor(); }],
  ['onboarding-exam', true, async (p) => { await fresh(p); await p.getByTestId('ob-lang-hi-Latn').click(); await p.getByTestId('onboarding-next').click();
    await p.getByTestId('track-school_class_6').click(); }],
  ['onboarding-done', true, async (p) => { await fresh(p); await p.getByTestId('onboarding-next').click(); await p.getByTestId('track-jee_main').click();
    await p.getByTestId('onboarding-finish').click(); await p.getByTestId('onboarding-go').waitFor(); }],
  ['login', false, async (p) => { await p.getByRole('button', { name: 'Log in' }).click(); await p.getByText('By continuing you agree').waitFor(); }],
  ['pricing', false, async (p) => { await p.goto(ORIGIN + BASE + 'pricing/', { waitUntil: 'networkidle' }); await p.getByText('Pro pass', { exact: true }).waitFor(); }],
  ['refunds', false, async (p) => { await p.goto(ORIGIN + BASE + 'refunds/', { waitUntil: 'networkidle' }); }],
  ['magic-link', false, async (p) => { await p.goto(ORIGIN + BASE + 'signin/?h=' + 'ab'.repeat(28), { waitUntil: 'networkidle' }); await p.getByText('Finish signing in').waitFor(); }],
  ['magic-link-done', false, async (p) => {
    await p.goto(ORIGIN + BASE + 'signin/?h=' + 'ab'.repeat(28), { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'Continue to Outstagram' }).click();
    await giveAge(p, '1999-03-04'); // a new address would make an account
    await p.getByRole('button', { name: 'Home', exact: true }).waitFor();
    if (new URL(p.url()).search) throw new Error('link params left in the URL: ' + p.url());
  }],
  // Age first, then an account; under 18: no account, nothing stored on the server (lib/age.ts)
  ['age-ask', false, async (p) => { await p.getByRole('button', { name: 'Log in' }).click(); await p.getByRole('tab', { name: 'Register' }).click();
    await p.getByText('Section 9 of India').waitFor(); }],
  ['register', false, async (p) => { await p.getByRole('button', { name: 'Log in' }).click(); await p.getByRole('tab', { name: 'Register' }).click();
    await giveAge(p, '1999-03-04'); await p.getByTestId('register-dob').waitFor(); await p.getByText('1999-03-04').waitFor(); }],
  ['under-18', false, async (p) => { await p.getByTestId('under-18').click(); await giveAge(p, KID); await p.getByText('stay in this browser').waitFor(); }],
  ['guest-home', false, async (p) => { await asKid(p, 'NEET UG'); await p.getByText('Practise a subject').waitFor(); await p.getByRole('button', { name: 'Why?' }).click();
    for (const t of ['Community exams', 'AI tutor', 'Study plans']) if (await p.getByText(t, { exact: true }).count()) throw new Error('shown without an account: ' + t);
    await p.reload({ waitUntil: 'networkidle' }); await p.getByText('Preparing for NEET UG').waitFor();
    // Cloudflare's analytics script (added to every page on the live site) must not run for under-18s
    const ran = await p.evaluate(() => new Promise((done) => { const s = document.createElement('script'); s.src = 'https://static.cloudflareinsights.com/beacon.min.js';
      s.onload = () => done(true); s.onerror = () => done(false); document.addEventListener('securitypolicyviolation', () => done(false)); document.body.append(s); }));
    if (ran) throw new Error('analytics ran for an under-18'); }],
  ['guest-result', false, async (p) => {
    const sent = await asKid(p);
    await p.getByRole('button', { name: 'Quantum Mechanics', exact: true }).click(); await p.getByText('Q1', { exact: false }).first().waitFor();
    await answerCurrent(p); await p.getByRole('button', { name: 'Next' }).click(); await p.getByRole('button', { name: 'Finish', exact: true }).first().click();
    await p.getByRole('button', { name: 'Submit', exact: true }).click(); await p.getByText('Score', { exact: true }).waitFor();
    await p.locator('article button').first().click(); await p.waitForLoadState('networkidle');
    if (await p.getByText('Ask the AI tutor').count()) throw new Error('tutor offered without an account');
    if (await p.getByTestId('ask-other-ai').count()) { // only under a missed question
      const url = new URL(await p.getByTestId('ask-chatgpt').getAttribute('href')); const said = url.searchParams.get('q');
      for (const part of ['Question: ', 'My answer: ', 'Correct answer: ']) if (!said.includes(part)) throw new Error('prompt lacks ' + part);
      if (!(await p.getByTestId('ask-claude').count()) || !(await p.getByText('Claude is for adults (18+)').count())) throw new Error('Claude link or its 18+ note missing');
      await p.getByTestId('ask-other-ai').scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(OUT, 'ask-other-ai.png') });
    } else if (!(await p.locator('article .bg-primary\\/20').count())) throw new Error('no AI app links under a missed question');
    await p.getByRole('button', { name: 'Back to exams' }).click(); await p.getByTestId('guest-results').waitFor();
    await p.getByTestId('focus-chip').click(); await p.getByTestId('focus-start').click(); await p.getByTestId('focus-stop').click(); await p.waitForTimeout(300);
    await p.getByRole('button', { name: 'Learn' }).click(); await p.getByTestId('guest-results').scrollIntoViewIfNeeded();
    if (sent.length) throw new Error('sent something: ' + sent.join(', ')); }],
  ['offline', false, async (p) => { // the site without internet: save a paper, cut the server and the API, open it
    const sent = await asKid(p);
    await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 });
    await p.getByText('Past papers', { exact: true }).first().click();
    await p.getByTestId('save-gate_2010').click(); await p.locator('[data-testid=save-gate_2010][data-saved=true]').waitFor();
    await p.waitForTimeout(500);
    offline = true; await p.context().setOffline(true); await p.reload();
    await p.getByTestId('offline-note').waitFor(); await p.getByTestId('pyq-papers').waitFor();
    await p.getByText('Saved. GATE').waitFor({ state: 'hidden' }); await p.screenshot({ path: path.join(OUT, 'offline-home.png') });
    await p.getByText('GATE Physics 2024', { exact: true }).click(); await p.getByText('Open it once with internet').waitFor(); // never opened
    await p.getByText('GATE Physics 2010', { exact: true }).click(); await p.getByText('Q1', { exact: false }).first().waitFor();
    if (await p.evaluate(() => document.fonts.ready.then(() => [...document.fonts].filter((f) => f.status === 'error').length))) throw new Error('a font is missing offline');
    if (sent.length) throw new Error('sent something: ' + sent.join(', ')); }],
  ['offline-result', true, async (p) => { // a result finished without internet reaches the account later
    await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 }); await startPractice(p);
    await answerCurrent(p); offline = true; await p.context().setOffline(true);
    await p.getByRole('button', { name: 'Finish', exact: true }).first().click(); await p.getByRole('button', { name: 'Submit', exact: true }).click();
    await p.getByText('This result is kept in this browser').waitFor(); await p.screenshot({ path: path.join(OUT, 'offline-result-kept.png') });
    const got = p.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/exam-attempts'));
    offline = false; await p.context().setOffline(false); await got;
    await p.getByText('Saved the results you got while offline.').waitFor();
    if (await p.evaluate(() => localStorage.getItem('unsent_attempts'))) throw new Error('still waiting to be sent'); }],
  ['guest-revise', false, async (p) => { // flashcards, saved equations and streak live in this browser
    const sent = await asKid(p);
    await p.getByText('Study streak: 0').waitFor();
    await p.getByRole('button', { name: 'Quantum Mechanics', exact: true }).click(); await p.getByText('Q1', { exact: false }).first().waitFor();
    await answerCurrent(p); await p.getByRole('button', { name: 'Finish', exact: true }).first().click();
    await p.getByRole('button', { name: 'Submit', exact: true }).click(); await p.getByText('Score', { exact: true }).waitFor();
    await p.evaluate(() => { // whichever option it was, make it a missed one with an equation in the question
      const l = JSON.parse(localStorage.getItem('guest_results')); const r = l[0].result; const a = r.answers.find((x) => x.selectedOptionLabel != null || x.selectedOptionLabels?.length || x.enteredAnswer);
      a.isCorrect = false; r.originalQuestions.find((q) => q.id === a.questionId).question = 'What does $E = mc^2$ say?'; localStorage.setItem('guest_results', JSON.stringify(l)); });
    await p.reload({ waitUntil: 'networkidle' }); await p.getByText('Study streak: 1').waitFor();
    await p.screenshot({ path: path.join(OUT, 'guest-revise-home.png'), fullPage: true });
    await p.getByTestId('guest-flashcards').click(); await p.getByTestId('question-card').locator('.katex-html .mord').first().click({ button: 'right' });
    await p.getByRole('button', { name: 'Save equation' }).click(); await p.getByRole('dialog').waitFor({ state: 'hidden' });
    await p.getByTestId('question-card-show').click(); await p.screenshot({ path: path.join(OUT, 'guest-flashcard.png'), fullPage: true });
    await p.getByTestId('question-card-good').click(); await p.getByText('Well done!').waitFor(); await p.getByRole('button', { name: 'Study' }).click();
    await p.getByTestId('guest-formulas').getByText('1 to revise now').waitFor(); await p.getByTestId('guest-flashcards').getByText('Nothing to revise right now').waitFor();
    await p.getByTestId('guest-formulas').click(); await p.getByTestId('formula-back').waitFor(); await p.screenshot({ path: path.join(OUT, 'guest-formula.png'), fullPage: true });
    await p.getByTestId('formula-good').click(); await p.getByText('Well done!').waitFor();
    await p.reload({ waitUntil: 'networkidle' }); await p.getByTestId('guest-formulas').getByText('Nothing to revise right now').waitFor();
    if (sent.length) throw new Error('sent something: ' + sent.join(', '));
    const left = await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('guest_')).length);
    if (left < 4) throw new Error('not kept in the browser'); }],
  ['under-18-account', true, async (p) => {
    let gone = null;
    await p.context().route('**/me', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ...notesMe, prefs: { ...notesMe.prefs, onboarded: true }, needs_birth_date: true, social: { enabled: false, reason: 'age_needed' } }) }));
    await p.context().route('**/me/delete', (r) => { gone = JSON.parse(r.request().postData()); return r.fulfill({ contentType: 'application/json', body: '{"deleted": true}' }); });
    await p.context().route('**/me/birth-date', () => { throw new Error('an under-18 date was sent'); });
    await p.reload({ waitUntil: 'networkidle' }); await giveAge(p, KID); await p.getByTestId('under-18-delete').waitFor();
    await p.screenshot({ path: path.join(OUT, 'under-18-delete.png') });
    if (gone) throw new Error('deleted before the second tap');
    await p.getByTestId('under-18-go').click(); await p.getByTestId('guest-study').waitFor();
    if (gone?.confirm_username !== user.username) throw new Error(JSON.stringify(gone)); }],
  ['contact', false, async (p) => { await p.goto(ORIGIN + BASE + 'contact/', { waitUntil: 'networkidle' }); }],
  // Study-group invite page beforehand: signed out ("Log in to join") and as a member ("You're in!")
  ['group', false, async (p) => {
    await p.goto(ORIGIN + BASE + 'g/neet-warriors-abc123?ref=riya', { waitUntil: 'networkidle' });
    await p.getByText('Meera Nair').waitFor();
  }],
  ['group-joined', true, async (p) => {
    await p.goto(ORIGIN + BASE + 'g/neet-warriors-abc123?ref=riya', { waitUntil: 'networkidle' });
    await p.getByText("You're in!").waitFor();
    await p.getByText('Today: 20 questions before 9pm. Who is in?').waitFor(); // G2 group feed
    await p.getByText("Today's board").waitFor(); // G3 board + Nudge for pending Meera
    await p.getByRole('button', { name: 'Nudge' }).waitFor();
    await p.getByRole('heading', { name: 'Appeals', exact: true }).waitFor(); // G4 appeal card: explanation + vote buttons
    await p.getByRole('button', { name: /Reinstate/ }).waitFor();
    await p.getByRole('button', { name: 'Ask why' }).waitFor(); // Riya's missed day, still inside 48 h
    await p.getByText('You brought 2 friends').waitFor(); // G5: the join box counts the friends I brought
    await p.getByRole('heading', { name: 'Friends brought in', exact: true }).waitFor(); // G5: owner-only panel (no funnel metrics)
  }],
  ['home', true, nav('Home')],
  ['home-light', true, async (p) => { await nav('Home')(p); await p.getByRole('switch', { name: /light mode/i }).first().click(); await p.waitForTimeout(300); }],
  ['explore', true, async (p) => {
    await nav('Explore')(p);
    await p.getByRole('heading', { name: 'Best study groups' }).waitFor(); // G5: best public groups
    await p.getByText('Physics Posse').waitFor();
  }],
  ['new-post', true, nav('New post')],
  ['profile', true, nav('Profile')],
  // Languages Phase 3: site text in another language (longer words / other scripts must still fit)
  ['landing-hindi', false, async (p) => { await p.evaluate(() => localStorage.setItem('ui_lang', 'hi')); await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(300); }],
  ['profile-tamil', true, async (p) => { await nav('Profile')(p); await p.evaluate(() => localStorage.setItem('ui_lang', 'ta')); await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(500); }],
  ['exams', true, nav('Exams')],
  ['exam-picker', true, async (p) => { await nav('Exams')(p); await p.getByRole('button', { name: /Preparing for/ }).click({ timeout: 5000 }); for (const c of [9, 8, 7, 6]) await p.getByText(`Class ${c}`, { exact: true }).first().waitFor({ timeout: 5000 }); await p.waitForTimeout(400); }],
  // Learning path (2026-12-21): units of chapter nodes, a chapter sheet, then a 5-question lesson
  ['exams-path', true, async (p) => { await nav('Exams')(p); await p.getByTestId('learning-path').getByTestId('unit-0').waitFor(); }],
  ['exams-review', true, nav('Exams')],
  // App parity (2026-12-22): streak page, tutor answers, flashcards, weekly recap, plan editor, my groups
  ['focus-timer', true, async (p) => { await nav('Exams')(p); await p.getByTestId('focus-chip').click(); await p.getByTestId('focus-stats').waitFor(); await p.getByTestId('focus-boards').getByText('Riya K').waitFor();
    await p.getByTestId('focus-start').click(); await p.waitForTimeout(1600); const t = await p.getByTestId('focus-clock').innerText(); if (!/^24:5\d$/.test(t)) throw new Error(`clock shows ${t}`); await p.getByTestId('focus-pause').click(); await p.getByText('Paused').waitFor(); }],
  ['focus-done', true, async (p) => { // a block that ends: one upload, then the break is offered
    const sent = []; p.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/me/focus')) sent.push(...JSON.parse(r.postData()).sessions); });
    await p.evaluate(() => localStorage.setItem('focus_timer_v1', JSON.stringify({ kind: 'focus', minutes: 25, startedAt: Date.now() - 1497e3, endsAt: Date.now() + 3e3, leftMs: 0, label: null, done: 0, next: 'focus', id: 'e2e-block-0001' })));
    await p.reload({ waitUntil: 'networkidle' }); await nav('Exams')(p); await p.getByTestId('focus-chip').click();
    await p.getByTestId('focus-finished').getByText('5-minute break').waitFor({ timeout: 8000 }); await p.waitForTimeout(600);
    if (sent.length !== 1 || sent[0].minutes !== 25 || sent[0].client_id !== 'e2e-block-0001') throw new Error(`uploads: ${JSON.stringify(sent)}`); }],
  ['streak', true, async (p) => { await nav('Exams')(p); await p.getByTestId('streak-chip').click(); await p.getByTestId('streak-calendar').waitFor(); }],
  ['tutor-answers', true, async (p) => { await nav('Exams')(p); await p.getByTestId('tutor-answers').waitFor(); }],
  ['flashcards', true, async (p) => {
    await nav('Exams')(p); await p.getByTestId('open-flashcards').click();
    await p.getByTestId('question-card-show').click(); await p.getByTestId('question-card-back').waitFor();
  }],
  ['recap', true, async (p) => { await nav('Exams')(p); await p.getByTestId('open-recap').click(); await p.getByTestId('recap-play').waitFor(); }],
  ['plan-editor', true, async (p) => {
    await nav('Exams')(p); await p.getByTestId('plan-edit').click(); await p.getByTestId('plan-editor').waitFor(); await p.waitForTimeout(300);
  }],
  ['my-groups', true, async (p) => { await nav('Profile')(p); await p.getByTestId('my-groups').getByText('NEET Warriors').scrollIntoViewIfNeeded(); }],
  // Report + block (2026-12-22): blocked accounts on Profile (report dialog: report-post)
  ['blocked-accounts', true, async (p) => { await nav('Profile')(p); await p.getByTestId('blocked-accounts').scrollIntoViewIfNeeded(); }],
  ['path-node', true, async (p) => { await nav('Exams')(p); await p.getByTestId('node-12').click(); await p.getByRole('dialog').waitFor(); }],
  ['lesson-question', true, async (p) => {
    await nav('Exams')(p); await p.getByTestId('path-continue').click(); await p.getByTestId('lesson-runner').waitFor();
    await p.getByRole('radio').first().click();
  }],
  ['lesson-feedback', true, async (p) => {
    await nav('Exams')(p); await p.getByTestId('path-continue').click(); await p.getByTestId('lesson-runner').waitFor();
    await p.getByRole('radio').nth(1).click(); await p.getByTestId('lesson-check').click(); await p.getByTestId('lesson-continue').waitFor();
  }],
  ['lesson-done', true, async (p) => {
    await nav('Exams')(p); await p.getByTestId('path-continue').click(); await p.getByTestId('lesson-runner').waitFor();
    for (let i = 0; i < 12; i++) {
      if (await p.getByTestId('lesson-done').count()) break;
      if (await p.getByRole('button', { name: 'Skip' }).count()) { await p.getByRole('button', { name: 'Skip' }).click(); continue; }
      await p.getByRole('radio').first().click(); await p.getByTestId('lesson-check').click(); await p.getByTestId('lesson-continue').click();
    }
    await p.getByTestId('lesson-done').waitFor(); await p.waitForTimeout(2500); // let the confetti fall
  }],
  // NCERT chapter notes on a school track (NEET UG): subject list, then a chapter with maths and a table
  ['notes', true, async (p) => {
    await p.context().route('**/me', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(notesMe) }));
    await p.reload({ waitUntil: 'networkidle' });
    await nav('Exams')(p);
    await p.getByTestId('notes-neet_ug_physics').click();
    await p.getByTestId('notes-list').waitFor();
  }],
  ['note', true, async (p) => {
    await p.context().route('**/me', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(notesMe) }));
    await p.reload({ waitUntil: 'networkidle' });
    await nav('Exams')(p);
    await p.getByTestId('notes-neet_ug_physics').click();
    await p.getByTestId('note-502').click();
    await p.getByTestId('note-view').getByText('Key ideas').waitFor();
  }],
  // Daily Review 2.0 Phase 3: formula cards (front, then the formula after "Show formula")
  ['formulas', true, async (p) => { await nav('Exams')(p); await p.getByTestId('formula-cards').click(); await p.getByTestId('formula-card').waitFor(); }],
  ['formula-back', true, async (p) => {
    await nav('Exams')(p); await p.getByTestId('formula-cards').click(); await p.getByTestId('formula-show').click();
    await p.getByTestId('formula-back').locator('.katex').first().waitFor();
  }],
  ['exam-question', true, async (p) => { await startPractice(p); await answerCurrent(p); }],
  ['exam-palette', true, async (p) => { await startPractice(p); await p.getByRole('button', { name: /^\d+\/\d+$/ }).click(); await p.waitForTimeout(400); }],
  ['exam-results', true, async (p) => { await answerAndSubmit(p); await p.locator('article button[aria-expanded]').first().click(); }],
  // Resumable review (2026-12-21): progress over the mistakes, "Continue" opens the next unreviewed one
  ['exam-review-progress', true, async (p) => {
    await answerAndSubmit(p); await p.getByTestId('continue-review').click(); await p.waitForTimeout(300);
    await p.getByTestId('continue-review').click(); await p.waitForTimeout(600);
    await p.getByTestId('review-progress').scrollIntoViewIfNeeded();
  }],
  // Languages Phase 2: the exam in Hinglish (top-bar menu), options matched by label, "Show in English" per question
  ['exam-runner-hinglish', true, async (p) => {
    await startPractice(p);
    await p.getByTestId('language-menu').click();
    await p.getByRole('menuitemradio', { name: /Hinglish/ }).click();
    await p.getByText('sahi hai', { exact: false }).or(p.getByText('nikalo', { exact: false })).first().waitFor();
    await p.getByTestId('question-language').waitFor();
  }],
  ['exam-runner-question-english', true, async (p) => {
    await startPractice(p);
    await p.getByTestId('language-menu').click();
    await p.getByRole('menuitemradio', { name: /Hinglish/ }).click();
    await p.getByTestId('question-language').click();
    await p.getByText('Show in Hinglish').waitFor();
  }],
  // Languages Phase 1: explanations in Hinglish, AI-translated badge on an official-paper translation
  ['exam-results-hinglish', true, async (p) => {
    await answerAndSubmit(p);
    await p.getByTestId('language-menu').click();
    await p.getByRole('menuitemradio', { name: /Hinglish/ }).click();
    await p.locator('article button[aria-expanded]').first().click();
    await p.getByText('Is sawaal mein', { exact: false }).first().waitFor();
    await p.getByTestId('ai-translated-badge').first().click();
    await p.getByRole('dialog').getByRole('heading', { name: 'AI ne translate kiya hai' }).waitFor();
  }],
  ['exam-review-feedback', true, async (p) => {
    // Pick the wrong option that carries misconception feedback ("Its energy is zero"), skipping NAT questions.
    await startPractice(p);
    for (let i = 0; i < 4; i++) {
      const pick = p.getByRole('radio', { name: /energy is zero/ }).or(p.getByRole('checkbox', { name: /energy is zero/ }));
      if (await pick.count()) { await pick.first().click(); break; }
      await p.getByRole('button', { name: 'Next' }).click();
    }
    await p.getByRole('button', { name: 'Finish', exact: true }).first().click();
    await p.getByRole('button', { name: 'Submit', exact: true }).click();
    await p.getByText('Score', { exact: true }).waitFor();
    await p.waitForLoadState('networkidle');
    await p.getByRole('tab', { name: /^Wrong \(/ }).click(); // the review filters are tabs
    await p.locator('article button[aria-expanded]').first().click();
    await p.getByTestId('misconception-feedback').first().waitFor({ timeout: 5000 });
    await p.getByTestId('misconception-feedback').first().scrollIntoViewIfNeeded();
  }],
  ['exams-patterns', true, async (p) => {
    await nav('Exams')(p);
    await p.getByTestId('mistake-patterns').scrollIntoViewIfNeeded();
  }],
  ['exams-pyq', true, async (p) => {
    await nav('Exams')(p);
    await p.getByRole('tab', { name: /Past papers/ }).click();
    await p.getByTestId('pyq-papers').waitFor();
  }],
  ['pyq-question', true, async (p) => {
    await nav('Exams')(p);
    await p.getByRole('tab', { name: /Past papers/ }).click();
    await p.getByRole('button', { name: /^GATE Physics 2010/ }).click();
    await p.getByText('Laplace transform', { exact: false }).first().waitFor();
  }],
  ['written-question', true, async (p) => { await openWritten(p); }],
  ['written-review', true, async (p) => {
    await openWritten(p);
    await p.getByTestId('written-input').fill('E = I(R + r)\n0.5(9 + r) = 0.25(19 + r)\nr = 1 ohm');
    await p.getByRole('button', { name: 'Finish', exact: true }).first().click();
    await p.getByRole('button', { name: 'Submit', exact: true }).click();
    await p.getByTestId('written-total').click();
    // one right option question: full marks, and the written one is neither wrong nor skipped
    if (!(await p.getByText('/ 1', { exact: true }).count()) || await p.getByText('Wrong (0)').count() !== 1 || await p.getByText('Skipped (0)').count() !== 1) throw new Error('a written answer changed the score');
    await p.locator('article button[aria-expanded]').first().click();
    await p.getByRole('button', { name: 'More' }).click(); await p.getByTestId('self-mark').getByText('0.5 / 2').waitFor();
    await p.getByTestId('ai-check').click(); await p.getByTestId('ai-check-result').getByText('1.5 out of 2').waitFor();
    await p.getByTestId('written-total').getByText('1.5 / 2').waitFor();
    await p.getByTestId('explanation').waitFor();
  }],
  ['exam-chat', true, async (p) => {
    await answerAndSubmit(p);
    await p.locator('article button[aria-expanded]').first().click();
    await p.getByRole('button', { name: 'Ask the AI tutor' }).click();
    await p.getByRole('button', { name: 'Why is my answer wrong?' }).click();
    await p.getByText('ignores the zero-point energy', { exact: false }).waitFor();
    await p.waitForTimeout(400);
  }],
  ['exam-chat-stream', true, async (p) => {
    await answerAndSubmit(p);
    await p.locator('article button[aria-expanded]').first().click();
    await p.getByRole('button', { name: 'Ask the AI tutor' }).click();
    // a slow stream (the fixture route answers at once): long reply, one paragraph every 120 ms
    await p.evaluate(() => {
      const orig = window.fetch;
      window.fetch = (url, init) => {
        if (!String(url).includes('/chat/stream')) return orig(url, init);
        const enc = new TextEncoder();
        const ev = (e, d) => enc.encode(`event: ${e}\ndata: ${JSON.stringify(d)}\n\n`);
        const body = new ReadableStream({ async start(c) {
          c.enqueue(ev('meta', { citations: [], skills: ['physics'] }));
          for (let i = 1; i <= 60; i++) {
            await new Promise((r) => setTimeout(r, 120));
            c.enqueue(ev('delta', { text: `Paragraph ${i}: the oscillator keeps a zero-point energy.\n\n` }));
          }
          window.__streamDone = true; // leave the stream open: the screen shows it mid-answer
        } });
        return Promise.resolve(new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } }));
      };
    });
    await p.getByRole('button', { name: 'Why is my answer wrong?' }).click();
    await p.getByText('Paragraph 25:', { exact: false }).waitFor();
    const pos = () => p.evaluate(() => {
      const box = document.querySelector('[data-turn="last-user"]').closest('.overflow-y-auto');
      const u = document.querySelector('[data-turn="last-user"]').getBoundingClientRect();
      const b = box.getBoundingClientRect();
      const end = box.querySelector('[data-chat-end]').getBoundingClientRect();
      // gap below the messages (not the ChatGPT-style trailing padding)
      return { userTop: u.top - b.top, gap: end.bottom - b.bottom };
    });
    let q = await pos();
    if (q.userTop < -2 || q.userTop > 60) throw new Error(`question not kept at the top while streaming: ${JSON.stringify(q)}`);
    if (q.gap < 100) throw new Error(`view followed the stream: ${JSON.stringify(q)}`);
    if (!(await p.locator('.stream-dot').count())) throw new Error('no streaming dot');
    await p.getByTestId('chat-jump').click();
    await p.waitForTimeout(1500);
    // each new line is below the view for a moment before the view follows: look for up to 2 s, not once
    const atEnd = async () => { for (let i = 0; i < 25; i++) { q = await pos(); if (q.gap <= 40) return true; await p.waitForTimeout(80); } return false; };
    if (!(await atEnd())) throw new Error(`jump to bottom did not follow the stream: ${JSON.stringify(q)}`);
    await p.getByText('Paragraph 45:', { exact: false }).waitFor();
    if (!(await atEnd())) throw new Error(`stopped following: ${JSON.stringify(q)}`);
  }],
  ['exam-chat-favourite', true, async (p) => {
    await answerAndSubmit(p);
    await p.locator('article button[aria-expanded]').first().click();
    await p.getByRole('button', { name: 'Ask the AI tutor' }).click();
    await p.getByRole('button', { name: 'Why is my answer wrong?' }).click();
    await p.getByText('ignores the zero-point energy', { exact: false }).waitFor();
    if (await p.locator('.md h3').count() < 2) throw new Error('markdown headings not rendered');
    await p.locator('.md .katex-display').first().click({ button: 'right' });
    // the equation menu: lifted equation over a blurred page
    await p.getByRole('button', { name: 'Copy LaTeX' }).waitFor();
    await p.waitForTimeout(400);
  }],
  ['exam-review-equation', true, async (p) => {
    await answerAndSubmit(p);
    await p.locator('article button[aria-expanded]').first().click();
    const eq = p.locator('article .katex').first();
    const menu = p.getByRole('button', { name: 'Copy LaTeX' });
    // Phones open the menu with a long-press. Touch emulation (phone viewport) turns a mouse right-click into
    // touch input, so a right-click often never fires contextmenu there: press and hold via pointer events.
    for (let i = 0; i < 3 && !(await menu.isVisible()); i++) { // the expanded card can still be animating on CI
      await eq.scrollIntoViewIfNeeded();
      await p.waitForTimeout(400);
      const b = await eq.boundingBox();
      const at = { button: 0, pointerType: 'touch', isPrimary: true, clientX: b.x + b.width / 2, clientY: b.y + b.height / 2 };
      await eq.dispatchEvent('pointerdown', at);
      await p.waitForTimeout(700); // HOLD_MS is 420
      await eq.dispatchEvent('pointerup', at);
      if (!(await menu.isVisible())) await eq.click({ button: 'right' });
      await menu.waitFor({ timeout: 8000 }).catch(() => {});
    }
    await menu.waitFor();
    await p.waitForTimeout(300);
  }],
  ['tutor-settings', true, async (p) => {
    await answerAndSubmit(p);
    await p.locator('article button[aria-expanded]').first().click();
    await p.getByRole('button', { name: 'Ask the AI tutor' }).click();
    await p.getByRole('button', { name: /^Model$/ }).click();
    await p.getByText('Tutor settings').waitFor();
    await p.waitForTimeout(300);
  }],
  ['requests', true, async (p) => { await nav('Home')(p); await p.getByRole('button', { name: /^Follow requests/ }).click(); await p.getByText('@meera').waitFor(); await p.waitForTimeout(300); }],
  ['search', true, async (p) => { await nav('Explore')(p); await p.getByRole('searchbox', { name: 'Search people' }).fill('me'); await p.getByText('@meghna.s').waitFor(); }],
  ['edit-profile', true, async (p) => { await nav('Profile')(p); await p.getByRole('button', { name: 'Edit profile' }).click(); await p.getByLabel('Bio').waitFor(); await p.waitForTimeout(300); }],
  ['post-comments', true, async (p) => { await nav('Home')(p); await p.getByText('GATE Physics mock #4').first().click(); await p.getByText('Griffiths, then Sakurai').waitFor(); }],
  ['delete-comment', true, async (p) => {
    await nav('Home')(p); await p.getByText('GATE Physics mock #4').first().click();
    await p.getByText('Griffiths, then Sakurai').waitFor();
    if (await p.getByRole('button', { name: 'Delete comment' }).count() !== 2) throw new Error('post author should be able to delete both comments');
    await p.getByRole('button', { name: 'Delete comment' }).last().dispatchEvent('click');
    await p.getByText('Delete this comment?').waitFor(); await p.waitForTimeout(300);
  }],
  ['share-card', true, async (p) => {
    await answerAndSubmit(p);
    await p.getByRole('button', { name: 'Share', exact: true }).click();
    await p.getByRole('img', { name: /^Result card/ }).waitFor();
    await p.waitForTimeout(300);
  }],
  ['share-card-post', true, async (p) => {
    await answerAndSubmit(p);
    await p.getByRole('button', { name: 'Share', exact: true }).click();
    await p.getByRole('img', { name: /^Result card/ }).waitFor();
    await p.getByRole('button', { name: 'Post to feed' }).click();
    await p.getByText('Create Post').waitFor();
    if (!(await p.locator('textarea').first().inputValue()).startsWith('Scored ')) throw new Error('caption not prefilled');
    await p.waitForTimeout(300);
  }],
  ['delete-post', true, async (p) => {
    await nav('Explore')(p);
    await p.getByRole('button', { name: 'More' }).first().click();
    await p.getByRole('menuitem', { name: 'Delete post' }).click();
    await p.getByText('Delete this post?').waitFor(); await p.waitForTimeout(300);
  }],
  ['report-post', true, async (p) => { await nav('Explore')(p); await p.getByRole('button', { name: 'More' }).nth(1).click(); await p.getByRole('menuitem', { name: 'Report', exact: true }).click(); await p.getByText('Report this post').waitFor(); await p.getByRole('button', { name: 'Spam', exact: true }).click(); }],
  ['admin-signin', false, async (p) => { await p.goto(ORIGIN + BASE + 'admin/', { waitUntil: 'networkidle' }); await p.getByText('Continue with Google').waitFor(); }],
  ['admin-overview', false, adminOpen(null)],
  ['admin-queue', false, adminTab('Review queue')],
  ['admin-users', false, adminTab('Users')],
  ['admin-user', false, async (p) => { await adminTab('Users')(p); await p.getByText('@quickcash99').first().click(); await p.getByText('Why it looks suspicious').waitFor(); await p.waitForTimeout(400); }],
  ['admin-freeze', false, async (p) => { await adminTab('Users')(p); await p.getByRole('button', { name: 'Freeze' }).first().click(); await p.getByText('Notify by email').waitFor(); }],
  ['admin-posts', false, adminTab('Posts')],
  ['admin-audit', false, adminTab('Audit log')],
  ['paywall', true, async (p) => { await nav('Exams')(p); await p.getByRole('button', { name: /AI prompts left this hour/ }).click(); await p.getByText('Get Pro · ₹99').waitFor(); await p.waitForTimeout(400); }],
];

const LEARN_TAB = { 'exams-path': 'path', 'path-node': 'path', 'lesson-question': 'path', 'lesson-feedback': 'path',
  'lesson-done': 'path', 'exams-review': 'review', 'tutor-answers': 'review', 'flashcards': 'review', 'recap': 'review', 'exams-patterns': 'review', 'formulas': 'review', 'formula-back': 'review' };
const report = { base: BASE, api: API.origin, shots: [], consoleErrors: [], pageErrors: [], unmocked: [], overflow: [] };
const browser = await chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {}); // CHANNEL=msedge uses the installed Edge
for (const [vpName, vp] of Object.entries(viewports)) {
  if (process.env.VP && !process.env.VP.split(',').includes(vpName)) continue; // VP=phone,small to run some sizes
  for (const [name, signedIn, steps] of screens) {
    if (process.env.ONLY && !process.env.ONLY.split(',').includes(name)) continue; // ONLY=a,b to debug some screens
    const ctx = await browser.newContext({ ...vp, colorScheme: 'dark', serviceWorkers: name.startsWith('offline') ? 'allow' : 'block' });
    offline = false;
    await ctx.route(`${API.origin}/**`, (route) => {
      if (offline) return route.abort('internetdisconnected');
      const u = new URL(route.request().url());
      const key = u.pathname.replace(API.pathname.replace(/\/$/, ''), '') + u.search;
      const hit = routes.find(([m, re]) => m === route.request().method() && re.test(key));
      if (!hit) { report.unmocked.push(`${route.request().method()} ${key}`); return route.fulfill({ status: 404, body: '{}' }); }
      const body = typeof hit[2] === 'function' ? hit[2](route.request().url(), route.request()) : hit[2];
      if (body && body.__raw) return route.fulfill({ status: 200, contentType: body.type, body: body.__raw });
      return route.fulfill({ status: route.request().method() === 'POST' ? 201 : 200, contentType: 'application/json', body: JSON.stringify(body) });
    });
    // THEME=light screenshots the light theme (default: the app's dark default)
    // The Learn tab opens on Path; older screens were written for Practice (or Review)
    await ctx.addInitScript((t) => localStorage.setItem('learn_tab', t), LEARN_TAB[name] ?? 'practice');
    if (process.env.THEME) await ctx.addInitScript((t) => localStorage.setItem('outstagram_theme', t), process.env.THEME);
    if (signedIn) {
      await ctx.addCookies([{ name: 'outstagram_token', value: 'test-token', url: ORIGIN }]);
      await ctx.addInitScript((u) => localStorage.setItem('outstagram_user', JSON.stringify(u)), user);
    }
    const page = await ctx.newPage();
    page.on('console', (m) => m.type() === 'error' && report.consoleErrors.push(`${vpName}/${name}: ${m.text()}`));
    page.on('pageerror', (e) => report.pageErrors.push(`${vpName}/${name}: ${e.message}`));
    await page.goto(ORIGIN + BASE, { waitUntil: 'networkidle' });
    try {
      if (steps) await steps(page);
    } catch (e) {
      report.pageErrors.push(`${vpName}/${name}: step failed: ${e.message.split("\n").slice(0, 12).join(" | ")}`);
    }
    await page.waitForTimeout(400);
    // Mobile-friendliness check: nothing should be wider than the viewport.
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    if (sw > vp.viewport.width) report.overflow.push(`${vpName}/${name}: scrollWidth ${sw} > ${vp.viewport.width}`);
    const file = `${vpName}-${name}.png`;
    // Viewport shot = what the user actually sees (fixed bars in place); full-page for long screens.
    await page.screenshot({ path: path.join(OUT, file) });
    await page.screenshot({ path: path.join(OUT, `${vpName}-${name}.full.png`), fullPage: true });
    report.shots.push(file);
    await ctx.close();
  }
}
await browser.close();
server.close();
report.unmocked = [...new Set(report.unmocked)];
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ shots: report.shots.length, consoleErrors: report.consoleErrors.length,
  pageErrors: report.pageErrors, overflow: report.overflow, unmocked: report.unmocked }, null, 2));
if (report.pageErrors.length) process.exitCode = 1;
