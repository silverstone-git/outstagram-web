# Roadmap: Outstagram (app, web, outsie, pariksha, agentcyto)

The one cross-project list. App-only details live in `../outstagram_mobile/docs/TODO.md`, agentcyto ops in
`../agentcyto/TODO.md`. Rules for agents (merge authority, prod access, backups) are in
`../outstagram_mobile/AGENTS.md` §0.

Last updated: 2026-12-01 (user QA passed on web + app; Razorpay live; languages plan; NCERT content prep).

## Now, in this order

1. **Languages, Hinglish first.** Plan: `../outstagram_mobile/docs/i18n.md`.
   - [x] Phase 0 (2026-12-01): 1,458 explanations + 378 hint sets in Hinglish on prod (`gemini-flash-lite`,
         17 flagged and kept English; outsie #38)
   - [x] Phase 1: "Explanation & tutor language" dropdown (app + web), server overlay, tutor answers in that language (2026-12-01)
   - [x] Phase 2 (2026-12-01): translation jobs run from the pariksha admin (start / resume / restart),
         pariksha Translate dialog, exam runner language switch (whole exam / this question); 3,812 questions'
         stems, options, explanations and hints in Hinglish on prod
   - [x] Phase 3 (2026-12-01): app + site text in 10 languages (`tr('English')`, `public/i18n/<code>.json`), the
         app's first-run language picker, Profile → Languages "Site text". Left: text mixed with {expressions}
         in one JSX node, server error messages
2. [x] **Pariksha admin: a real LaTeX render check before publishing.** (DONE 2026-12-15, pariksha #13: shared
   `src/latexCheck.ts` — `cleanLatex` extracted from `Latex.tsx`, then KaTeX `renderToString` with
   `throwOnError: true` per math segment plus unbalanced delimiters; stem/options+feedback/explanation/hints.
   Shown on forge drafts, past-paper questions, bank cards, community exam cards and the translation editor;
   confirm required before forge approve, past-paper publish, exam-type publish, JSON upload, question save
   and translation save. Cloud generation logs warnings. `bun test` in CI.) Was partial: forge drafts get
   regex checks (unbalanced `$`, leftover `{p.*}` placeholders, glued numbers, garbled units) and past papers
   only check `$` balance in the stem. Manual add/edit, Cloud generation and JSON upload get nothing, and
   nothing runs KaTeX: the admin preview shows a broken formula in red (`throwOnError: false`) but publishing
   isn't stopped. Fix: a shared `latexIssues()` in pariksha (`katex.renderToString(…, {throwOnError: true})`
   per math segment of stem, options, explanation and hints, after the same `cleanLatex` the apps use); show the
   issues on every review card and require a confirm to publish anything with issues. Also run it on
   translations (i18n Phase 2).
3. [ ] **Report + block** (Play's UGC policy): the app has no Report at all; the web reports posts only. Add
   Report on comments and profiles (web + app), blocking users (server `userblock`, hide their content, refuse
   follows), and handle `403 account_frozen` in the app.
4. [ ] **Clean prod test data** before the release: QA account + its attempts, tutor messages, Razorpay orders,
   test `payment`/`userplan` rows, test posts (`../LOCAL.md` names the account). Backup first.
5. [ ] **Play release** (app P7): Play Billing replacing Razorpay in Play builds, signing, store listing,
   data safety (checklist in the app TODO §3).

## Next

- [ ] **School subjects (NCERT)** in agentcyto: PDFs are downloaded per book into `../data/ncert/pdfs/<skill>/`
      (`../data/ncert/README.md`); convert with Chandra OCR, upload each folder as a skill (`ncert-science`,
      `ncert-maths`, …) in the agentcyto KB admin, ingest. Then question-bank groups for those subjects so Quick
      practice and the tutor's skill chips offer them.
- [ ] **Past-paper import, Chandra first:** `forge/pyq/segment.py` already prefers Chandra page Markdown when it
      exists, and Chandra alone matched the LLM's text on 130 GATE questions (`forge/README.md` → Gotchas 6). Add a
      Chandra stage to `pyq-extract` (needs a GPU: Cloud Run GPU job, the user's GPU machine, or a hosted Chandra
      API) and a parser, keeping the LLM only for structure checks, figure crops and answer keys. Fewer tokens per paper.
- [ ] App: list server exam presets; "liked by" list; video compression (`../outstagram_mobile/docs/next-plan.md` §B).
- [ ] Web: "Liked" and "Saved" profile tabs are still empty placeholders; "liked by" list.
- [ ] Admin extras: appeal inbox (replies to notices go to `OUTSIE_MAIL_REPLY_TO` today), IP/device signals for
      ban evasion, broadcast email.
- [ ] Run `docs/QA_PLAN.md` §2 on a laptop + phone (web).
- [ ] `PARIKSHA_ADMIN_SECRET` is still set on `outsie` and `outsie-staging`: rotate to 32+ chars or unset it
      (admins use Google sign-in now).
- [ ] Make lint blocking in CI once the existing lint debt is fixed.
- [ ] Policies: registered address once the company is registered (Razorpay KYC may ask); legal review of
      Terms / Privacy / Refunds.

## Later

- [ ] Sign in with GitHub (enable in both Supabase projects; add `github` to `OUTSTAGRAM_SOCIAL_PROVIDERS`).
- [ ] Custom exam builder in the Exams tab (pariksha's advanced preset editor).
- [ ] Per-user rate limiting on media upload.
- [ ] Razorpay Subscriptions (auto-renewing Pro) instead of a 30-day pass; refunds/cancellation handling.
- [ ] `POST /pariksha` is unauthenticated (the standalone pariksha site has no login).
- [ ] A stable `GET /media/{key}` redirect instead of storing presigned URLs.
- [ ] Delete the old Neon project (DB moved to Supabase 2026-11-23).

## Done (most recent first)

- **2026-12-01** User QA on prod (app + web): email codes, magic links into the app, password/email change,
  streak reminders, feed/likes/comments, follow → approve/decline, edit profile, search, post + delete, paywall on
  big media, **Razorpay live payment**.
- **2026-11-30** Past-paper PDF import from the pariksha admin (Cloud Run Job `pyq-extract`); forge on Cloud Run
  (`forge-gen`) with figure questions; Figure Practice Sets 1–5; bank cleanup; exams: retake, paging, option
  images and figures, daily review, "your patterns" (web #25, #26; mobile #17, #18).
- **2026-11-27** Razorpay **live** keys on prod `outsie` (staging keeps test keys); agentcyto `main` has
  `retrieve-context-size` (paid plans get 12/16 passages), `kb-admin-gate`, `kb-skills`, `retrieve-api`, deployed on
  the box.
- **2026-11-26** Admin panel live on prod (review queue, freeze, audit log, SMTP notices, Cloud Vision cap);
  `OUTSIE_ADMIN_EMAILS` + `LITELLM_MASTER_KEY` on both services; tutor options (model, thinking, BYOK); equation
  menu everywhere; account export/delete; magic links; prod share links.
- **2026-11-22 → 25** Exams tab + AI tutor (streaming, KaTeX, history), staging service + DB, Supabase move, Google
  sign-in, Pro/Contributor plans, media compression, KB skills, pariksha cloud admin (Google sign-in, edit/add
  questions, presets, publish, moderation), landing + legal pages, web parity with the app (decline, edit profile,
  delete comments, search).
