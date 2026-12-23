import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Bot, Check, Flame, Headphones, Pause, SkipBack, SkipForward, X } from 'lucide-react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { t_, tr } from '../../lib/tr';

/** One formula, rendered. */
export const M = ({ t }: { t: string }) => <span dangerouslySetInnerHTML={{ __html: katex.renderToString(t, { throwOnError: false }) }} />;

/** The question the whole page follows. "Zero" is the classic slip: the velocity is zero at the top, not the acceleration. */
export const QUESTION = t_('A ball is thrown straight up. What is its acceleration at the highest point?');
export const OPTIONS = [
  { id: 'zero', math: '0', text: '' },
  { id: 'up', math: 'g', text: t_('upwards') },
  { id: 'down', math: 'g', text: t_('downwards') },
];
export const RIGHT = 'down';

export function OptionRow({ id, mark, children }: { id: string; mark?: 'right' | 'wrong'; children?: ReactNode }) {
  const o = OPTIONS.find((x) => x.id === id)!;
  return (
    <span className={`lp-option ${mark ? `is-${mark}` : ''}`}>
      <span className="lp-bullet">{mark === 'right' ? <Check className="h-3.5 w-3.5" /> : mark === 'wrong' ? <X className="h-3.5 w-3.5" /> : null}</span>
      <span><M t={o.math} />{o.text && ` ${tr(o.text)}`}</span>
      {children}
    </span>
  );
}

/** The ball going up and down: its velocity arrow shrinks and turns over, its acceleration arrow never changes. */
export function ThrownBall({ className = '' }: { className?: string }) {
  return (
    <span aria-hidden className={`lp-throw ${className}`}>
      <span className="lp-ground" />
      <span className="lp-ball">
        <span className="lp-arrow lp-v"><i /></span>
        <span className="lp-arrow lp-a"><i /></span>
      </span>
      <span className="lp-tag lp-tag-v"><M t="v" /></span>
      <span className="lp-tag lp-tag-a"><M t="a=g" /></span>
    </span>
  );
}

const GAPS = [1, 3, 7, 14, 30];
const STEPS = [
  { title: t_('You miss a question'), body: t_('Timed practice and full mock tests, with multiple choice, multi-correct and numerical questions. A wrong answer is where the work starts, not where it ends.') },
  { title: t_('You see exactly why'), body: t_('Every practice question comes with a step-by-step explanation. Still stuck? Ask the AI tutor about that very question and the answer you picked.') },
  { title: t_('It comes back before you forget'), body: t_('Questions you miss turn into flashcards. Each time you get one right it waits longer: 1 day, then 3, 7, 14 and 30.') },
  { title: t_('You hear it on the way'), body: t_('The weekly Mistake Podcast talks you through what you missed. It\'s on every plan, and in the Android app it plays offline with the screen off.') },
  { title: t_('Next time, you get it right'), body: t_('The idea turns up again in a mock, and now it\'s yours. Your streak and your accuracy by topic show how far you\'ve come.') },
];

function Scene({ on, title, children }: { on: boolean; title: string; children: ReactNode }) {
  return (
    <div className={`lp-scene ${on ? 'is-on' : ''}`}>
      <p className="lp-scene-title">{title}</p>
      {children}
    </div>
  );
}

function StoryPhone({ step, picked }: { step: number; picked: string }) {
  return (
    <div aria-hidden className="lp-phone" data-testid="story-phone" data-step={step}>
      <div className="lp-screen">
        <Scene on={step === 0} title={tr('Physics practice')}>
          <p className="lp-q">{tr(QUESTION)}</p>
          <div className="mt-3 grid gap-2">
            {OPTIONS.map((o) => (
              <OptionRow key={o.id} id={o.id} mark={o.id === picked ? 'wrong' : o.id === RIGHT ? 'right' : undefined}>
                {o.id === picked && <span className="ml-auto text-xs opacity-80">{tr('Your answer')}</span>}
              </OptionRow>
            ))}
          </div>
        </Scene>

        <Scene on={step === 1} title={tr('Explanation')}>
          <div className="flex gap-3">
            <ThrownBall className="h-36 w-24 shrink-0" />
            <p className="self-center text-sm leading-relaxed">{tr('At the top the velocity is zero for an instant. Gravity never switches off.')}<span className="mt-1 block"><M t="v=0,\quad a=g" /></span></p>
          </div>
          <p className="lp-bubble is-me lp-in" style={{ animationDelay: '.35s' }}>{tr('But it stops there, doesn\'t it?')}</p>
          <p className="lp-bubble lp-in" style={{ animationDelay: '1s' }}><Bot className="mr-1.5 inline h-4 w-4 text-primary" />{tr('For an instant, yes. But its velocity is still changing, and that change is the acceleration.')}</p>
        </Scene>

        <Scene on={step === 2} title={tr('Mistake flashcards')}>
          <div className="lp-flip">
            <div className="lp-flip-in">
              <div className="lp-face">{tr(QUESTION)}</div>
              <div className="lp-face lp-back"><span className="text-3xl"><M t="g" /></span><span>{tr('downwards')}</span></div>
            </div>
          </div>
          <div className="mt-5 flex items-end justify-between gap-1">
            {GAPS.map((d, i) => (
              <span key={d} className="lp-gap" style={{ animationDelay: `${0.9 + i * 0.35}s` }}><b>{d}</b><small>{d === 1 ? tr('day') : tr('days')}</small></span>
            ))}
          </div>
        </Scene>

        <Scene on={step === 3} title={tr('Mistake Podcast')}>
          <div className="lp-wave">{Array.from({ length: 27 }, (_, i) => (
            <i key={i} style={{ height: `${24 + Math.round(Math.abs(Math.sin(i * 1.7) + Math.sin(i * 0.6)) * 36)}%`, animationDelay: `${-(i * 137) % 1100}ms` }} />
          ))}</div>
          <p className="lp-line lp-in" style={{ animationDelay: '.3s' }}>{tr('So the ball stops at the top. Is gravity off?')}</p>
          <p className="lp-line is-b lp-in" style={{ animationDelay: '1.3s' }}>{tr('Never. It pulls just as hard the whole way.')}</p>
          <div className="mt-auto flex items-center justify-center gap-7 pt-3"><SkipBack className="h-5 w-5" /><span className="lp-play"><Pause className="h-5 w-5" /></span><SkipForward className="h-5 w-5" /></div>
          <p className="mt-2 flex items-center justify-center gap-1.5 text-xs text-muted-foreground"><Headphones className="h-3.5 w-3.5" />{tr('Plays offline')}</p>
        </Scene>

        <Scene on={step === 4} title={tr('Mock test')}>
          <p className="lp-q">{tr(QUESTION)}</p>
          <div className="mt-3"><OptionRow id={RIGHT} mark="right"><b className="lp-in ml-auto tabular-nums" style={{ animationDelay: '.5s' }}>+4</b></OptionRow></div>
          <div className="lp-streak">
            <Flame className="h-9 w-9 text-primary" />
            <span><b className="block text-lg leading-tight">{tr('{n} day streak', { n: 7 })}</b>
              <span className="mt-1.5 flex gap-1.5">{Array.from({ length: 7 }, (_, i) => <i key={i} style={{ animationDelay: `${0.6 + i * 0.12}s` }} />)}</span></span>
          </div>
        </Scene>
      </div>
    </div>
  );
}

/** Scroll story: the phone stays put (native sticky, no scroll hijacking) and shows the step whose text is in the reading line. */
export function MistakeStory({ picked }: { picked: string }) {
  const [step, setStep] = useState(0);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    let io: IntersectionObserver | undefined;
    const wide = window.matchMedia('(min-width: 768px)');
    const watch = () => {
      io?.disconnect();
      // a line across the screen: the middle on wide screens, below the phone on narrow ones
      io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) setStep(Number((e.target as HTMLElement).dataset.i)); }),
        { rootMargin: wide.matches ? '-50% 0px -50% 0px' : '-80% 0px -20% 0px' });
      list.current?.querySelectorAll('li').forEach((li) => io!.observe(li));
    };
    watch();
    wide.addEventListener('change', watch);
    return () => { io?.disconnect(); wide.removeEventListener('change', watch); };
  }, []);

  return (
    <section id="how" className="scroll-mt-14 border-t border-border" data-testid="story">
      <div className="mx-auto max-w-6xl px-4 pt-16 md:pt-28">
        <h2 className="lp-h2 max-w-2xl">{tr('Follow one mistake until it\'s a mark')}</h2>
      </div>
      <div className="mx-auto max-w-6xl px-4 md:grid md:grid-cols-[1fr_minmax(0,24rem)] md:gap-16 lg:gap-28">
        <div className="lp-stage md:order-2"><StoryPhone step={step} picked={picked} /></div>
        <ol ref={list} className="md:order-1">
          {STEPS.map((s, i) => (
            <li key={s.title} data-i={i} data-on={i === step} className="lp-step">
              <div>
                <h3 className="text-2xl font-bold tracking-tight md:text-4xl">{tr(s.title)}</h3>
                <p className="mt-2 max-w-md text-muted-foreground md:mt-4 md:text-lg">{tr(s.body)}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
