// Translations (languages plan: outstagram_mobile/docs/i18n.md). Jobs are queued from pariksha's Translate button
// or by publishing a paper / approving forge questions; nothing is translated until an admin starts the job here
// (user decision 2026-12-01). The side-by-side editor stays in pariksha (Translations tab).
import { useEffect, useState } from 'react';
import { Loader2, Play, RefreshCw, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { call } from './api';

type Job = {
  id: string; langs: string[]; status: string; model?: string; error?: string | null; created_by?: string;
  created_at: string; started_at?: string | null; finished_at?: string | null;
  scope: { ids?: string[]; papers?: string[]; exams?: string[]; topics?: number[]; groups?: number[]; verified_only?: boolean; redo?: boolean; entities?: string[] };
  progress: Record<string, { total: number; done: number; flagged: number }>;
  usage: { calls?: number; prompt_tokens?: number; completion_tokens?: number };
};
type Coverage = Record<string, { name: string; entities: Record<string, { items: number; complete: number; flagged: number; bad: number }> }>;
type Item = { entity: string; id: string; lang: string; status: string; issues?: string[] | null; reports: number };

const ACTIVE = new Set(['pending', 'queued', 'running']);
const ENTITY: Record<string, string> = { question: 'Bank', pyq_question: 'Past papers' };
const when = (iso?: string | null) => (iso ? new Date(/Z|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z').toLocaleString() : '');

function scopeText(j: Job) {
  const s = j.scope || {};
  return [s.ids?.length && `${s.ids.length} questions`, s.papers?.length && `papers ${s.papers.join(', ')}`,
    s.exams?.length && `${s.exams.length} exams`, s.topics?.length && `${s.topics.length} topics`,
    s.groups?.length && `${s.groups.length} groups`, s.verified_only && 'verified only', s.redo && 'redo']
    .filter(Boolean).join(' · ') || 'everything missing';
}

export function TranslationsTab({ version }: { version: number }) {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [cov, setCov] = useState<Coverage | null>(null);
  const [items, setItems] = useState<Item[] | null>(null);
  const [busy, setBusy] = useState('');
  const [tick, setTick] = useState(0);
  const reload = () => setTick((t) => t + 1);

  useEffect(() => {
    let live = true;
    call<Job[]>('/api/translate/jobs').then((j) => live && setJobs(j)).catch((e) => toast.error(String(e.message || e)));
    return () => { live = false; };
  }, [version, tick]);
  useEffect(() => {
    let live = true;
    setCov(null);
    call<Coverage>('/api/translate/coverage').then((c) => live && setCov(c)).catch(() => live && setCov({}));
    call<Item[]>('/api/translate/items?status=flagged&limit=100').then((x) => live && setItems(x)).catch(() => live && setItems([]));
    return () => { live = false; };
  }, [version]);
  const running = jobs?.some((j) => j.status === 'queued' || j.status === 'running');
  useEffect(() => {
    if (!running) return;
    const t = setInterval(reload, 5000);
    return () => clearInterval(t);
  }, [running]);

  const act = async (key: string, path: string, ok: (r: { started?: number; dispatched?: boolean }) => string) => {
    setBusy(key);
    try { toast.success(ok(await call(path, { method: 'POST' }))); } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    setBusy(''); reload();
  };
  const started = (r: { started?: number; dispatched?: boolean }) =>
    r.dispatched ? `Started ${r.started ?? 0} job(s); the translation worker is running.` : 'Queued, but the worker did not start (TRANSLATE_JOB not set?).';
  const pending = jobs?.filter((j) => j.status === 'pending').length ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground flex-1 min-w-60">
          Translation jobs wait here until you start them. Queue them with Translate in the pariksha admin, or by publishing a past paper / approving forge questions.
        </p>
        <Button size="sm" disabled={!pending || !!busy} onClick={() => act('all', '/api/translate/jobs/start', started)}>
          {busy === 'all' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Start all pending ({pending})
        </Button>
        <Button size="sm" variant="ghost" onClick={reload}><RefreshCw className="h-4 w-4" /></Button>
      </div>

      <section className="space-y-2">
        <h3 className="font-semibold">Jobs</h3>
        {!jobs ? <Loader2 className="h-5 w-5 animate-spin" /> : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm" data-testid="translation-jobs">
              <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
                <tr><th className="p-2">Status</th><th className="p-2">Languages</th><th className="p-2">What</th><th className="p-2">Progress</th><th className="p-2">Tokens</th><th className="p-2">Queued by</th><th className="p-2" /></tr>
              </thead>
              <tbody>
                {jobs.map((j) => {
                  const p = Object.values(j.progress || {});
                  const total = p.reduce((a, x) => a + (x.total || 0), 0), done = p.reduce((a, x) => a + (x.done || 0), 0);
                  const flagged = p.reduce((a, x) => a + (x.flagged || 0), 0);
                  return (
                    <tr key={j.id} className="border-t align-top">
                      <td className="p-2"><Badge variant={j.status === 'failed' ? 'destructive' : j.status === 'pending' ? 'secondary' : 'outline'}>{j.status}</Badge></td>
                      <td className="p-2 max-w-56">{j.langs.join(', ')}</td>
                      <td className="p-2 text-muted-foreground">{scopeText(j)}</td>
                      <td className="p-2 whitespace-nowrap">
                        {total ? <>{done}/{total}{flagged ? <span className="text-amber-600"> · {flagged} flagged</span> : null}
                          {ACTIVE.has(j.status) && <div className="mt-1 h-1.5 w-28 rounded bg-muted"><div className="h-1.5 rounded bg-primary" style={{ width: `${(100 * done) / total}%` }} /></div>}</>
                          : <span className="text-muted-foreground">{j.status === 'pending' ? 'not started' : j.status === 'done' ? 'nothing was missing' : '…'}</span>}
                        {j.error && <div className="text-xs text-destructive max-w-80 whitespace-normal">{j.error}</div>}
                      </td>
                      <td className="p-2 text-xs text-muted-foreground whitespace-nowrap">{j.usage?.prompt_tokens ? `${j.usage.prompt_tokens.toLocaleString()} in / ${(j.usage.completion_tokens || 0).toLocaleString()} out` : ''}</td>
                      <td className="p-2 text-xs text-muted-foreground">{j.created_by}<br />{when(j.created_at)}</td>
                      <td className="p-2 whitespace-nowrap text-right">
                        {j.status === 'pending' && (
                          <Button size="sm" disabled={!!busy} onClick={() => act(j.id, `/api/translate/jobs/${j.id}/start`, started)}>
                            {busy === j.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Start
                          </Button>
                        )}
                        {ACTIVE.has(j.status) && (
                          <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => act(`x${j.id}`, `/api/translate/jobs/${j.id}/cancel`, () => 'Cancelled.')}>
                            <X className="h-4 w-4" /> Cancel
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {jobs.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">No translation jobs yet.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="font-semibold">Coverage</h3>
        {!cov ? <Loader2 className="h-5 w-5 animate-spin" /> : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
                <tr><th className="p-2">Language</th>{Object.values(ENTITY).map((e) => <th key={e} className="p-2">{e}</th>)}</tr>
              </thead>
              <tbody>
                {Object.entries(cov).map(([code, c]) => (
                  <tr key={code} className="border-t">
                    <td className="p-2">{c.name} <span className="text-xs text-muted-foreground">{code}</span></td>
                    {Object.keys(ENTITY).map((e) => {
                      const s = c.entities[e];
                      return <td key={e} className="p-2">{s ? <>{s.complete}/{s.items}{s.flagged + s.bad ? <span className="text-xs text-amber-600"> · {s.flagged} flagged{s.bad ? `, ${s.bad} hidden` : ''}</span> : null}</> : '—'}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="font-semibold">Flagged by the checks <span className="text-xs font-normal text-muted-foreground">(English is shown; fix them in pariksha → Translations)</span></h3>
        {!items ? <Loader2 className="h-5 w-5 animate-spin" /> : items.length === 0 ? <p className="text-sm text-muted-foreground">Nothing flagged.</p> : (
          <ul className="divide-y rounded-lg border text-sm">
            {items.slice(0, 50).map((it) => (
              <li key={`${it.entity}/${it.id}/${it.lang}`} className="p-2">
                <span className="font-mono text-xs">{it.id}</span> <span className="text-muted-foreground">· {ENTITY[it.entity] || it.entity} · {it.lang}</span>
                {it.issues?.length ? <div className="text-xs text-amber-600 truncate">{it.issues.join('; ')}</div> : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
