import { useCallback, useEffect, useState } from 'react';
import { Bell, Check, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { OutstagramAPI } from '../services/api';
import type { FollowRequest, GroupAppeal, GroupNudge } from '../services/api';
import { openProfile } from '../lib/nav';
import { groupHref } from '../features/public/routes';
import { tr } from '../lib/tr';

type Outcome = 'approved' | 'declined';

const timeAgo = (iso: string) => {
  const s = (Date.now() - new Date(iso.endsWith('Z') || iso.includes('+') ? iso : `${iso}Z`).getTime()) / 1000;
  if (s < 60) return tr('just now');
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
};

/** G4: one line for an appeal about me in the inbox. */
function appealLine(a: GroupAppeal): string {
  switch (a.status) {
    case 'asking': return tr('Your group asked what happened on {day}', { day: a.weekday });
    case 'open': return tr('Voting is open on your {day} explanation', { day: a.weekday });
    case 'reinstated': return tr('Your {day} was reinstated ❄️', { day: a.weekday });
    default: return tr('Your {day} was not reinstated this time', { day: a.weekday });
  }
}

/**
 * Bell with a count of pending follow requests; opens the inbox (approve / decline).
 * No push on the web: the count refreshes on mount and whenever the tab regains focus.
 */
export function RequestsButton() {
  const [requests, setRequests] = useState<FollowRequest[] | null>(null);
  const [nudges, setNudges] = useState<GroupNudge[]>([]);
  const [appeals, setAppeals] = useState<GroupAppeal[]>([]);
  const [done, setDone] = useState<Record<number, Outcome>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(() => {
    OutstagramAPI.getFollowRequests().then((r) => setRequests(r ?? [])).catch(() => setRequests((p) => p ?? []));
    OutstagramAPI.myNudges().then(setNudges).catch(() => { /* keep the earlier nudges */ });
    OutstagramAPI.myAppeals().then(setAppeals).catch(() => { /* keep the earlier appeals */ });
  }, []);

  useEffect(() => {
    load();
    const onFocus = () => { if (document.visibilityState === 'visible') load(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => { window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onFocus); };
  }, [load]);

  const pending = (requests ?? []).filter((r) => !done[r.request_id]).length;

  const act = async (r: FollowRequest, outcome: Outcome) => {
    setBusy(r.request_id);
    try {
      if (outcome === 'approved') await OutstagramAPI.approveFollowRequest(r.request_id);
      else await OutstagramAPI.rejectFollowRequest(r.request_id);
      setDone((d) => ({ ...d, [r.request_id]: outcome }));
    } catch (e) {
      toast.error((e as Error).message || tr('Something went wrong'));
    } finally {
      setBusy(null);
    }
  };

  const onOpenChange = (o: boolean) => {
    setOpen(o);
    if (o) load();
    else {
      // drop handled rows once the sheet closes
      setRequests((rs) => (rs ?? []).filter((r) => !done[r.request_id]));
      setDone({});
    }
  };

  return (
    <>
      <button type="button" onClick={() => onOpenChange(true)}
        aria-label={pending ? tr('Follow requests ({pending})', { pending }) : tr('Follow requests')}
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-primary">
        <Bell className="h-5 w-5" />
        {pending > 0 && (
          <span className="absolute right-1 top-1 min-w-[18px] rounded-full bg-accent px-1 text-center text-[11px] font-bold leading-[18px] text-accent-foreground tabular-nums">
            {pending > 99 ? '99+' : pending}
          </span>
        )}
      </button>

      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{tr('Follow requests')}</DialogTitle>
            <DialogDescription>{tr('People who asked to follow you, and nudges or appeals from your study groups.')}</DialogDescription>
          </DialogHeader>
          {(nudges.length > 0 || appeals.length > 0) && (
            <div>
              <p className="pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tr('From your study groups')}</p>
              <ul className="max-h-56 space-y-1 overflow-y-auto">
                {nudges.map((n) => (
                  <li key={`nudge-${n.id}`}>
                    <button type="button" className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-secondary/40"
                      onClick={() => { setOpen(false); window.location.assign(groupHref(n.group_slug)); }}>
                      <Avatar className="h-9 w-9 shrink-0">
                        <AvatarImage src={n.from.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${n.from.username}`} />
                        <AvatarFallback>{n.from.username.charAt(0).toUpperCase() || '?'}</AvatarFallback>
                      </Avatar>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{tr('{name} is waiting for you', { name: n.from.fullname || `@${n.from.username}` })}</span>
                        <span className="block truncate text-xs text-muted-foreground">{n.group_name} · {timeAgo(n.created_at)}</span>
                      </span>
                    </button>
                  </li>
                ))}
                {appeals.slice(0, 5).map((a) => (
                  <li key={`appeal-${a.id}`}>
                    <button type="button" className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-secondary/40"
                      onClick={() => { setOpen(false); window.location.assign(groupHref(a.group_slug)); }}>
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                        <Sparkles className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{appealLine(a)}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {a.group_name} · {timeAgo(a.decided_at || a.created_at)}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {requests === null ? (
            <div className="h-16 animate-pulse rounded-lg bg-secondary/40" />
          ) : requests.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">{tr('No requests right now.')}</p>
          ) : (
            <>
            {(nudges.length > 0 || appeals.length > 0) && (
              <p className="pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tr('Follow requests')}</p>
            )}
            <ul className="max-h-[60vh] space-y-1 overflow-y-auto">
              {requests.map((r) => {
                const outcome = done[r.request_id];
                return (
                  <li key={r.request_id} className="flex items-center gap-3 rounded-lg p-2">
                    <Avatar className="h-10 w-10 shrink-0">
                      <AvatarImage src={r.requester_avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${r.requester_username}`} />
                      <AvatarFallback>{r.requester_username.charAt(0).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <button type="button" className="min-w-0 flex-1 text-left"
                      onClick={() => { setOpen(false); openProfile(r.requester_username); }}>
                      <div className="truncate font-medium text-card-foreground hover:underline">@{r.requester_username}</div>
                      <div className="text-xs text-muted-foreground">{timeAgo(r.datetime_requested)}</div>
                    </button>
                    {outcome ? (
                      <span className={`shrink-0 text-sm ${outcome === 'approved' ? 'text-primary' : 'text-muted-foreground'}`}>
                        {outcome === 'approved' ? tr('Approved') : tr('Declined')}
                      </span>
                    ) : (
                      <div className="flex shrink-0 items-center gap-1">
                        <Button size="sm" disabled={busy === r.request_id} onClick={() => act(r, 'approved')}>
                          <Check className="mr-1 h-4 w-4" />{tr('Approve')}
                        </Button>
                        <Button size="icon" variant="ghost" aria-label={tr('Decline @{p0}', { p0: r.requester_username })}
                          disabled={busy === r.request_id} onClick={() => act(r, 'declined')}>
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
