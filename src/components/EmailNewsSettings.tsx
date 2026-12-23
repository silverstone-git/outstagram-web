// Profile → "Email me news and offers" (GET/PUT /me/email-news). Account and security emails always go.
import { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { toast } from 'sonner';
import { API_BASE_URL, OutstagramAPI } from '../services/api';
import { fetchWithHandling, handleResponse } from '../services/handle-response';
import { useAccount } from '../lib/i18n';
import { tr } from '../lib/tr';

export function EmailNewsSettings() {
  const [on, setOn] = useState<boolean | null>(null);
  const minor = useAccount().reason === 'under_18';
  useEffect(() => {
    fetchWithHandling(`${API_BASE_URL}/me/email-news`, { headers: OutstagramAPI.getAuthHeaders() })
      .then((r) => handleResponse<{ subscribed: boolean }>(r)).then((d) => setOn(d?.subscribed ?? true)).catch(() => setOn(null));
  }, []);
  const save = async (v: boolean) => {
    const before = on; setOn(v);
    try {
      await handleResponse(await fetchWithHandling(`${API_BASE_URL}/me/email-news`, {
        method: 'PUT', headers: { ...OutstagramAPI.getAuthHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ subscribed: v }) }));
    } catch (e) { setOn(before); toast.error(e instanceof Error ? e.message : tr('Could not save')); }
  };
  if (on === null || minor) return null; // under-18s never get news and offers
  return (
    <section className="rounded-xl border border-border bg-card p-4" aria-label={tr('Email')}>
      <label className="flex items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="flex items-center gap-2 text-sm font-medium"><Mail className="w-4 h-4 text-primary" /> {tr('Email me news and offers')}</span>
          <span className="block text-xs text-muted-foreground">{tr("What's new on Outstagram and free trials, a few times a month at most. Account and security emails always reach you.")}</span>
        </span>
        <input type="checkbox" role="switch" data-testid="email-news-switch" className="h-5 w-5 accent-[var(--primary)]" checked={on} onChange={(e) => save(e.target.checked)} />
      </label>
    </section>
  );
}
