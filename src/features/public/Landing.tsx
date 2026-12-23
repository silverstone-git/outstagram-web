import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowRight, BookOpen, Check, Clock, Download, Globe, Headphones, MessageCircle, Newspaper, Pencil, Plane, Sigma, Timer, Users, CalendarClock } from 'lucide-react';
import '@fontsource-variable/schibsted-grotesk/wght.css';
import './landing.css';
import { Button } from '../../components/ui/button';
import { API_BASE_URL } from '../../services/api';
import { setUiLang, t_, tr, uiLang } from '../../lib/tr';
import { useTheme } from '../../lib/theme';
import { M, MistakeStory, OPTIONS, OptionRow, QUESTION, RIGHT, ThrownBall } from './MistakeStory';
import { PricingCards } from './PricingCards';
import { useBankSize } from './plans';
import { APPS } from './routes';
import { WaveField, type Ripple } from './WaveField';

const faqs = [
  [t_('Is Outstagram free?'), t_('Yes. Practice exams are free, and the free plan includes AI tutor messages every hour. A Pro pass (₹99) raises the limits for a month; Contributor (₹499) adds unlimited posts and AI help and big videos.')],
  [t_('Do passes renew automatically?'), t_('No. Pro and Contributor are one-time passes. When it ends you go back to Free; nothing is charged again unless you buy another pass.')],
  [t_('Which exams are covered?'), t_('Classes 6 to 10 and 12, JEE Main, NEET UG, CUET UG, and PG physics entrances such as GATE, CSIR NET, TIFR and JEST. UPSC is coming soon.')],
  [t_('I\'m under 18. Can I use it?'), t_('Yes, without an account. We don\'t ask for your name or save your answers; your results, flashcards and streak stay on your device. The AI tutor, posts and groups need an account, which is for people aged 18 or over.')],
  [t_('Can I use it on my phone?'), t_('Yes. The website works in any modern mobile browser, and there is an Android app to download. The iOS app is in the works.')],
];

/** The ladder: the maths grows up with the student. */
const LEVELS = [
  { name: t_('Classes 6 to 9'), sub: t_('Science, Maths and Social Science'), math: '3x+5=20' },
  { name: t_('CBSE Class 10'), sub: t_('Board exam practice'), math: 'x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}' },
  { name: t_('CBSE Class 12 and CUET UG'), sub: t_('Science, maths, humanities and commerce'), math: '\\int_0^{\\pi}\\sin x\\,dx=2' },
  { name: t_('NEET UG'), sub: t_('Class 11–12 · Physics, Chemistry, Biology'), math: '\\mathrm{pH}=-\\log[\\mathrm{H^+}]' },
  { name: t_('JEE Main'), sub: t_('Class 11–12 · Physics, Chemistry, Maths'), math: '\\oint\\vec E\\cdot d\\vec A=\\frac{q}{\\varepsilon_0}' },
  { name: t_('PG Physics'), sub: t_('GATE · CSIR NET · TIFR · JEST'), math: '\\hat H\\psi=E\\psi' },
];

/** One question in every site language (written by hand, so it isn't in the catalog). */
const TONGUES: [code: string, name: string, text: string][] = [
  ['en', 'English', 'A ball is thrown straight up. What is its acceleration at the highest point?'],
  ['hi', 'हिन्दी', 'एक गेंद सीधे ऊपर फेंकी जाती है। उच्चतम बिंदु पर उसका त्वरण कितना होता है?'],
  ['hi-Latn', 'Hinglish', 'Ek ball seedha upar phenki jaati hai. Sabse unche point par uska acceleration kitna hota hai?'],
  ['ta', 'தமிழ்', 'ஒரு பந்து நேராக மேலே எறியப்படுகிறது. மிக உயர்ந்த புள்ளியில் அதன் முடுக்கம் என்ன?'],
  ['te', 'తెలుగు', 'ఒక బంతిని నిట్టనిలువుగా పైకి విసిరారు. గరిష్ఠ ఎత్తు వద్ద దాని త్వరణం ఎంత?'],
  ['ml', 'മലയാളം', 'ഒരു പന്ത് നേരെ മുകളിലേക്ക് എറിയുന്നു. ഏറ്റവും ഉയർന്ന സ്ഥാനത്ത് അതിന്റെ ത്വരണം എത്രയാണ്?'],
  ['bn', 'বাংলা', 'একটি বল সোজা উপরে ছোড়া হলো। সর্বোচ্চ বিন্দুতে তার ত্বরণ কত?'],
  ['es', 'Español', 'Se lanza una pelota verticalmente hacia arriba. ¿Cuál es su aceleración en el punto más alto?'],
  ['fr', 'Français', 'On lance une balle verticalement vers le haut. Quelle est son accélération au point le plus haut ?'],
  ['zh-Hans', '中文', '将一个球竖直向上抛出。它在最高点的加速度是多少？'],
];

const OFFLINE = [
  { icon: Pencil, name: t_('Saved practice questions'), works: true },
  { icon: CalendarClock, name: t_('Scheduled exams'), works: true },
  { icon: BookOpen, name: t_('Chapter notes'), works: true },
  { icon: Headphones, name: t_('Saved Mistake Podcasts'), works: true },
  { icon: MessageCircle, name: t_('AI tutor'), works: false },
];

const ALSO = [
  { icon: Users, name: t_('Study groups'), body: t_('Practise with classmates and see how the group is doing.') },
  { icon: Sigma, name: t_('Saved equations'), body: t_('Press and hold any equation to keep it and revise it later.') },
  { icon: Timer, name: t_('Study timer'), body: t_('Focus blocks with break alarms.') },
  { icon: Newspaper, name: t_('A feed about learning'), body: t_('Share notes and results, and cheer each other on.') },
];

/** True once the element has come into view (stays true). */
function useSeen<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!ref.current || seen) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setSeen(true); }, { threshold: 0.25 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [seen]);
  return [ref, seen] as const;
}

/** A question you can answer right here; the answer ripples through the wave field. */
function TryIt({ picked, onPick }: { picked: string | null; onPick: (id: string, x: number, y: number) => void }) {
  const right = picked === RIGHT;
  return (
    <div className="lp-try" data-testid="try-question" data-quiet>
      <div className="flex gap-4">
        <h2 className="flex-1 text-lg font-semibold leading-snug sm:text-xl">{tr(QUESTION)}</h2>
        <ThrownBall className={`h-28 w-28 shrink-0 ${picked ? 'is-told' : ''}`} />
      </div>
      <div className="mt-4 grid gap-2">
        {OPTIONS.map((o) => (
          <button key={o.id} type="button" disabled={!!picked} data-testid={`try-${o.id}`} className="lp-pick state"
            onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); onPick(o.id, b.left + 24, b.top + b.height / 2); }}>
            <OptionRow id={o.id} mark={!picked ? undefined : o.id === RIGHT ? 'right' : o.id === picked ? 'wrong' : undefined} />
          </button>
        ))}
      </div>
      <div aria-live="polite">
        {picked && (
          <div className="lp-in mt-4 text-sm leading-relaxed" data-testid="try-answer">
            <p><b>{right ? tr('Right.') : tr('Not quite, and that\'s the good part.')}</b>{' '}
              {picked === 'zero' ? tr('The velocity is zero up there, but gravity never switches off.') : tr('Gravity pulls down the whole way, even at the top.')} <M t="a=g=9.8\,\mathrm{m/s^2}" /></p>
            <a href="#how" className="mt-2 inline-flex min-h-11 items-center gap-1.5 font-semibold text-primary">{tr('See what happens to a mistake here')} <ArrowDown className="h-4 w-4" /></a>
          </div>
        )}
      </div>
    </div>
  );
}

function usePaperCount() {
  const [n, setN] = useState<{ papers: number; since: number } | null>(null);
  useEffect(() => {
    fetch(`${API_BASE_URL}/pyq/papers`).then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { year: number }[]) => { if (Array.isArray(d) && d.length) setN({ papers: d.length, since: Math.min(...d.map((p) => p.year)) }); })
      .catch(() => {});
  }, []);
  return n;
}

function Ladder({ onStart }: { onStart: () => void }) {
  const [ref, seen] = useSeen<HTMLOListElement>();
  const bank = useBankSize();
  const papers = usePaperCount();
  return (
    <section className="lp-band border-t border-border" data-testid="ladder">
      <div className="mx-auto max-w-6xl px-4">
        <h2 className="lp-h2 max-w-3xl">{tr('From Class 6 to a PhD entrance')}</h2>
        <p className="lp-lead">{tr('Pick your exam once. Practice, notes and mock tests follow it.')}</p>
        <ol ref={ref} className={`lp-ladder ${seen ? 'is-seen' : ''}`}>
          {LEVELS.map((l, i) => (
            <li key={l.name} style={{ '--i': i } as React.CSSProperties}>
              <button type="button" onClick={onStart} className="state">
                <span className="lp-formula"><M t={l.math} /></span>
                <b>{tr(l.name)}</b>
                <small>{tr(l.sub)}</small>
              </button>
            </li>
          ))}
        </ol>
        <dl className="lp-facts">
          {bank && bank.questions > 0 && <>
            <div><dd>{bank.questions.toLocaleString('en-IN')}</dd><dt>{tr('practice questions')}</dt></div>
            <div><dd>{bank.topics.toLocaleString('en-IN')}</dd><dt>{tr('topics')}</dt></div>
          </>}
          {papers && <div><dd>{papers.papers}</dd><dt>{tr('past physics papers, back to {year}', { year: papers.since })}</dt></div>}
          <div><dd>{TONGUES.length}</dd><dt>{tr('languages')}</dt></div>
        </dl>
        <p className="mt-6 text-sm text-muted-foreground">{tr('UPSC Civil Services Prelims is coming soon.')}</p>
      </div>
    </section>
  );
}

function Tongues() {
  const [at, setAt] = useState(() => Math.max(0, TONGUES.findIndex(([c]) => c === uiLang())));
  const [auto, setAuto] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!auto || !box.current) return;
    let timer = 0;
    const io = new IntersectionObserver(([e]) => {
      window.clearInterval(timer);
      if (e.isIntersecting) timer = window.setInterval(() => setAt((i) => (i + 1) % TONGUES.length), 2600);
    }, { threshold: 0.4 });
    io.observe(box.current);
    return () => { io.disconnect(); window.clearInterval(timer); };
  }, [auto]);
  const [code, name] = TONGUES[at];
  return (
    <section className="lp-band lp-tint" data-testid="tongues">
      <div ref={box} className="mx-auto max-w-6xl px-4">
        <h2 className="lp-h2 max-w-3xl">{tr('Study in the language you think in')}</h2>
        <p className="lp-lead">{tr('Questions, explanations and the AI tutor, in 10 languages. The maths stays exactly the same.')}</p>
        {/* all versions share one grid cell, so the height never jumps */}
        <div className="lp-tongues">
          {TONGUES.map(([c, , text], i) => <p key={c} lang={c} aria-hidden={i !== at} className={i === at ? 'is-on' : ''}>{text}</p>)}
        </div>
        <p className="mt-5 text-xl sm:text-2xl"><M t="a=g=9.8\,\mathrm{m/s^2}" /></p>
        <div className="mt-8 flex flex-wrap gap-2">
          {TONGUES.map(([c, n], i) => (
            <button key={c} type="button" lang={c} aria-pressed={i === at} onClick={() => { setAuto(false); setAt(i); }} className="lp-chip state">{n}</button>
          ))}
        </div>
        <div className="mt-6 min-h-11">
          {!auto && code !== uiLang() && <Button variant="outline" className="h-11" onClick={() => void setUiLang(code)}>{tr('Show this site in {language}', { language: name })}</Button>}
        </div>
      </div>
    </section>
  );
}

function Offline({ onUnder18 }: { onUnder18?: () => void }) {
  const [plane, setPlane] = useState(false);
  return (
    <section className="lp-band border-b border-border" data-testid="free-offline">
      <div className="mx-auto grid max-w-6xl gap-14 px-4 md:grid-cols-2 md:gap-20">
        <div>
          <h2 className="lp-h2">{tr('Under 18? Just start.')}</h2>
          <p className="lp-lead">{tr('No account, no name, nothing saved by us. Practice, mock tests, chapter notes, flashcards and your streak all stay on your device.')}</p>
          {onUnder18 && <Button size="lg" variant="outline" className="mt-7 h-12 px-6 text-base" onClick={onUnder18}>{tr('Study without an account')}</Button>}
        </div>
        <div>
          <h2 className="lp-h2">{tr('No signal? Keep going.')}</h2>
          <button type="button" role="switch" aria-checked={plane} onClick={() => setPlane(!plane)} className="lp-plane state" data-testid="airplane">
            <Plane className="h-5 w-5" /><span className="flex-1 text-left">{tr('Airplane mode')}</span><span className="lp-switch" />
          </button>
          <ul className="mt-2">
            {OFFLINE.map(({ icon: Icon, name, works }) => (
              <li key={name} className={`lp-off ${plane && !works ? 'is-off' : ''}`}>
                <Icon className="h-5 w-5 shrink-0" /><span className="flex-1">{tr(name)}</span>
                <span className="lp-off-mark">{plane ? works ? <><Check className="h-4 w-4" />{tr('Works offline')}</> : tr('Needs internet') : null}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-muted-foreground">{tr('Offline study is in the Android app.')}</p>
        </div>
      </div>
    </section>
  );
}

export function Landing({ onStart, onUnder18 }: { onStart: () => void; onUnder18?: () => void }) {
  const [theme] = useTheme();
  const [picked, setPicked] = useState<string | null>(null);
  const ripple = useRef<Ripple>(null);
  const pick = (id: string, x: number, y: number) => { setPicked(id); ripple.current?.(x, y, id === RIGHT ? 'right' : 'wrong'); };
  return (
    <div className="lp">
      <section className="relative isolate overflow-hidden" data-testid="hero">
        <WaveField key={theme} ref={ripple} className="-z-10" />
        <div className="mx-auto grid w-full max-w-6xl items-center gap-9 px-4 pt-10 pb-14 md:min-h-[calc(100svh-3.5rem)] md:grid-cols-[1.1fr_1fr] md:gap-14 md:py-16">
          <div data-quiet>
            <h1 className="lp-h1">{tr('Get it wrong here. Get it right in the exam.')}</h1>
            <p className="mt-4 max-w-xl text-muted-foreground sm:text-lg md:mt-6">{tr('Real exam practice that explains every mistake, then brings it back until you own it.')}</p>
            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 md:mt-9">
              <Button size="lg" className="h-12 px-6 text-base" onClick={onStart}>{tr('Start practising free')} <ArrowRight className="h-4 w-4" /></Button>
              {onUnder18 && <button type="button" onClick={onUnder18} data-testid="under-18" className="min-h-11 text-sm font-medium text-primary hover:underline">{tr('Under 18? Study without an account')}</button>}
            </div>
          </div>
          <TryIt picked={picked} onPick={pick} />
        </div>
      </section>

      <MistakeStory picked={picked && picked !== RIGHT ? picked : 'zero'} />
      <Ladder onStart={onStart} />
      <Tongues />
      <Offline onUnder18={onUnder18} />

      <section className="lp-band">
        <div className="mx-auto max-w-6xl px-4">
          <h2 className="lp-h2">{tr('Also in here')}</h2>
          <ul className="mt-8 grid gap-x-16 sm:grid-cols-2">
            {ALSO.map(({ icon: Icon, name, body }) => (
              <li key={name} className="flex gap-4 border-t border-border py-5">
                <Icon className="mt-0.5 h-6 w-6 shrink-0 text-primary" />
                <div><h3 className="font-semibold">{tr(name)}</h3><p className="mt-1 text-muted-foreground">{tr(body)}</p></div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="pricing" className="lp-band lp-tint scroll-mt-14">
        <div className="mx-auto max-w-6xl px-4">
          <h2 className="lp-h2">{tr('Simple, student-friendly pricing')}</h2>
          <p className="lp-lead mb-10">{tr('Start free. Upgrade only when exam season gets serious.')}</p>
          <PricingCards onStart={onStart} />
        </div>
      </section>

      <section className="lp-band">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 md:grid-cols-[1fr_1.6fr] md:gap-16">
          <h2 className="lp-h2">{tr('Questions')}</h2>
          <div>
            {faqs.map(([q, a]) => (
              <details key={q} className="lp-faq">
                <summary>{tr(q)}<span aria-hidden>+</span></summary>
                <p>{tr(a)}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section id="app" className="relative isolate overflow-hidden border-t border-border scroll-mt-14">
        <WaveField key={theme} className="-z-10" />
        <div className="mx-auto max-w-6xl px-4 py-24 md:py-36">
          <div className="max-w-xl" data-quiet>
            <h2 className="lp-h1">{tr('Your next mock could be your best one.')}</h2>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button size="lg" className="h-12 px-6 text-base" onClick={onStart}><Globe className="h-4 w-4" /> {tr('Start in your browser')}</Button>
              <Button size="lg" variant="outline" className="h-12 px-6 text-base" asChild>
                <a href={APPS.androidApk} target="_blank" rel="noopener noreferrer"><Download className="h-4 w-4" /> {tr('Download for Android')}</a>
              </Button>
            </div>
            <p className="mt-5 inline-flex items-center gap-1.5 text-sm text-muted-foreground"><Clock className="h-4 w-4" /> {tr('iOS: coming soon')}</p>
          </div>
        </div>
      </section>
    </div>
  );
}
