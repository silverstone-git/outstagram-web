// "When were you born?": asked before any new account, and once of older accounts without a date. Under 18 means no
// account; they study without one and nothing about them reaches us (lib/age.ts).
import { useState } from 'react';
import { BookOpen, Cake, Loader2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { prefsLoaded, resetPrefs, saveBirthDate, useAccount, usePrefs } from '../lib/i18n';
import { enterStudyOnly, isAdult, rememberAdult } from '../lib/age';
import { tr } from '../lib/tr';
import { OutstagramAPI } from '../services/api';
import { pageHref } from '../features/public/routes';

const today = () => new Date().toISOString().slice(0, 10);

/** What under-18s get and why, in short. */
export function UnderAgeNote() {
  return (
    <div className="space-y-2 rounded-lg border border-border bg-secondary/40 p-3 text-sm" data-testid="birth-date-note">
      <p><b>{tr('Under 18?')}</b> {tr('You can study here without an account: practice, mock tests, past papers and notes. We don\'t ask for your name or save your answers, so the AI tutor, streaks, posts and groups are off.')}</p>
      <p className="flex items-start gap-1.5 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>{tr('Why: Section 9 of India\'s Digital Personal Data Protection (DPDP) Act, 2023 protects the data of under-18s.')}</span></p>
    </div>
  );
}

/** `username`: the signed-in account that is answering; under 18, that account gets deleted. */
export function BirthDateDialog({ open, onClose, onAdult, username }: {
  open: boolean; onClose: () => void; onAdult: (dob: string) => Promise<void> | void; username?: string;
}) {
  const [date, setDate] = useState('');
  const [under, setUnder] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<void> | void) => {
    setBusy(true);
    try { await f(); } catch (err) { toast.error(err instanceof Error ? err.message : tr('Could not save')); } finally { setBusy(false); }
  };
  const next = (e: React.FormEvent) => {
    e.preventDefault();
    if (date < '1920-01-01' || date > today()) { toast.error(tr('Enter a valid date of birth')); return; }
    if (!isAdult(date)) { setUnder(true); return; } // the date stays in this browser
    void run(() => onAdult(date));
  };
  const study = () => run(async () => {
    if (username) {
      await OutstagramAPI.deleteMyAccount(username);
      OutstagramAPI.removeAuthToken();
      localStorage.removeItem('outstagram_user');
      resetPrefs();
    }
    enterStudyOnly(date);
    window.location.href = pageHref('');
  });
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto" data-testid="birth-date">
        {under ? (<>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><BookOpen className="h-5 w-5 text-primary" /> {tr('You can study without an account')}</DialogTitle>
            <DialogDescription>{tr('Your birth date and your results stay in this browser. We don\'t save them.')}</DialogDescription>
          </DialogHeader>
          {username && (
            <p className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm" data-testid="under-18-delete">
              {tr('Accounts are for people aged 18 or over, so @{name} will be deleted with everything in it: exam attempts, tutor chats, streaks and posts. This can\'t be undone.', { name: username })}
            </p>
          )}
          <div className={`flex flex-col gap-2 ${username ? '' : 'sm:flex-row'}`}>
            <Button type="button" variant="outline" onClick={() => setUnder(false)} disabled={busy}>{tr('Change the date')}</Button>
            <Button type="button" className={username ? '' : 'flex-1'} variant={username ? 'destructive' : 'default'} onClick={study} disabled={busy} data-testid="under-18-go">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} {username ? tr('Delete my account and keep studying') : tr('Start studying')}
            </Button>
          </div>
        </>) : (<>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Cake className="h-5 w-5 text-primary" /> {tr('When were you born?')}</DialogTitle>
            <DialogDescription>{tr('You need to be 18 or over to have an account. Other people never see your birth date.')}</DialogDescription>
          </DialogHeader>
          <UnderAgeNote />
          <form onSubmit={next} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="birth-date-input">{tr('Date of Birth')}</Label>
              <Input id="birth-date-input" type="date" min="1920-01-01" max={today()} value={date} onChange={(e) => setDate(e.target.value)} required />
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose} disabled={busy}>{tr('Not now')}</Button>
              <Button type="submit" className="flex-1" disabled={busy || !date} data-testid="birth-date-save">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} {tr('Continue')}
              </Button>
            </div>
          </form>
        </>)}
      </DialogContent>
    </Dialog>
  );
}

/** Signed out, before something that can create an account: `then` runs once an adult has answered. */
export function AskAge({ then, onClose }: { then: (dob: string) => void; onClose: () => void }) {
  return <BirthDateDialog open onClose={onClose} onAdult={(dob) => { rememberAdult(dob); then(dob); }} />;
}

/** Mounted once in the app shell: asks older accounts without a birth date, once per visit. */
export function BirthDatePrompt({ username }: { username: string }) {
  const account = useAccount();
  const onboarded = (usePrefs() as Record<string, unknown>).onboarded === true;
  const [later, setLater] = useState(false);
  if (!prefsLoaded() || !onboarded || !account.needsBirthDate || later) return null;
  return <BirthDateDialog open username={username} onClose={() => setLater(true)} onAdult={async (d) => { await saveBirthDate(d); setLater(true); }} />;
}

/** On the profile, in place of posts, followers and groups, while we don't know the age. */
export function StudyOnlyCard({ username }: { username: string }) {
  const account = useAccount();
  const [asking, setAsking] = useState(false);
  if (account.social) return null;
  return (
    <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-4 text-left" data-testid="study-only">
      <BookOpen className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
      <div className="min-w-0 flex-1 space-y-2">
        <p className="text-sm font-medium">{tr('Tell us your date of birth')}</p>
        <p className="text-sm text-muted-foreground">{tr('Then we can show you the right features. Practice, notes and the AI tutor already work.')}</p>
        {account.needsBirthDate && <Button size="sm" onClick={() => setAsking(true)}>{tr('Add date of birth')}</Button>}
      </div>
      {asking && <BirthDateDialog open username={username} onClose={() => setAsking(false)} onAdult={async (d) => { await saveBirthDate(d); setAsking(false); }} />}
    </div>
  );
}
