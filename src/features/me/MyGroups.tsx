import { useEffect, useState } from 'react';
import { ChevronRight, Loader2, Lock, Plus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { OutstagramAPI, type GroupSummary } from '../../services/api';
import { groupHref } from '../public/routes';
import { usePrefs } from '../../lib/i18n';
import { tr } from '../../lib/tr';

/** "My groups" on the profile (app: outstagram_mobile lib/features/groups): the study groups you are in
 *  (GET /groups/mine), each opening its group page, plus starting a new one (POST /groups). */
export function MyGroups() {
  const [groups, setGroups] = useState<GroupSummary[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPrivate, setPrivate] = useState(false);
  const [saving, setSaving] = useState(false);
  const track = usePrefs().exam_track || null;

  useEffect(() => { OutstagramAPI.myGroups().then(setGroups).catch(() => setGroups([])); }, []);

  const create = async () => {
    const n = name.trim();
    if (n.length < 2) { toast.error(tr('Give the group a name (2-60 characters)')); return; }
    setSaving(true);
    try {
      const g = await OutstagramAPI.createGroup({ name: n, description: description.trim(), visibility: isPrivate ? 'private' : 'public', track });
      window.location.assign(groupHref(g.slug));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr('Could not create the group'));
      setSaving(false);
    }
  };

  return (
    <section className="space-y-2" data-testid="my-groups">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-muted-foreground"><Users className="w-4 h-4" />{tr('My groups')}</h2>
        {!creating && (
          <button type="button" onClick={() => setCreating(true)} data-testid="group-new"
            className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs font-medium hover:border-primary">
            <Plus className="w-3.5 h-3.5" />{tr('New group')}
          </button>
        )}
      </div>

      {creating && (
        <div className="rounded-xl border border-primary bg-card p-3 space-y-2">
          <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={tr('Group name')}
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          <textarea value={description} maxLength={300} rows={2} onChange={(e) => setDescription(e.target.value)} placeholder={tr('What is it for? (optional)')}
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm resize-none" />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={isPrivate} onChange={(e) => setPrivate(e.target.checked)} />
            {tr('Private: people join with your invite code')}
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreating(false)} className="rounded-lg px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground">{tr('Cancel')}</button>
            <button type="button" onClick={create} disabled={saving}
              className="rounded-lg bg-primary text-primary-foreground px-3 py-1.5 text-sm font-semibold disabled:opacity-60 inline-flex items-center gap-1">
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}{tr('Create group')}
            </button>
          </div>
        </div>
      )}

      {groups === null ? <div className="h-14 rounded-xl bg-card animate-pulse" />
        : groups.length === 0 ? (
          <p className="text-sm text-muted-foreground">{tr('You are not in any study group yet. Start one, or join from a friend\'s invite link.')}</p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {groups.map((g) => (
              <li key={g.slug}>
                <a href={groupHref(g.slug)} className="flex items-center gap-3 p-3 hover:bg-secondary/40">
                  <span className="w-9 h-9 shrink-0 rounded-full bg-primary/10 text-primary flex items-center justify-center font-semibold">{g.name.charAt(0).toUpperCase()}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate flex items-center gap-1">{g.name}{g.visibility === 'private' && <Lock className="w-3 h-3 text-muted-foreground" />}</p>
                    <p className="text-xs text-muted-foreground">
                      {tr('{p0}/{p1} members', { p0: g.member_count, p1: g.max_members })}
                      {g.role === 'owner' ? ` · ${tr('Owner')}` : g.role === 'admin' ? ` · ${tr('Admin')}` : ''}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" />
                </a>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}
