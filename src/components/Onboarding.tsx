// First sign-in steps (same as the app): 1. language, 2. the exam you prepare for. Shown once per account,
// until the synced `onboarded` preference is true, so an account set up in the app isn't asked again here.
import { useEffect, useState } from 'react';
import { Check, GraduationCap, Languages, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { prefsLoaded, savePrefs, useLanguages, usePrefs } from '../lib/i18n';
import { API_BASE_URL } from '../services/api';
import { tr } from '../lib/tr';
import { EXAM_TRACKS, trackBlurb, trackTitle } from '../features/exams/tracks';

function useSuggestedLanguages(): string[] {
  const [codes, setCodes] = useState<string[]>([]);
  useEffect(() => {
    fetch(`${API_BASE_URL}/languages/suggest`).then((r) => (r.ok ? r.json() : null))
      .then((d) => setCodes(Array.isArray(d?.suggested) ? d.suggested : d?.suggested ? [d.suggested] : []))
      .catch(() => {});
  }, []);
  return codes;
}

function Choice({ selected, onClick, title, sub, testId }: { selected: boolean; onClick: () => void; title: string; sub?: string; testId?: string }) {
  return (
    <button type="button" onClick={onClick} data-testid={testId} aria-pressed={selected}
      className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors ${selected ? 'border-primary bg-primary/10' : 'border-border bg-card hover:border-primary/60'}`}>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        {sub && <span className="block text-xs text-muted-foreground">{sub}</span>}
      </span>
      {selected && <Check className="h-4 w-4 shrink-0 text-primary" />}
    </button>
  );
}

function TrackList({ value, onPick }: { value: string; onPick: (id: string) => void }) {
  return (
    <div className="grid gap-2" data-testid="track-list">
      {EXAM_TRACKS.map((t) => (
        <Choice key={t.id} testId={`track-${t.id}`} selected={value === t.id} onClick={() => onPick(t.id)} title={trackTitle(t)} sub={trackBlurb(t)} />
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

/** Mounted once in the signed-in app shell. */
export function Onboarding() {
  const p = usePrefs();
  const all = useLanguages();
  const suggested = useSuggestedLanguages();
  const [step, setStep] = useState<0 | 1>(0);
  const [lang, setLang] = useState('');
  const [track, setTrack] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const open = !done && prefsLoaded() && (p as Record<string, unknown>).onboarded !== true;
  useEffect(() => { if (open) { setLang((l) => l || p.lang || 'en'); setTrack((t) => t || p.exam_track || ''); } }, [open, p.lang, p.exam_track]);
  if (!open) return null;

  const first = ['en', ...suggested.filter((c) => c !== 'en')];
  const ordered = [...first.map((c) => all.find((l) => l.code === c)).filter((l): l is NonNullable<typeof l> => !!l),
    ...all.filter((l) => !first.includes(l.code))];

  const nextFromLanguage = async () => {
    setBusy(true);
    try { await savePrefs({ lang }); setStep(1); }
    catch (e) { toast.error(e instanceof Error ? e.message : tr('Could not save')); }
    finally { setBusy(false); }
  };
  const finish = async () => {
    setBusy(true);
    try { await savePrefs({ exam_track: track, onboarded: true }); setDone(true); toast.success(tr("You're all set. Happy studying!")); }
    catch (e) { toast.error(e instanceof Error ? e.message : tr('Could not save')); }
    finally { setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={() => { /* the two steps can't be dismissed */ }}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto [&>button]:hidden" data-testid="onboarding"
        onEscapeKeyDown={(e) => e.preventDefault()} onPointerDownOutside={(e) => e.preventDefault()}>
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{tr('Step {p0} of 2', { p0: step + 1 })}</p>
        {step === 0 ? <>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Languages className="h-5 w-5 text-primary" /> {tr('Which language do you want to study in?')}</DialogTitle>
            <DialogDescription>{tr('Questions, explanations and the AI tutor use it. Anything not translated yet stays in English.')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2" data-testid="onboarding-languages">
            {ordered.map((l) => (
              <Choice key={l.code} testId={`ob-lang-${l.code}`} selected={lang === l.code} onClick={() => setLang(l.code)}
                title={l.native} sub={l.native !== l.name ? l.name : suggested.includes(l.code) ? tr('Suggested for you') : undefined} />
            ))}
          </div>
          <Button onClick={nextFromLanguage} disabled={busy || !lang} data-testid="onboarding-next">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} {tr('Next')}
          </Button>
        </> : <>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><GraduationCap className="h-5 w-5 text-primary" /> {tr('What are you preparing for?')}</DialogTitle>
            <DialogDescription>{tr('We pick your practice, mock tests, past papers and daily review from this. You can change it later in Exams.')}</DialogDescription>
          </DialogHeader>
          <TrackList value={track} onPick={setTrack} />
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setStep(0)} disabled={busy}>{tr('Back')}</Button>
            <Button className="flex-1" onClick={finish} disabled={busy || !track} data-testid="onboarding-finish">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} {tr('Start studying')}
            </Button>
          </div>
        </>}
      </DialogContent>
    </Dialog>
  );
}
