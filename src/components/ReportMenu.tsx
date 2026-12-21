// "⋮" menu on posts, comments and profiles. Your own post: Delete. Someone else's post, comment or account:
// Report (POST /posts|comments|users/.../report -> the admin review queue) and Block @author
// (POST /users/{u}/block: you stop seeing each other; server outstagram #121).
import { useState } from 'react';
import { Ban, Flag, MoreVertical, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './ui/dropdown-menu';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { Textarea } from './ui/textarea';
import { OutstagramAPI, type ReportKind } from '../services/api';
import { tr } from '../lib/tr';

/** The server's REPORT_REASONS (src/repository/admin.py). */
const reasons = (): [string, string][] => [
  ['spam', tr('Spam')], ['scam', tr('Scam or fraud')], ['harassment', tr('Bullying or harassment')],
  ['hate', tr('Hate speech')], ['nudity', tr('Nudity')], ['sexual', tr('Sexual content')],
  ['violence', tr('Violence or threats')], ['self_harm', tr('Self-harm')], ['illegal', tr('Something illegal')],
  ['impersonation', tr('Pretending to be someone else')], ['personal_info', tr('Shares private information')],
  ['other', tr('Something else')],
];

interface Props {
  kind?: ReportKind;
  /** post id, comment id, or username for kind "user" */
  id: string;
  /** whose content it is: offers "Block @author" */
  author?: string | null;
  mine?: boolean;
  onDeleted?: () => void;
  onBlocked?: () => void;
  /** smaller trigger for comment rows */
  compact?: boolean;
  /** profile menu: the viewer already blocked this account -> Unblock */
  blocked?: boolean;
  onUnblocked?: () => void;
}

export function ReportMenu({ kind = 'post', id, author, mine = false, onDeleted, onBlocked, compact, blocked, onUnblocked }: Props) {
  const [open, setOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>, fail: string) => {
    setBusy(true);
    try { await fn(); } catch (e) { toast.error(e instanceof Error ? e.message : fail); } finally { setBusy(false); }
  };
  const send = () => run(async () => {
    await OutstagramAPI.report(kind, id, reason, note.trim() || undefined);
    toast.success(tr('Thanks for telling us. Our team will look at it.'));
    setOpen(false);
  }, tr('Could not send the report'));
  const remove = () => run(async () => {
    await OutstagramAPI.deletePost(id);
    toast.success(tr('Post deleted'));
    setConfirmDelete(false);
    onDeleted?.();
  }, tr('Could not delete the post'));
  const block = () => run(async () => {
    await OutstagramAPI.blockUser(author!);
    toast.success(tr('@{p0} is blocked.', { p0: author }));
    setConfirmBlock(false);
    onBlocked?.();
  }, tr('Could not block'));
  const unblock = () => run(async () => {
    await OutstagramAPI.unblockUser(author!);
    toast.success(tr('@{p0} is unblocked.', { p0: author }));
    onUnblocked?.();
  }, tr('Could not unblock'));
  const title = kind === 'comment' ? tr('Report this comment') : kind === 'user' ? tr('Report this account') : tr('Report this post');
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size={compact ? 'icon' : 'sm'} data-testid={`report-menu-${kind}`}
            className={compact ? 'h-8 w-8 shrink-0 text-muted-foreground' : 'text-muted-foreground'} aria-label={tr('More')}>
            <MoreVertical className={compact ? 'w-4 h-4' : 'w-5 h-5'} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {mine ? (
            kind === 'post' && (
              <DropdownMenuItem onSelect={() => setConfirmDelete(true)} className="text-destructive">
                <Trash2 className="w-4 h-4" /> {tr('Delete post')}
              </DropdownMenuItem>
            )
          ) : (
            <>
              <DropdownMenuItem onSelect={() => { setReason(''); setNote(''); setOpen(true); }} className="text-destructive">
                <Flag className="w-4 h-4" /> {tr('Report')}
              </DropdownMenuItem>
              {author && (blocked ? (
                <DropdownMenuItem onSelect={unblock}><Ban className="w-4 h-4" /> {tr('Unblock')}</DropdownMenuItem>
              ) : (
                <DropdownMenuItem onSelect={() => setConfirmBlock(true)} className="text-destructive">
                  <Ban className="w-4 h-4" /> {tr('Block @{p0}', { p0: author })}
                </DropdownMenuItem>
              ))}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={confirmDelete} onOpenChange={(o) => !busy && setConfirmDelete(o)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{tr('Delete this post?')}</DialogTitle>
            <DialogDescription>{tr('It\'s removed for everyone, with its comments, likes and photos. This can\'t be undone.')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDelete(false)} disabled={busy}>{tr('Cancel')}</Button>
            <Button variant="destructive" onClick={remove} disabled={busy}>{tr('Delete')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={confirmBlock} onOpenChange={(o) => !busy && setConfirmBlock(o)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{tr('Block @{p0}?', { p0: author })}</DialogTitle>
            <DialogDescription>{tr('You will not see each other\'s posts, comments or profiles, and any follow between you ends. They are not told.')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmBlock(false)} disabled={busy}>{tr('Cancel')}</Button>
            <Button variant="destructive" onClick={block} disabled={busy} data-testid="block-confirm">{tr('Block')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{tr('Why? The person is not told who reported them.')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1 max-h-[50vh] overflow-y-auto">
            {reasons().map(([k, label]) => (
              <button key={k} type="button" onClick={() => setReason(k)}
                className={`rounded-md border px-3 py-2 text-left text-sm ${reason === k ? 'border-primary text-primary font-medium' : 'border-border hover:bg-accent'}`}>
                {label}
              </button>
            ))}
          </div>
          {reason && <Textarea rows={3} placeholder={tr('Anything else we should know? (optional)')} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>{tr('Cancel')}</Button>
            <Button variant="destructive" onClick={send} disabled={!reason || busy}>{tr('Send report')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
