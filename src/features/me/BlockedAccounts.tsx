import { useEffect, useState } from 'react';
import { Ban } from 'lucide-react';
import { toast } from 'sonner';
import { OutstagramAPI, type BlockedUser } from '../../services/api';
import { tr } from '../../lib/tr';

/** Profile -> "Blocked accounts" (GET /me/blocks, unblock = DELETE /users/{u}/block). Hidden while empty. */
export function BlockedAccounts() {
  const [users, setUsers] = useState<BlockedUser[] | null>(null);
  useEffect(() => { OutstagramAPI.myBlocks().then(setUsers).catch(() => setUsers([])); }, []);
  if (!users || users.length === 0) return null;
  const unblock = async (u: string) => {
    try {
      await OutstagramAPI.unblockUser(u);
      setUsers((xs) => (xs ?? []).filter((x) => x.username !== u));
      toast.success(tr('@{p0} is unblocked.', { p0: u }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr('Could not unblock'));
    }
  };
  return (
    <section className="space-y-2" data-testid="blocked-accounts">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-muted-foreground"><Ban className="w-4 h-4" />{tr('Blocked accounts')}</h2>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {users.map((u) => (
          <li key={u.username} className="flex items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium truncate">@{u.username}</p>
              {u.fullname && <p className="text-xs text-muted-foreground truncate">{u.fullname}</p>}
            </div>
            <button type="button" onClick={() => unblock(u.username)}
              className="rounded-full border border-border px-3 py-1 text-xs font-medium hover:border-primary">{tr('Unblock')}</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
