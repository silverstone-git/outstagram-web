// The birth-date question (accounts made with Google, or with the date the sign-up form used to pre-fill) and the
// note shown where social features are off. Under-18 accounts are for studying only until parents can give consent.
import { useState } from 'react';
import { BookOpen, Cake, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { prefsLoaded, saveBirthDate, useAccount, usePrefs } from '../lib/i18n';
import { tr } from '../lib/tr';

const today = () => new Date().toISOString().slice(0, 10);

export function BirthDateDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try { await saveBirthDate(date); onClose(); }
    catch (err) { toast.error(err instanceof Error ? err.message : tr('Could not save')); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-md" data-testid="birth-date">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Cake className="h-5 w-5 text-primary" /> {tr('When were you born?')}</DialogTitle>
          <DialogDescription>{tr('We use it to show you the right features. Check it before you save: you can only set it once. Other people never see it.')}</DialogDescription>
        </DialogHeader>
        <p className="rounded-lg border border-border bg-secondary/40 p-3 text-sm" data-testid="birth-date-note">
          {tr('Under 18? Posts, groups, following and other social features will be off for now. Everything for studying works: practice, notes, the AI tutor and streaks.')}
        </p>
        <form onSubmit={save} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="birth-date-input">{tr('Date of Birth')}</Label>
            <Input id="birth-date-input" type="date" min="1920-01-01" max={today()} value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>{tr('Not now')}</Button>
            <Button type="submit" className="flex-1" disabled={busy || !date} data-testid="birth-date-save">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} {tr('Save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Mounted once in the app shell: asks after the first sign-in steps, once per visit. */
export function BirthDatePrompt() {
  const account = useAccount();
  const onboarded = (usePrefs() as Record<string, unknown>).onboarded === true;
  const [later, setLater] = useState(false);
  if (!prefsLoaded() || !onboarded || !account.needsBirthDate || later) return null;
  return <BirthDateDialog open onClose={() => setLater(true)} />;
}

/** On the profile, in place of posts, followers and groups. */
export function StudyOnlyCard() {
  const account = useAccount();
  const [asking, setAsking] = useState(false);
  if (account.social) return null;
  const ask = account.reason === 'age_needed';
  return (
    <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-4 text-left" data-testid="study-only">
      <BookOpen className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
      <div className="min-w-0 flex-1 space-y-2">
        <p className="text-sm font-medium">{ask ? tr('Tell us your date of birth') : tr('Your account is all about studying')}</p>
        <p className="text-sm text-muted-foreground">{ask
          ? tr('Then we can show you the right features. Practice, notes and the AI tutor already work.')
          : tr('Practice, notes, the AI tutor and streaks are all yours. Posts, groups and following open when you turn 18.')}</p>
        {ask && <Button size="sm" onClick={() => setAsking(true)}>{tr('Add date of birth')}</Button>}
      </div>
      {asking && <BirthDateDialog open onClose={() => setAsking(false)} />}
    </div>
  );
}
