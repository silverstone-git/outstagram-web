import { BookOpenCheck, Bot, Trophy, Users, Sigma, Timer, ArrowRight, Sparkles, Smartphone, Download, Clock, Globe } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { PricingCards } from './PricingCards';
import { useBankSize } from './plans';
import { APPS } from './routes';
import { t_, tr } from '../../lib/tr';
import { useTheme } from '../../lib/theme';
import { HeroScene } from './HeroScene';

const features = [
  { icon: Timer, title: t_('Real exam practice'), body: t_('Timed papers with MCQ, multi-correct and numerical questions, just like the real thing. Proper maths rendering, no blurry screenshots.') },
  { icon: Bot, title: t_('An AI tutor on every question'), body: t_('Stuck on Q14? Ask. The tutor reads the same textbooks you do and explains step by step, at your level.') },
  { icon: BookOpenCheck, title: t_('Know what to revise'), body: t_('See your accuracy and time per topic after every attempt, so you spend tonight on the chapters that need it.') },
  { icon: Users, title: t_('Study with friends'), body: t_('Follow classmates, share notes and results, cheer each other on. A feed that is about learning, not scrolling.') },
  { icon: Sigma, title: t_('Save the formulas that matter'), body: t_('Long-press any equation to keep it. Your own formula sheet builds itself while you practise.') },
  { icon: Trophy, title: t_('Share your wins'), body: t_('Post your score to your feed in one tap. Every good mock deserves a little applause.') },
];

const steps = [
  [t_('Sign up free'), t_('Use Google or a username. Takes ten seconds.')],
  [t_('Pick a subject and practise'), t_('Quick practice from the question bank, or a full timed paper.')],
  [t_('Learn from every mistake'), t_('Open the tutor on any question you got wrong and actually get it.')],
];

const faqs = [
  [t_('Is Outstagram free?'), t_('Yes. Practice exams are free, and the free plan includes AI tutor messages every hour. A Pro pass (₹99) raises the limits for a month; Contributor (₹499) adds unlimited posts and AI help and big videos.')],
  [t_('Do passes renew automatically?'), t_('No. Pro and Contributor are one-time passes. When it ends you go back to Free; nothing is charged again unless you buy another pass.')],
  [t_('Which subjects are covered?'), t_('We started with physics and are adding more subjects. More are on the way.')],
  [t_('Can I use it on my phone?'), t_('Yes. The web version works in any modern mobile browser, and there is an Android app you can download from the "Use it anywhere" section above. The iOS app is in the works.')],
];

export function Landing({ onStart, onUnder18 }: { onStart: () => void; onUnder18?: () => void }) {
  const bank = useBankSize();
  const [theme] = useTheme();
  return (
    <>
      {/* Hero: three.js scene behind (HeroScene), text on a soft scrim so it stays readable */}
      <section className="relative isolate overflow-hidden min-h-[calc(100svh-3.5rem)] flex items-center" data-testid="hero">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute -top-32 left-1/2 h-[28rem] w-[28rem] -translate-x-1/2 rounded-full bg-primary/20 blur-3xl" />
          <div className="absolute top-40 -right-24 h-72 w-72 rounded-full bg-accent/15 blur-3xl" />
        </div>
        <HeroScene key={theme} className="pointer-events-none absolute inset-0 -z-10" />
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_center,var(--background)_0%,transparent_70%)] md:bg-[radial-gradient(ellipse_at_25%_50%,var(--background)_0%,transparent_60%)] opacity-80" />
        <div className="mx-auto w-full max-w-6xl px-4 pt-56 pb-16 sm:py-24 md:pt-24 text-center md:text-left">
          <div className="md:max-w-xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card/80 backdrop-blur px-3 py-1 text-xs text-muted-foreground">
            <Sparkles className="h-3.5 w-3.5 text-primary" /> {tr('Exam prep that actually feels good')}
          </span>
          <h1 className="mt-6 text-4xl font-extrabold tracking-tight sm:text-6xl">
            {tr('Practise smarter.')}{' '}
            <span className="bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">{tr('Ask anything.')}</span>{' '}
            {tr('Show off your progress.')}</h1>
          <p className="mt-5 max-w-2xl text-lg text-muted-foreground mx-auto md:mx-0">
            {tr('Outstagram is where students take real practice exams, get unstuck with an AI tutor that knows the textbook, and share the journey with friends.')}
          </p>
          <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center md:justify-start">
            <Button size="lg" className="h-12 px-8 text-base shadow-lg shadow-primary/20" onClick={onStart}>
              {tr('Start practising free')} <ArrowRight className="h-4 w-4" />
            </Button>
            <Button size="lg" variant="outline" className="h-12 px-8 text-base bg-background/60 backdrop-blur" asChild>
              <a href="#how">{tr('See how it works')}</a>
            </Button>
          </div>
          {onUnder18 && <button type="button" onClick={onUnder18} data-testid="under-18" className="mt-4 text-sm font-medium text-primary hover:underline">{tr('Under 18? Study without an account')}</button>}
          <p className="mt-6 text-sm text-muted-foreground">
            {tr('PG physics (GATE, CSIR NET, TIFR) · JEE · NEET · CUET · CBSE')}
          </p>
          {bank && bank.questions > 0 && (
            <p className="mt-1 text-sm text-muted-foreground">
              {tr('{n} practice questions across {m} topics, and growing.', { n: bank.questions.toLocaleString('en-IN'), m: bank.topics })}
            </p>
          )}
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="mx-auto max-w-6xl px-4 py-16">
        <h2 className="text-center text-3xl font-bold">{tr('Everything you need between now and exam day')}</h2>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map(({ icon: Icon, title, body }) => (
            <div key={title} className="rounded-2xl border border-border bg-card p-6 transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/5">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="h-5 w-5" /></span>
              <h3 className="mt-4 font-semibold">{tr(title)}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{tr(body)}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="mx-auto max-w-5xl px-4 py-16 scroll-mt-20">
        <h2 className="text-center text-3xl font-bold">{tr('Three steps. That\'s it.')}</h2>
        <ol className="mt-10 grid gap-6 sm:grid-cols-3">
          {steps.map(([t, b], i) => (
            <li key={t} className="rounded-2xl border border-border bg-card p-6">
              <span className="text-4xl font-extrabold text-primary/70">{i + 1}</span>
              <h3 className="mt-2 font-semibold">{tr(t)}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{tr(b)}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Pricing */}
      <section id="pricing" className="px-4 py-16 scroll-mt-20">
        <h2 className="text-center text-3xl font-bold">{tr('Simple, student-friendly pricing')}</h2>
        <p className="mt-2 mb-10 text-center text-muted-foreground">{tr('Start free. Upgrade only when exam season gets serious.')}</p>
        <PricingCards onStart={onStart} />
      </section>

      {/* Get the app */}
      <section id="app" className="mx-auto max-w-4xl px-4 py-16 scroll-mt-20">
        <div className="flex flex-col items-center gap-6 rounded-3xl border border-border bg-card p-8 text-center sm:flex-row sm:text-left">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary"><Smartphone className="h-7 w-7" /></span>
          <div className="flex-1">
            <h2 className="text-2xl font-bold">{tr('Use it anywhere')}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{tr('The web version works right now in any browser, on your laptop or your phone. Prefer an app? Download the Outstagram Android app. The iOS app is in the works.')}</p>
          </div>
          <div className="flex shrink-0 flex-col gap-2 sm:items-end">
            <Button size="lg" onClick={onStart}>
              <Globe className="h-4 w-4" /> {tr('Use the web version')}
            </Button>
            <Button size="lg" variant="outline" asChild>
              <a href={APPS.androidApk} target="_blank" rel="noopener noreferrer"><Download className="h-4 w-4" /> {tr('Download for Android')}</a>
            </Button>
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Clock className="h-3.5 w-3.5" /> {tr('iOS: coming soon')}</span>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-4 py-16">
        <h2 className="text-center text-3xl font-bold">{tr('Questions')}</h2>
        <div className="mt-8 space-y-3">
          {faqs.map(([q, a]) => (
            <details key={q} className="group rounded-xl border border-border bg-card p-4">
              <summary className="cursor-pointer list-none font-medium flex justify-between">{tr(q)}<span className="text-muted-foreground group-open:rotate-45 transition">+</span></summary>
              <p className="mt-2 text-sm text-muted-foreground">{tr(a)}</p>
            </details>
          ))}
        </div>
      </section>

      {/* Final CTA */}
      <section className="px-4 pb-20">
        <div className="mx-auto max-w-4xl rounded-3xl bg-gradient-to-br from-primary to-accent p-10 text-center text-primary-foreground">
          <h2 className="text-3xl font-bold">{tr('Your next mock could be your best one.')}</h2>
          <p className="mt-2 opacity-90">{tr('Join free and take your first practice paper today.')}</p>
          <Button size="lg" variant="secondary" className="mt-6 h-12 px-8 text-base" onClick={onStart}>{tr('Create my free account')}</Button>
        </div>
      </section>
    </>
  );
}
