import { useEffect, useRef, useState } from 'react';
import { ArrowDown, BookOpen, ClipboardCheck, Library, SendHorizonal, Settings2, Shuffle, Sparkles, X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Textarea } from '../../components/ui/textarea';
import { TutorMarkdown } from './TutorMarkdown';
import { ExamAPI, LimitError, QuotaError, quotaOut, type AIOptions, type ChatMessage, type Quota, type Skill, type TutorMode } from './examApi';
import { choiceFor, choiceLabel, loadOptions, TutorSettings, useTutorPrefs } from './TutorSettings';
import { langFor, offerMakeDefault, useLanguages, usePrefs } from '../../lib/i18n';
import { LanguageMenu } from '../../components/LanguageUI';
import { focusEquation } from './EquationPicker';
import { openPaywall } from '../billing/billing';
import { tr } from '../../lib/tr';

const SUGGESTIONS = ['Why is my answer wrong?', tr('Walk me through the solution'), tr('What concept is this testing?')];

function resetIn(q: Quota | null): string {
  if (!q?.resets_at) return '';
  const mins = Math.max(1, Math.ceil((Date.parse(q.resets_at) - Date.now()) / 60000));
  return tr(' Next prompt in ~{mins} min.', { mins });
}

// Skills + the defaults for a topic (the server maps topic groups to books, e.g. NEET biology -> NCERT biology),
// fetched once per topic per page load.
type SkillInfo = { skills: Skill[]; default: string; defaults?: string[] };
const skillsCache = new Map<string, Promise<SkillInfo>>();
const loadSkills = (topic?: string) => {
  const k = topic ?? '';
  let p = skillsCache.get(k);
  if (!p) {
    p = ExamAPI.skills(topic).catch(() => { skillsCache.delete(k); return { skills: [], default: 'physics' }; });
    skillsCache.set(k, p);
  }
  return p;
};

/** Older servers (no `defaults`): guess the skill from the topic name, else the default. */
function guessSkill(skills: Skill[], fallback: string, topic?: string): string {
  const t = (topic || '').toLowerCase();
  return skills.find((s) => t.includes(s.skill.replace(/-/g, ' ')))?.skill ?? fallback;
}

export function QuestionChat({ attemptId, questionId, topic, questionText, quota, onQuota, focus, coach }: {
  attemptId: string | null;
  questionId: string;
  topic?: string;
  questionText?: string;
  quota: Quota | null;
  onQuota: (q: Quota | null) => void;
  /** Opened from "Saved equations": scroll to this tutor reply and flash the equation. */
  focus?: { messageId?: number | null; latex: string } | null;
  /** Opened from "Why not my answer?": asks the coach question (counterexample / limit / units) once. */
  coach?: boolean;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  // Conversation language: picked here, else the user's tutor default (plan: outstagram_mobile/docs/i18n.md)
  const syncedPrefs = usePrefs();
  const languages = useLanguages();
  const [pickedLang, setPickedLang] = useState<string | null>(null);
  const lang = pickedLang ?? langFor(syncedPrefs, 'tutor');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const endRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  // ChatGPT-style trailing space: a just-sent question can scroll to the top of the view instead of
  // sitting low in a short chat.
  const [bottomPad, setBottomPad] = useState(16);
  // Scrolling: a new question scrolls to the top of the answer and stays there while it streams (read from the
  // start). Only when the student goes to the very bottom (scroll or the arrow button) does the view follow the
  // stream; scrolling up again stops following.
  const follow = useRef(true);
  const ignoreUntil = useRef(0); // our own scrolls don't count as the student's
  const [showJump, setShowJump] = useState(false);
  // "Bottom" is the end of the messages, not the bottom of the trailing padding: following a stream keeps the
  // latest line at the bottom edge of the view instead of scrolling into blank space.
  const atBottom = () => {
    const el = scrollRef.current, e = endRef.current;
    if (!el || !e) return true;
    return e.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom < 32;
  };
  const toBottom = (smooth = false) => {
    const el = scrollRef.current;
    if (!el) return;
    ignoreUntil.current = Date.now() + (smooth ? 700 : 120);
    const e = endRef.current;
    const top = e ? el.scrollTop + e.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom : el.scrollHeight;
    el.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
  };
  // Only the student scrolling UP stops following. Content growing below the view isn't a reason: on a slow
  // phone the scroll event of our own jump can arrive after the next chunk was added (and after ignoreUntil),
  // and then the view looked "not at the bottom" and stopped following the stream.
  const lastTop = useRef(0);
  const onScroll = () => {
    const b = atBottom();
    setShowJump(!b);
    const top = scrollRef.current?.scrollTop ?? 0;
    const up = top < lastTop.current - 2;
    lastTop.current = top;
    if (Date.now() <= ignoreUntil.current) return;
    if (b) follow.current = true;
    else if (up) follow.current = false;
  };
  const [prefs] = useTutorPrefs();
  const [options, setOptions] = useState<AIOptions | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => setBottomPad(Math.max(16, el.clientHeight - 96));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [loading]);
  useEffect(() => {
    let live = true;
    loadOptions().then((o) => live && setOptions(o));
    const on = () => loadOptions(true).then((o) => live && setOptions(o));
    window.addEventListener('planchange', on);
    return () => { live = false; window.removeEventListener('planchange', on); };
  }, []);

  useEffect(() => {
    if (!attemptId) { setLoading(false); return; }
    let live = true;
    ExamAPI.chat(attemptId, questionId).then((m) => live && setMessages(m)).catch(() => {}).finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [attemptId, questionId]);
  useEffect(() => {
    let live = true;
    loadSkills(topic).then((d) => {
      if (!live) return;
      setSkills(d.skills);
      setChosen(d.defaults?.length ? d.defaults : [guessSkill(d.skills, d.default, topic)]);
    });
    return () => { live = false; };
  }, [topic]);
  const focused = useRef(false);
  useEffect(() => {
    if (focus && !focused.current) return; // wait for the jump to the saved equation
    if (follow.current) toBottom();
    setShowJump(!atBottom());
  }, [messages, busy, focus]);
  useEffect(() => {
    if (!focus || loading || focused.current) return;
    focused.current = true;
    follow.current = false; // stay on the saved equation
    focusEquation(focus.latex, focus.messageId ? `[data-msg-id="${focus.messageId}"]` : undefined);
  }, [focus, loading]);

  const out = quotaOut(quota);
  const toggleSkill = (s: string) =>
    setChosen((c) => (c.includes(s) ? (c.length > 1 ? c.filter((x) => x !== s) : c) : [...c, s].slice(-5)));

  const eqMeta = (m: ChatMessage) => ({ skill: chosen[0] ?? null, context: questionText?.slice(0, 300) ?? null,
    attempt_id: attemptId, question_id: questionId, message_id: m.id ?? null, source: 'tutor' as const });

  // "Check my working" on: the next message is the student's steps (tutor mode check, M4)
  const [checking, setChecking] = useState(false);
  const send = async (text: string, asked?: TutorMode) => {
    const msg = text.trim();
    if (!msg || !attemptId || busy) return;
    const mode = asked ?? (checking ? 'check' : undefined);
    setChecking(false);
    if (out) { openPaywall({ code: 'ai_quota', message: tr('You\'ve used all {p0} AI prompts for this hour.{p1}', { p0: quota?.limit, p1: resetIn(quota) }) }); return; }
    setBusy(true); setError(null); setDraft(''); setStatus(null);
    const now = new Date().toISOString();
    setMessages((m) => [...m, { role: 'user', content: msg, datetime_sent: now }, { role: 'assistant', content: '', datetime_sent: now }]);
    follow.current = false;
    requestAnimationFrame(() => {
      ignoreUntil.current = Date.now() + 150;
      scrollRef.current?.querySelector('[data-turn="last-user"]')?.scrollIntoView({ block: 'start' });
    });
    const patchLast = (f: (m: ChatMessage) => ChatMessage) => setMessages((ms) => [...ms.slice(0, -1), f(ms[ms.length - 1])]);
    try {
      const r = await ExamAPI.askStream(attemptId, questionId, msg, chosen.length ? chosen : undefined, {
        onStatus: setStatus,
        onMeta: (meta) => { setStatus(null); patchLast((m) => ({ ...m, citations: meta.citations, model: meta.model })); },
        onDelta: (t) => { setStatus(null); patchLast((m) => ({ ...m, content: m.content + t })); },
      }, choiceFor(prefs, options), lang, mode);
      patchLast(() => ({ ...r.message, model: r.model }));
      if (!r.quota?.byok) onQuota(r.quota); // BYOK prompts have their own cap
    } catch (e) {
      setMessages((m) => m.slice(0, -2));
      setDraft(msg);
      if (e instanceof QuotaError) { if (!e.quota?.byok) onQuota(e.quota); setError((e.quota?.byok ? 'Your own-key prompts for this hour are used up.' : e.message) + resetIn(e.quota)); }
      else if (e instanceof LimitError) setError(e.message);
      else setError(e instanceof Error ? e.message : tr('Something went wrong'));
    } finally {
      setBusy(false); setStatus(null);
    }
  };

  useCoachOnce(coach && !loading && !!attemptId && !(messages.length && messages[messages.length - 1].role === 'user'),
    () => send(tr('Why is my answer wrong? Show me with an example.'), 'coach'));

  if (!attemptId) {
    return <p className="p-4 text-sm text-muted-foreground">{tr('This attempt wasn\'t saved to your account, so the AI tutor isn\'t available for it.')}</p>;
  }

  const last = messages[messages.length - 1];
  const who = choiceLabel(prefs, options);
  return (
    <div className="flex flex-col min-h-0 flex-1">
      <div className="flex items-center gap-1.5 overflow-x-auto px-4 pb-2 shrink-0" aria-label={tr('Books to search')}>
        <button type="button" onClick={() => setShowSettings((v) => !v)} aria-pressed={showSettings} title={tr('Model, thinking, your own API key')}
          className={`shrink-0 inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs ${showSettings || who ? 'border-primary text-primary' : 'border-border text-muted-foreground'}`}>
          <Settings2 className="w-3.5 h-3.5" />{who ?? tr('Model')}
        </button>
        <LanguageMenu value={lang} label={tr('Language of the conversation')} onChange={(code) => {
          setPickedLang(code);
          offerMakeDefault(languages, 'tutor', code, tr('The tutor answers'));
        }} />
        {skills.length > 1 && <Library className="w-4 h-4 shrink-0 text-muted-foreground" />}
        {skills.length > 1 && skills.map((s) => {
            const on = chosen.includes(s.skill);
            return (
              <button key={s.skill} type="button" onClick={() => toggleSkill(s.skill)} aria-pressed={on}
                className={`shrink-0 rounded-full border px-2.5 py-1 text-xs ${on ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted-foreground'}`}>
                {s.title}
              </button>
            );
          })}
      </div>
      {showSettings && <div className="shrink-0 max-h-[55%] overflow-y-auto"><TutorSettings options={options} onClose={() => setShowSettings(false)} /></div>}
      <div className="relative flex-1 min-h-0 flex flex-col border-t border-border">
      <div ref={scrollRef} onScroll={onScroll} style={{ paddingBottom: bottomPad }}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pt-3 space-y-3" aria-live="polite">
        {loading ? (
          <p className="text-sm text-muted-foreground">{tr('Loading conversation…')}</p>
        ) : messages.length === 0 && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground flex items-center gap-2"><Sparkles className="w-4 h-4 shrink-0 text-primary" />Ask anything about this question. Answers are grounded in the {chosen.map((c) => c.replace(/-/g, ' ')).join(' + ') || 'subject'} books. Long-press an equation to save it.</p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" disabled={busy} onClick={() => send(s)}
                  className="rounded-full border border-border bg-secondary/60 px-3 py-1.5 text-xs hover:bg-secondary disabled:opacity-50">{s}</button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => {
          if (m.role === 'assistant' && !m.content && busy && m === last) return null;
          const lastUser = m.role === 'user' && i >= messages.length - 2;
          const streaming = busy && m === last && m.role === 'assistant';
          return (
            <div key={m.id ?? `i${i}`} data-msg-id={m.id ?? undefined} data-turn={lastUser ? 'last-user' : undefined}
              className={m.role === 'user' ? 'flex justify-end scroll-mt-3' : ''}>
              <div className={m.role === 'user'
                ? 'max-w-[85%] rounded-2xl rounded-br-sm bg-primary text-primary-foreground px-3 py-2 text-sm whitespace-pre-wrap break-words'
                : 'max-w-full rounded-2xl rounded-bl-sm bg-secondary px-3 py-2 text-sm leading-relaxed break-words'}>
                {m.role === 'user' ? m.content : <TutorMarkdown text={m.content} equations={() => eqMeta(m)} />}
                {streaming && <span className="stream-dot mt-1" aria-hidden />}
                {m.role === 'assistant' && m.model && <p className="mt-1 text-[10px] text-muted-foreground">{m.model}</p>}
                {!!m.citations?.length && (
                  <div className="mt-2 pt-2 border-t border-border space-y-1">
                    {m.citations.map((c, j) => (
                      <p key={j} className="text-xs text-muted-foreground flex gap-1.5">
                        <BookOpen className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span className="min-w-0 break-words">[{c.n ?? j + 1}] {c.doc}{c.section ? ` › ${c.section}` : ''}</span>
                      </p>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {busy && !last?.content && <p className="text-sm text-muted-foreground flex items-center gap-2.5"><span className="stream-dot" aria-hidden />{status || tr('Thinking…')}</p>}
        <div ref={endRef} data-chat-end />
      </div>
      {showJump && (
        <button type="button" aria-label={tr('Scroll to the bottom')} data-testid="chat-jump"
          onClick={() => { follow.current = true; setShowJump(false); toBottom(true); }}
          className="absolute bottom-3 left-1/2 -translate-x-1/2 flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background/85 shadow-md backdrop-blur hover:bg-secondary">
          <ArrowDown className="w-4 h-4" />
        </button>
      )}
      </div>

      <div className="shrink-0 border-t border-border bg-background p-3 space-y-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <div className="flex gap-2 overflow-x-auto">
          {checking ? (
            <button type="button" data-testid="tutor-checking" onClick={() => setChecking(false)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-primary/60 bg-primary/10 px-3 py-1 text-xs">
              <ClipboardCheck className="w-3.5 h-3.5" />{tr('Checking your working')}<X className="w-3.5 h-3.5" aria-label={tr('Cancel')} />
            </button>
          ) : (
            <>
              <button type="button" data-testid="tutor-twist" disabled={busy || out || !attemptId}
                onClick={() => send(tr('Twist this question: give me a new version to try.'), 'twist')}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs hover:bg-secondary disabled:opacity-50">
                <Shuffle className="w-3.5 h-3.5" />{tr('Twist this question')}
              </button>
              <button type="button" data-testid="tutor-check" disabled={busy} onClick={() => setChecking(true)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs hover:bg-secondary disabled:opacity-50">
                <ClipboardCheck className="w-3.5 h-3.5" />{tr('Check my working')}
              </button>
            </>
          )}
        </div>
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
          <Textarea
            value={draft} onChange={(e) => setDraft(e.target.value)} rows={1} maxLength={2000}
            placeholder={out ? tr('Hourly AI limit reached') : checking ? tr('Type your steps, one per line') : tr('Ask the tutor…')}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(draft); } }}
            className="min-h-11 max-h-32 resize-none text-base"
          />
          <Button type="submit" size="icon" className="h-11 w-11 shrink-0" disabled={busy || !draft.trim()} aria-label={tr('Send')}>
            <SendHorizonal className="w-5 h-5" />
          </Button>
        </form>
        {quota && (
          <button type="button" onClick={() => openPaywall({ code: out ? 'ai_quota' : 'manual', message: out ? tr('You\'ve used all {p0} AI prompts for this hour.{p1}', { p0: quota.limit, p1: resetIn(quota) }) : undefined })}
            className="text-[11px] text-muted-foreground underline-offset-2 hover:underline hover:text-foreground">
            {quota.unlimited ? tr('Unlimited AI prompts · Contributor')
              : `${quota.remaining}/${quota.limit} AI prompts left this hour${quota.plan === 'pro' ? ' · Pro' : tr(' · Get more')}${out ? '.' + resetIn(quota) : ''}`}
          </button>
        )}
      </div>
    </div>
  );
}

/** Runs `fn` once, the first time `ready` is true. */
function useCoachOnce(ready: boolean | undefined, fn: () => void) {
  const done = useRef(false);
  useEffect(() => {
    if (!ready || done.current) return;
    done.current = true;
    fn();
  }, [ready, fn]);
}
