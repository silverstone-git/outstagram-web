import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { CodeError, OutstagramAPI } from '../services/api';
import type { User as ApiUser } from '../services/api';
import { tr } from '../lib/tr';
import { AskAge } from './BirthDate';

type Mode = 'code' | 'reset';

interface Props {
  mode: Mode;
  onDone: (user: ApiUser) => void;
  onCancel: () => void;
}

const inputCls = 'border-border bg-input-background text-foreground placeholder:text-muted-foreground';

/** Sign in with an emailed 6-digit code (a new address gets an account), or reset a forgotten password. */
export function EmailAuth({ mode, onDone, onCancel }: Props) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false); // new here on a device where we didn't ask the age: ask, then send a new code

  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    try { await f(); } catch (e) {
      if (e instanceof CodeError && e.code === 'age_needed') setAsk(true); else toast.error((e as Error).message);
    } finally { setBusy(false); }
  };

  const send = (e?: React.FormEvent) => {
    e?.preventDefault();
    run(async () => {
      if (mode === 'code') await OutstagramAPI.emailCodeStart(email);
      else await OutstagramAPI.forgotPassword(email);
      setSent(true);
      toast.success(mode === 'code' ? tr('Code sent. Check your inbox.') : tr('If that email has an account, a code is on its way.'));
    });
  };

  const finish = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const res = mode === 'code'
        ? await OutstagramAPI.emailCodeSignIn(email, code)
        : await OutstagramAPI.resetPassword(email, code, password);
      toast.success(mode === 'code' ? tr('Signed in!') : tr('Password changed. You are signed in.'));
      onDone(res.user);
    });
  };

  return (
    <div className="space-y-4 p-6">
      <div>
        <h2 className="text-lg font-semibold text-card-foreground">
          {mode === 'code' ? tr('Sign in with an email code') : tr('Reset your password')}
        </h2>
        <p className="text-sm text-muted-foreground">
          {sent
            ? tr('Enter the 6-digit code we sent to {email}.', { email })
            : mode === 'code'
              ? tr('No password needed. New here? The code creates your account.')
              : tr('We\'ll email you a code to set a new password.')}
        </p>
      </div>
      {!sent ? (
        <form onSubmit={send} className="space-y-3">
          <Label htmlFor="ea-email">{tr('Email')}</Label>
          <Input id="ea-email" type="email" required autoFocus value={email} placeholder={tr('you@example.com')}
            onChange={(e) => setEmail(e.target.value)} className={inputCls} />
          <Button type="submit" className="w-full" disabled={busy}>{busy ? tr('Sending…') : tr('Send code')}</Button>
        </form>
      ) : (
        <form onSubmit={finish} className="space-y-3">
          <Label htmlFor="ea-code">{tr('Code')}</Label>
          <Input id="ea-code" inputMode="numeric" autoComplete="one-time-code" required autoFocus maxLength={10}
            value={code} placeholder="123456" onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            className={`${inputCls} text-center text-2xl tracking-[0.5em]`} />
          {mode === 'reset' && (
            <>
              <Label htmlFor="ea-pw">{tr('New password')}</Label>
              <Input id="ea-pw" type="password" required minLength={8} autoComplete="new-password" value={password}
                placeholder={tr('At least 8 characters')} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
            </>
          )}
          <Button type="submit" className="w-full" disabled={busy || code.length < 6}>
            {busy ? 'Checking…' : mode === 'code' ? tr('Sign in') : tr('Set new password')}
          </Button>
          <div className="flex justify-between text-sm">
            <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => { setSent(false); setCode(''); }}>
              {tr('Wrong email?')}
            </button>
            <button type="button" className="text-primary disabled:opacity-50" disabled={busy} onClick={() => send()}>
              {tr('Resend code')}
            </button>
          </div>
        </form>
      )}
      <button type="button" onClick={onCancel} className="text-sm text-muted-foreground hover:text-foreground">
        {tr('← Back to password sign-in')}
      </button>
      {ask && <AskAge onClose={() => setAsk(false)} then={() => { setAsk(false); setCode(''); send(); }} />}
    </div>
  );
}
