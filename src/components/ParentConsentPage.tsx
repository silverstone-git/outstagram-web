// <base>/parent/#<token>: the page behind the link we mail to a parent of an under-18 account (outstagram-server
// src/repository/parent_consent.py). Signed out; the token after # is the only key, so it isn't put in any URL we send.
import { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, MailX, ShieldCheck } from 'lucide-react';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Checkbox } from './ui/checkbox';
import { Label } from './ui/label';
import { BrandMark } from './Brand';
import { OutstagramAPI, type ParentConsentView } from '../services/api';
import { CONTACT, pageHref } from '../features/public/routes';
import { tr } from '../lib/tr';

type Action = 'approve' | 'decline' | 'withdraw' | 'not_parent';

const List = ({ title, items }: { title: string; items: string[] }) => (
  <section className="space-y-1">
    <h2 className="text-sm font-semibold">{title}</h2>
    <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">{items.map((x) => <li key={x}>{tr(x)}</li>)}</ul>
  </section>
);

export function ParentConsentPage({ token }: { token: string }) {
  const [view, setView] = useState<ParentConsentView | null>(null);
  const [error, setError] = useState('');
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState<Action | null>(null);

  useEffect(() => {
    OutstagramAPI.parentConsent(token).then(setView).catch((e: Error) => setError(e.message));
  }, [token]);

  const send = async (action: Action) => {
    setBusy(true);
    setError('');
    try {
      const r = await OutstagramAPI.parentConsent(token, action, adult);
      setView((v) => (v ? { ...v, status: r.status, verified: r.verified } : v));
      setSure(null);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  const name = view ? `@${view.username}` : '';
  const said: Record<string, string> = {
    approved: tr('You said yes. {name} can keep studying.', { name }),
    declined: tr('You said no. We have stopped {name}\'s account.', { name }),
    withdrawn: tr('You withdrew your permission. We have stopped {name}\'s account.', { name }),
    not_parent: tr('Thank you for telling us. We won\'t treat you as this person\'s parent.'),
  };
  const stopped = view?.status === 'declined' || view?.status === 'withdrawn';

  return (
    <div className="flex min-h-screen items-start justify-center bg-background p-4 sm:items-center">
      <div className="w-full max-w-lg space-y-5 py-4">
        <div className="flex justify-center"><BrandMark className="h-12 w-12" /></div>
        <Card className="gap-5 border-border bg-card p-6 text-card-foreground" data-testid="parent-consent">
          {!view && !error && <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" aria-label={tr('Loading')} />}
          {!view && error && (
            <div className="space-y-3 text-center">
              <MailX className="mx-auto h-10 w-10 text-destructive" aria-hidden />
              <h1 className="text-lg font-semibold">{tr('This link didn\'t work')}</h1>
              <p className="text-sm text-muted-foreground">{error}</p>
            </div>
          )}
          {view && (
            <>
              <div className="space-y-2">
                <ShieldCheck className="h-8 w-8 text-primary" aria-hidden />
                <h1 className="text-xl font-semibold">{tr('Is it all right for {name} to study here?', { name })}</h1>
                <p className="text-sm text-muted-foreground">
                  {tr('Outstagram is an app for exam practice. The person using this account is under 18 and told us you are their parent or guardian.')}
                </p>
              </div>

              {view.status !== 'pending' && (
                <div className="flex items-start gap-2 rounded-lg border border-border bg-secondary/40 p-3 text-sm" role="status" data-testid="parent-answer">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden /> {said[view.status]}
                </div>
              )}

              {view.status !== 'not_parent' && (
                <>
                  <List title={tr('What we store')} items={view.notice.keep} />
                  <List title={tr('Why')} items={view.notice.why} />
                  <List title={tr('What we don\'t do')} items={view.notice.never} />
                  <p className="text-sm text-muted-foreground">
                    {tr('To see, correct or delete this data, write to')}{' '}
                    <a className="underline" href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>.{' '}
                    <a className="underline" href={pageHref('privacy')} target="_blank" rel="noreferrer">{tr('Privacy policy')}</a>
                  </p>
                </>
              )}

              {(view.status === 'pending' || stopped) && (
                <div className="space-y-3 border-t border-border pt-4">
                  <Label htmlFor="pc-adult" className="flex items-start gap-2 text-sm font-normal leading-5">
                    <Checkbox id="pc-adult" className="mt-0.5" checked={adult} onCheckedChange={(v) => setAdult(v === true)} />
                    {tr('I am 18 or older, and I am the parent or legal guardian of this person.')}
                  </Label>
                  <Button className="w-full" disabled={!adult || busy} onClick={() => send('approve')} data-testid="parent-yes">
                    {stopped ? tr('Yes, I changed my mind') : tr('Yes, they can study here')}
                  </Button>
                </div>
              )}

              {(view.status === 'pending' || view.status === 'approved') && (sure ? (
                <div className="space-y-3 rounded-lg border border-border p-3">
                  <p className="text-sm">{tr('This stops the account now, and they can\'t sign in any more. You can undo it later with the same link.')}</p>
                  <div className="flex gap-2">
                    <Button variant="outline" className="flex-1" disabled={busy} onClick={() => setSure(null)}>{tr('Go back')}</Button>
                    <Button variant="destructive" className="flex-1" disabled={busy} onClick={() => send(sure)} data-testid="parent-stop">{tr('Stop the account')}</Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button variant="outline" className="flex-1 border border-border" disabled={busy}
                    onClick={() => setSure(view.status === 'approved' ? 'withdraw' : 'decline')} data-testid="parent-no">
                    {view.status === 'approved' ? tr('Withdraw my permission') : tr('No, stop this account')}
                  </Button>
                  {view.status === 'pending' && (
                    <Button variant="ghost" className="flex-1 border border-border" disabled={busy} onClick={() => send('not_parent')}>{tr('I\'m not their parent')}</Button>
                  )}
                </div>
              ))}
              {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
