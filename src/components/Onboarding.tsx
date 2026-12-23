// First sign-in steps (same as the app): 1. language, 2. the exam you prepare for. Shown once per account,
// until the synced `onboarded` preference is true, so an account set up in the app isn't asked again here.
import { useEffect, useState } from 'react';
import { Check, GraduationCap, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Confetti } from './Confetti';
import { prefsLoaded, savePrefs, useLanguages, usePrefs } from '../lib/i18n';
import { API_BASE_URL } from '../services/api';
import { tr } from '../lib/tr';
import { LISTED_TRACKS, trackBlurb, trackTitle } from '../features/exams/tracks';

function useSuggestedLanguages(): string[] {
  const [codes, setCodes] = useState<string[]>([]);
  useEffect(() => {
    fetch(`${API_BASE_URL}/languages/suggest`).then((r) => (r.ok ? r.json() : null))
      .then((d) => setCodes(Array.isArray(d?.suggested) ? d.suggested : d?.suggested ? [d.suggested] : []))
      .catch(() => {});
  }, []);
  return codes;
}

function Choice({ selected, onClick, title, sub, testId, soon }: { selected: boolean; onClick: () => void; title: string; sub?: string; testId?: string; soon?: boolean }) {
  return (
    <button type="button" onClick={onClick} data-testid={testId} aria-pressed={selected} disabled={soon}
      className={`ob-choice state flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors disabled:cursor-default ${soon ? 'border-dashed border-border bg-card' : selected ? 'border-primary bg-primary/10' : 'border-border bg-card hover:border-primary/60'}`}>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        {sub && <span className="block text-xs text-muted-foreground">{sub}</span>}
      </span>
      {soon && <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground">{tr('Coming soon')}</span>}
      {selected && !soon && <Check className="h-4 w-4 shrink-0 text-primary" />}
    </button>
  );
}

function TrackList({ value, onPick }: { value: string; onPick: (id: string) => void }) {
  return (
    <div className="grid gap-2" data-testid="track-list">
      {LISTED_TRACKS.map((t) => (
        <Choice key={t.id} testId={`track-${t.id}`} selected={value === t.id} onClick={() => onPick(t.id)} title={trackTitle(t)} sub={trackBlurb(t)} soon={t.soon} />
      ))}
    </div>
  );
}

/** Exams → "Preparing for … · Change". */
export function TrackPickerDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const p = usePrefs();
  const pick = (id: string) => {
    savePrefs({ exam_track: id }).catch((e) => toast.error(e instanceof Error ? e.message : tr('Could not save')));
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{tr('What are you preparing for?')}</DialogTitle>
          <DialogDescription>{tr('Practice, mock tests, past papers and your daily review follow this. You can change it any time.')}</DialogDescription>
        </DialogHeader>
        <TrackList value={p.exam_track || ''} onPick={pick} />
      </DialogContent>
    </Dialog>
  );
}

/** Profile → shown while no exam is chosen (accounts from before onboarding, or someone who skipped). */
export function SetupBanner() {
  const p = usePrefs();
  const [open, setOpen] = useState(false);
  if (!prefsLoaded() || p.exam_track) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} data-testid="setup-banner"
        className="flex w-full items-center gap-3 rounded-xl border border-primary/40 bg-primary/10 p-3 text-left">
        <GraduationCap className="h-5 w-5 shrink-0 text-primary" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{tr('What are you preparing for?')}</span>
          <span className="block text-xs text-muted-foreground">{tr('Pick your exam so practice and mock tests fit you.')}</span>
        </span>
      </button>
      <TrackPickerDialog open={open} onOpenChange={setOpen} />
    </>
  );
}

/** Hello in each language (a proper greeting, so not in the catalog). */
const HELLO: Record<string, string> = {
  en: 'Hello!', hi: 'नमस्ते!', 'hi-Latn': 'Namaste!', ml: 'നമസ്കാരം!', ta: 'வணக்கம்!', te: 'నమస్కారం!', bn: 'নমস্কার!', es: '¡Hola!', fr: 'Bonjour !', 'zh-Hans': '你好！',
};
/** What the ball says once an exam is picked. */
const cheer = (id: string) => id.startsWith('school_class') ? tr('Great pick! Let\'s make it fun.') : id.startsWith('cbse') ? tr('Boards, here we come!')
  : id === 'pg_physics' ? tr('Bold choice. Bring coffee.') : id ? tr('Big goal. Small steps. Let\'s go!') : '';

/** The guide on top of each step: the ball hops along the path and talks. */
function Guide({ at, says }: { at: 0 | 1 | 2; says: string }) {
  return (
    <div className="ob-guide" style={{ '--at': at } as React.CSSProperties} aria-live="polite">
      <p key={says} className="ob-says">{says}</p>
      <div className="ob-path" aria-hidden><i className="ob-ball" key={at} />{[0, 1, 2].map((i) => <span key={i} className={i <= at ? 'is-done' : ''} />)}</div>
    </div>
  );
}

// Saving a language re-renders the whole site (main.tsx keys <App/> by it), so the step is remembered out here.
let savedStep: 0 | 1 = 0;

/** Mounted once in the signed-in app shell. */
export function Onboarding() {
  const p = usePrefs();
  const all = useLanguages();
  const suggested = useSuggestedLanguages();
  const [step, show] = useState<0 | 1>(savedStep);
  const setStep = (s: 0 | 1) => { savedStep = s; show(s); };
  const [lang, setLang] = useState('');
  const [track, setTrack] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [party, setParty] = useState(false); // saved; the last screen stays until they press the button
  const open = !done && prefsLoaded() && (party || (p as Record<string, unknown>).onboarded !== true);
  useEffect(() => { if (open) { setLang((l) => l || p.lang || 'en'); setTrack((t) => t || p.exam_track || ''); } }, [open, p.lang, p.exam_track]);
  if (!open) return null;

  const first = ['en', ...suggested.filter((c) => c !== 'en')];
  const ordered = [...first.map((c) => all.find((l) => l.code === c)).filter((l): l is NonNullable<typeof l> => !!l),
    ...all.filter((l) => !first.includes(l.code))];

  const nextFromLanguage = async () => {
    setBusy(true);
    savedStep = 1;
    try { await savePrefs({ lang }); setStep(1); }
    catch (e) { savedStep = 0; toast.error(e instanceof Error ? e.message : tr('Could not save')); }
    finally { setBusy(false); }
  };
  // Every step can be skipped (user decision 2026-12-14): the language stays, no exam means Exams asks later.
  const skip = async () => {
    if (step === 0) { setStep(1); return; }
    setBusy(true);
    try { await savePrefs({ onboarded: true }); savedStep = 0; setDone(true); }
    catch (e) { toast.error(e instanceof Error ? e.message : tr('Could not save')); }
    finally { setBusy(false); }
  };
  const finish = async () => {
    setBusy(true);
    setParty(true);
    try { await savePrefs({ exam_track: track, onboarded: true }); savedStep = 0; }
    catch (e) { setParty(false); toast.error(e instanceof Error ? e.message : tr('Could not save')); }
    finally { setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={() => { /* the two steps can't be dismissed */ }}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto [&>button]:hidden" data-testid="onboarding"
        onOpenAutoFocus={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()} onPointerDownOutside={(e) => e.preventDefault()}>
        {party && !busy ? <div className="py-4 text-center" data-testid="onboarding-done">
          <Confetti />
          <div aria-hidden className="bouncer scale-125"><i /></div>
          <DialogHeader className="mt-8 sm:text-center">
            <DialogTitle className="text-2xl">{tr('You\'re all set!')}</DialogTitle>
            <DialogDescription className="text-base">{tr('Get things wrong, find out why, get them right. That\'s the whole trick.')}</DialogDescription>
          </DialogHeader>
          <Button size="lg" className="mt-7 h-12 w-full text-base" onClick={() => setDone(true)} data-testid="onboarding-go">{tr('Let\'s go')}</Button>
        </div> : <>
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-muted-foreground">{tr('Step {p0} of 2', { p0: step + 1 })}</p>
          <Button variant="ghost" size="sm" onClick={skip} disabled={busy} data-testid="onboarding-skip">{tr('Skip')}</Button>
        </div>
        <Guide at={step === 0 ? 0 : track ? 2 : 1} says={step === 0 ? HELLO[lang] ?? HELLO.en : cheer(track) || tr('Nice! Now pick your goal.')} />
        {step === 0 ? <>
          <DialogHeader>
            <DialogTitle>{tr('Which language do you want to study in?')}</DialogTitle>
            <DialogDescription>{tr('Questions, explanations and the AI tutor use it. Anything not translated yet stays in English.')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2" data-testid="onboarding-languages">
            {ordered.map((l) => (
              <Choice key={l.code} testId={`ob-lang-${l.code}`} selected={lang === l.code} onClick={() => setLang(l.code)}
                title={l.native} sub={l.native !== l.name ? l.name : suggested.includes(l.code) ? tr('Suggested for you') : undefined} />
            ))}
          </div>
          {/* in a <div>: the dialog hides its direct child buttons (its own close button) */}
          <div className="sticky -bottom-6 -mx-6 -mb-6 bg-background px-6 pt-3 pb-6">
            <Button className="h-11 w-full" onClick={nextFromLanguage} disabled={busy || !lang} data-testid="onboarding-next">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} {tr('Next')}
            </Button>
          </div>
        </> : <>
          <DialogHeader>
            <DialogTitle>{tr('What are you preparing for?')}</DialogTitle>
            <DialogDescription>{tr('We pick your practice, mock tests, past papers and daily review from this. You can change it later in Exams.')}</DialogDescription>
          </DialogHeader>
          <TrackList value={track} onPick={setTrack} />
          <div className="sticky -bottom-6 -mx-6 -mb-6 flex gap-2 bg-background px-6 pt-3 pb-6">
            <Button className="h-11" variant="outline" onClick={() => setStep(0)} disabled={busy}>{tr('Back')}</Button>
            <Button className="h-11 flex-1" onClick={finish} disabled={busy || !track} data-testid="onboarding-finish">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} {tr('Start studying')}
            </Button>
          </div>
        </>}
        </>}
      </DialogContent>
    </Dialog>
  );
}
