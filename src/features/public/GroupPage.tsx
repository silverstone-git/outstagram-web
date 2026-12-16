import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, BellRing, CalendarOff, CheckCircle2, Clock, Download, Globe2, HelpCircle, Loader2, Lock, MessageSquarePlus, Moon, Share2, Smartphone, Sparkles, UserPlus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Avatar, AvatarFallback, AvatarImage } from '../../components/ui/avatar';
import { Button } from '../../components/ui/button';
import { PostCard } from '../../components/Feed';
import { API_BASE_URL, OutstagramAPI, type GroupAppeal, type GroupBoard, type GroupBoardMember, type GroupDetail, type GroupGrowth, type GroupMember, type GroupPurple, type Post, type PublicGroup } from '../../services/api';
import { composeToGroup } from '../../lib/nav';
import { APPS, groupHref, type GroupLink } from './routes';
import { shareLink } from '../../lib/share';
import { tr } from '../../lib/tr';

type Props = {
  link: GroupLink;
  isAuthenticated: boolean;
  username: string | null;
  /** Signed-out "Log in to join": goes to the login form and comes back here. */
  onLoginToJoin: () => void;
  /** "Open Outstagram on the website" / the header button. */
  onOpenApp: () => void;
};

const face = (name: string, url?: string | null) => url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${name}`;

const TRACK_NAMES: Record<string, string> = {
  neet_ug: 'NEET UG',
  jee_main: 'JEE Main',
  cuet_ug: 'CUET UG',
  cbse_board_exam_12: 'CBSE Class 12',
  cbse_board_exam_10: 'CBSE Class 10',
  pg_physics: 'PG Physics',
};
const trackLabel = (id: string) => TRACK_NAMES[id] ?? id.replace(/_/g, ' ');

function todayLabel(p: GroupPurple): string {
  if (!p.has_schedules) return tr('No exams scheduled yet');
  if (p.today_status === 'rest') return tr('Rest day');
  if (p.today_status === 'done') return tr('Purple day done');
  return tr('{n}/{m} questions today', { n: p.today_questions, m: p.min_questions ?? 20 });
}

/** The public page for a study group (/g/<slug>?ref=<username>[&code=<invite code>]). Works signed in or out:
 *  visitors see the roster and purple streaks, members (or anyone for a public group) can join, and everyone
 *  can share the invite link or download the 1080×1920 group card for stories. */
export function GroupPage({ link, isAuthenticated, username, onLoginToJoin, onOpenApp }: Props) {
  const { slug, code } = link;
  const [group, setGroup] = useState<PublicGroup | null>(null);
  const [detail, setDetail] = useState<GroupDetail | null>(null); // set when the visitor is a member
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  // G2: the group feed (members only) — both group-only and public posts written in this group.
  const [posts, setPosts] = useState<Post[] | null>(null);
  // G3: the accountability board (members only) — today's status per member, and who can be nudged.
  const [board, setBoard] = useState<GroupBoard | null>(null);
  const [nudging, setNudging] = useState<string | null>(null);
  // G4: "Ask why" appeals — a missed purple day, the member's explanation, the group's vote.
  const [appeals, setAppeals] = useState<GroupAppeal[] | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  // G5: invite-link growth (owner/admins only) — brought counts and link-open conversion per member.
  const [growth, setGrowth] = useState<GroupGrowth | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    setJoinError(null);
    (async () => {
      try {
        const [pub, mine] = await Promise.all([
          OutstagramAPI.getPublicGroup(slug, code, link.ref),
          isAuthenticated ? OutstagramAPI.getMyGroup(slug).catch(() => null) : Promise.resolve(null),
        ]);
        if (!alive) return;
        setGroup(pub);
        setDetail(mine);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : tr('Group not found'));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [slug, code, isAuthenticated, link.ref]);

  const groupName = group?.name;
  useEffect(() => {
    if (groupName) document.title = `${groupName} · ${tr('Study group on Outstagram')}`;
  }, [groupName]);

  // G2: members see the group's posts. A member who just joined gets them from the effect (detail changed).
  useEffect(() => {
    if (!detail) { setPosts(null); return; }
    let alive = true;
    OutstagramAPI.groupPosts(slug)
      .then((p) => { if (alive) setPosts(p); })
      .catch(() => { if (alive) setPosts([]); });
    return () => { alive = false; };
  }, [detail, slug]);

  // G3: the board for members (a fresh join or a reload of the detail refetches it).
  useEffect(() => {
    if (!detail) { setBoard(null); return; }
    let alive = true;
    OutstagramAPI.groupBoard(slug)
      .then((b) => { if (alive) setBoard(b); })
      .catch(() => { if (alive) setBoard(null); });
    return () => { alive = false; };
  }, [detail, slug]);

  // G4: the group's appeals + refresh helpers shared by the Ask why button and the appeal cards.
  const reloadAppeals = useCallback(() => {
    if (!detail) { setAppeals(null); return; }
    OutstagramAPI.groupAppeals(slug).then(setAppeals).catch(() => setAppeals((p) => p ?? []));
  }, [detail, slug]);

  const refreshBoard = useCallback(() => {
    if (!detail) return;
    OutstagramAPI.groupBoard(slug).then(setBoard).catch(() => { /* keep the board we have */ });
  }, [detail, slug]);

  useEffect(() => { reloadAppeals(); }, [reloadAppeals]);

  // G5: invite stats are only for the group's owner/admins.
  const isAdmin = !!detail && (detail.me.role === 'owner' || detail.me.role === 'admin');
  useEffect(() => {
    if (!isAdmin) { setGrowth(null); return; }
    let alive = true;
    OutstagramAPI.groupGrowth(slug)
      .then((g) => { if (alive) setGrowth(g); })
      .catch(() => { /* keep the earlier stats */ });
    return () => { alive = false; };
  }, [isAdmin, slug]);

  const askWhy = useCallback(async (m: GroupBoardMember) => {
    const day = m.appealable_days?.[0];
    if (!day || asking) return;
    setAsking(m.username);
    try {
      await OutstagramAPI.askAppeal(slug, m.username, day);
      const first = (m.fullname || m.username).split(' ')[0];
      toast.success(tr('Asked {name} what happened', { name: first }));
      refreshBoard();
      reloadAppeals();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr('Could not ask why'));
    } finally {
      setAsking(null);
    }
  }, [asking, slug, refreshBoard, reloadAppeals]);

  const nudge = useCallback(async (m: GroupBoardMember) => {
    if (nudging) return;
    setNudging(m.username);
    try {
      const duplicate = await OutstagramAPI.nudgeMember(slug, m.username);
      setBoard((b) => (b ? { ...b, members: b.members.map((x) => (x.username === m.username ? { ...x, nudged_today: true } : x)) } : b));
      if (duplicate) toast.info(tr('You already nudged {name} today', { name: m.fullname }));
      else toast.success(tr('Nudge sent to {name}', { name: m.fullname }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr('Could not send the nudge'));
    } finally {
      setNudging(null);
    }
  }, [nudging, slug]);

  useEffect(() => {
    const gone = (e: Event) => setPosts((ps) => (ps ?? []).filter((p) => p.post_id !== (e as CustomEvent<string>).detail));
    window.addEventListener('postdeleted', gone);
    return () => window.removeEventListener('postdeleted', gone);
  }, []);

  const likeGroupPost = useCallback(async (postId: string) => {
    const wasLiked = !!posts?.find((p) => p.post_id === postId)?.is_liked;
    setPosts((ps) => (ps ?? []).map((p) => (p.post_id === postId ? { ...p, is_liked: !p.is_liked } : p)));
    try {
      if (wasLiked) await OutstagramAPI.unlikePost(postId);
      else await OutstagramAPI.likePost(postId);
    } catch {
      setPosts((ps) => (ps ?? []).map((p) => (p.post_id === postId ? { ...p, is_liked: !p.is_liked } : p)));
      toast.error(tr('Could not update the like'));
    }
  }, [posts]);

  const join = useCallback(async () => {
    if (!group) return;
    setJoining(true);
    setJoinError(null);
    try {
      const d = await OutstagramAPI.joinGroup(slug, { code: link.code, ref: link.ref });
      setDetail(d);
      toast.success(tr('You joined {name}!', { name: d.name }));
      if (d.visibility === 'public') {
        try { setGroup(await OutstagramAPI.getPublicGroup(slug, null)); } catch { /* keep the earlier view */ }
      } else {
        setGroup((g) => (g ? { ...g, member_count: d.member_count, description: d.description, invite_valid: true } : g));
      }
    } catch (e) {
      setJoinError(e instanceof Error ? e.message : tr('Could not join the group'));
    } finally {
      setJoining(false);
    }
  }, [group, slug, link.code, link.ref]);

  if (loading) {
    return (
      <div className="mx-auto max-w-xl px-4 py-24 text-center text-muted-foreground">
        <Loader2 className="mx-auto mb-3 h-6 w-6 animate-spin" />
        {tr('Loading group…')}
      </div>
    );
  }

  if (error || !group) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <Users className="mx-auto mb-4 h-10 w-10 text-muted-foreground" />
        <h1 className="text-2xl font-bold">{tr('Group not found')}</h1>
        <p className="mt-2 text-muted-foreground">{tr('This study group does not exist or was deleted. Ask your friend for a fresh invite link.')}</p>
        <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button onClick={onOpenApp}><Globe2 className="h-4 w-4" />{tr('Open Outstagram on the website')}</Button>
          <Button variant="outline" asChild>
            <a href={APPS.androidApk} target="_blank" rel="noopener noreferrer"><Download className="h-4 w-4" />{tr('Get the Android app')}</a>
          </Button>
        </div>
      </div>
    );
  }

  const isPrivate = group.private || group.visibility === 'private';
  const joined = detail !== null;
  const canJoin = !isPrivate || group.invite_valid || joined;
  const members: GroupMember[] = detail ? detail.members : group.members;
  const description = group.description || detail?.description || '';
  const combined = group.combined_purple_days;
  const shareCode = isPrivate ? link.code || detail?.invite_code || null : null;
  const shareUrl = groupHref(group.slug, { ref: username ?? link.ref, code: shareCode });
  const cardUrl = `${API_BASE_URL}${group.card_url}${shareCode ? `?code=${encodeURIComponent(shareCode)}` : ''}`;
  const full = group.member_count >= group.max_members;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <section className="rounded-3xl border border-border bg-card/70 p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 font-medium text-primary">
            <Users className="h-3.5 w-3.5" />{tr('Study group')}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-muted-foreground">
            {isPrivate ? <Lock className="h-3.5 w-3.5" /> : <Globe2 className="h-3.5 w-3.5" />}
            {isPrivate ? tr('Private') : tr('Public')}
          </span>
          {group.track && <span className="rounded-full border border-border px-2.5 py-1 text-muted-foreground">{trackLabel(group.track)}</span>}
        </div>

        <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl">{group.name}</h1>
        <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <Avatar className="h-7 w-7">
            <AvatarImage src={face(group.creator.username, group.creator.avatar_url)} />
            <AvatarFallback>{group.creator.username.charAt(0).toUpperCase()}</AvatarFallback>
          </Avatar>
          <span>
            {tr('Created by')} <span className="font-medium text-foreground">{group.creator.fullname}</span> <span>@{group.creator.username}</span>
          </span>
        </p>

        {description && <p className="mt-5 whitespace-pre-line text-[15px] leading-7">{description}</p>}
        {isPrivate && !joined && <p className="mt-4 text-sm text-muted-foreground">{tr('Members of a private group are only visible to the group.')}</p>}

        <div className="mt-6 grid grid-cols-2 gap-3 sm:max-w-md">
          <div className="rounded-2xl border border-border bg-background/50 p-4">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground"><Users className="h-3.5 w-3.5" />{tr('Members')}</div>
            <div className="mt-1 text-2xl font-bold tabular-nums">
              {group.member_count}<span className="text-base font-normal text-muted-foreground"> / {group.max_members}</span>
            </div>
          </div>
          {!isPrivate && combined !== undefined && (
            <div className="rounded-2xl border border-border bg-background/50 p-4">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground"><Sparkles className="h-3.5 w-3.5" />{tr('Purple days together')}</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-primary">{combined}</div>
            </div>
          )}
        </div>

        <div className="mt-7 flex flex-col gap-3">
          {joined ? (
            <div className="rounded-2xl border border-primary/30 bg-primary/10 p-4">
              <div className="flex items-center gap-2 font-semibold text-primary"><CheckCircle2 className="h-5 w-5" />{tr("You're in!")}</div>
              <p className="mt-1 text-sm text-muted-foreground">
                {tr('Open the app to see the group, invite friends and keep your purple streak going together.')}
              </p>
              {(detail?.me.brought ?? 0) > 0 && (
                <p className="mt-2 text-sm font-semibold text-primary">
                  {(detail?.me.brought ?? 0) === 1 ? tr('You brought 1 friend') : tr('You brought {n} friends', { n: detail?.me.brought ?? 0 })}
                </p>
              )}
            </div>
          ) : isPrivate && !group.invite_valid ? (
            <div className="rounded-2xl border border-border bg-background/50 p-4">
              <div className="flex items-center gap-2 font-medium"><Lock className="h-4 w-4" />{tr('This group is private')}</div>
              <p className="mt-1 text-sm text-muted-foreground">{tr('Ask a member for an invite link to see the group and join.')}</p>
            </div>
          ) : !isAuthenticated ? (
            <Button size="lg" className="h-12 text-base" onClick={onLoginToJoin}>
              {tr('Log in to join this group')} <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button size="lg" className="h-12 text-base" disabled={joining || full} onClick={join}>
              {joining ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
              {full ? tr('This group is full') : tr('Join group')}
            </Button>
          )}
          {joinError && <p role="alert" className="text-sm text-destructive">{joinError}</p>}

          {canJoin && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => void shareLink(shareUrl, `${group.name} · ${tr('Study group on Outstagram')}`)}>
                <Share2 className="h-4 w-4" />{tr('Share this group')}
              </Button>
              <Button variant="outline" asChild>
                <a href={cardUrl} target="_blank" rel="noopener noreferrer"><Download className="h-4 w-4" />{tr('Group card for stories')}</a>
              </Button>
            </div>
          )}
        </div>

        <div className="mt-6 border-t border-border pt-5">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{tr('Get Outstagram')}</p>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <Button variant="outline" className="h-11" onClick={onOpenApp}>
              <Globe2 className="h-4 w-4" />{tr('Open Outstagram on the website')}
            </Button>
            <Button variant="outline" className="h-11" asChild>
              <a href={APPS.androidApk} target="_blank" rel="noopener noreferrer"><Smartphone className="h-4 w-4" />{tr('Get the Android app')}</a>
            </Button>
          </div>
        </div>
      </section>

      {/* G2: the group's posts, visible to members only (the server answers 403 to everyone else) */}
      {joined && (
        <section className="mt-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold">{tr('Group posts')}</h2>
            <Button size="sm" onClick={() => composeToGroup(group.slug)}>
              <MessageSquarePlus className="h-4 w-4" />{tr('Post to this group')}
            </Button>
          </div>
          {posts === null ? (
            <div className="mt-3 text-sm text-muted-foreground">
              <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />{tr('Loading posts…')}
            </div>
          ) : posts.length === 0 ? (
            <div className="mt-3 rounded-2xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">
              {tr('No posts yet. Be the first: share today’s plan, a doubt or a win.')}
            </div>
          ) : (
            <div className="mt-3 space-y-4">
              {posts.map((p) => <PostCard key={p.post_id} post={p} onLike={likeGroupPost} />)}
            </div>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            {tr('“Group only” posts never leave this page; public ones also reach followers’ feeds with the group tag.')}
          </p>
        </section>
      )}

      {/* G4: "Ask why" appeals — the appellant explains, counted others vote, enough yes -> streak freeze */}
      {joined && appeals && appeals.length > 0 && (
        <section className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold">{tr('Appeals')}</h2>
            <span className="text-sm text-muted-foreground">
              {tr('A missed purple day: the member explains, the group votes. At most 3 reinstated days a week.')}
            </span>
          </div>
          <div className="mt-3 space-y-3">
            {appeals.map((a) => (
              <AppealCard key={a.id} appeal={a}
                onUpdate={(next) => setAppeals((list) => (list ?? []).map((x) => (x.id === next.id ? next : x)))}
                onDecided={refreshBoard} />
            ))}
          </div>
        </section>
      )}

      {/* G3: members get today's board (status + Nudge); visitors see the plain roster */}
      {joined && board ? (
        <section className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold">{tr("Today's board")}</h2>
            <span className="text-sm text-muted-foreground">{tr('Purple days are days members finish their scheduled exam practice.')}</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{tr("Nudge a friend who still has today's practice pending.")}</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {board.members.map((m) => (
              <div key={m.username} className="flex items-center gap-3 rounded-2xl border border-border bg-card/60 p-3">
                <Avatar className="h-10 w-10">
                  <AvatarImage src={face(m.username, m.avatar_url)} />
                  <AvatarFallback>{m.username.charAt(0).toUpperCase()}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-sm font-medium">
                    <span className="truncate">{m.fullname}</span>
                    {m.is_me && <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">{tr('You')}</span>}
                    {m.role === 'owner' && <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">{tr('Owner')}</span>}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">@{m.username}</div>
                  <div className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                    {m.purple.today_status === 'done' ? <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                      : m.purple.today_status === 'pending' ? <Clock className="h-3.5 w-3.5 text-amber-500" />
                      : m.purple.today_status === 'rest' ? <Moon className="h-3.5 w-3.5" />
                      : <CalendarOff className="h-3.5 w-3.5" />}
                    <span>{todayLabel(m.purple)}</span>
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <div className="inline-flex items-center gap-1 text-sm font-semibold tabular-nums text-primary">
                    <Sparkles className="h-3.5 w-3.5" />{m.purple.current}
                  </div>
                  {m.nudged_today ? (
                    <span className="text-[11px] font-medium text-muted-foreground">{tr('Nudged today')}</span>
                  ) : m.nudgeable ? (
                    <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={nudging === m.username} onClick={() => { void nudge(m); }}>
                      {nudging === m.username ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <BellRing className="mr-1 h-3.5 w-3.5" />}
                      {tr('Nudge')}
                    </Button>
                  ) : m.muted ? (
                    <span className="text-[11px] text-muted-foreground">{tr('Muted')}</span>
                  ) : null}
                  {(m.appealable_days?.length ?? 0) > 0 && (
                    <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={asking === m.username}
                      onClick={() => { void askWhy(m); }}>
                      {asking === m.username ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <HelpCircle className="mr-1 h-3.5 w-3.5" />}
                      {tr('Ask why')}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : members.length > 0 && (
        <section className="mt-8">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-lg font-bold">{tr('Members')}</h2>
            <span className="text-sm text-muted-foreground">{tr('Purple days are days members finish their scheduled exam practice.')}</span>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {members.map((m) => (
              <div key={m.username} className="flex items-center gap-3 rounded-2xl border border-border bg-card/60 p-3">
                <Avatar className="h-10 w-10">
                  <AvatarImage src={face(m.username, m.avatar_url)} />
                  <AvatarFallback>{m.username.charAt(0).toUpperCase()}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-sm font-medium">
                    <span className="truncate">{m.fullname}</span>
                    {m.role === 'owner' && <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">{tr('Owner')}</span>}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">@{m.username}</div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="inline-flex items-center gap-1 text-sm font-semibold tabular-nums text-primary">
                    <Sparkles className="h-3.5 w-3.5" />{m.purple.current}
                  </div>
                  <div className="text-[11px] text-muted-foreground">{todayLabel(m.purple)}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* G5: invite-link growth for the owner/admins (who brought members, link opens, conversion) */}
      {joined && growth && (
        <section className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold">{tr('Invite stats')}</h2>
            <span className="text-sm text-muted-foreground">{tr("Link opens from each member's invite link, and how many joined.")}</span>
          </div>
          <p className="mt-2 text-sm font-medium tabular-nums">
            {tr('{brought} joined from links · {opens} link opens · {conversion} conversion', {
              brought: growth.total_brought,
              opens: growth.total_opens,
              conversion: growth.conversion === null ? '—' : `${Math.round(growth.conversion * 100)}%`,
            })}
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {growth.members.map((m) => (
              <div key={m.username} className="flex items-center gap-3 rounded-2xl border border-border bg-card/60 p-3">
                <Avatar className="h-9 w-9 shrink-0">
                  <AvatarImage src={face(m.username, m.avatar_url)} />
                  <AvatarFallback>{m.username.charAt(0).toUpperCase()}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{m.fullname}</div>
                  <div className="truncate text-xs text-muted-foreground">@{m.username}</div>
                </div>
                <div className="shrink-0 text-right text-xs tabular-nums">
                  <div className="font-semibold">{m.brought === 1 ? tr('Brought 1') : tr('Brought {n}', { n: m.brought })}</div>
                  <div className="text-muted-foreground">
                    {m.opens === 1 ? tr('1 link open') : tr('{n} link opens', { n: m.opens })}
                    {m.conversion !== null ? ` · ${Math.round(m.conversion * 100)}%` : ''}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function hoursLeft(iso?: string | null): string {
  if (!iso) return '';
  const ms = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const h = Math.max(1, Math.ceil(ms / 3600000));
  return tr('{n}h left', { n: h });
}

function appealReasonText(reason?: string | null): string {
  switch (reason) {
    case 'limit': return tr('The 3 reinstatements a week limit was already used for that week.');
    case 'no_active': return tr('No other member was active in the last 14 days to vote.');
    case 'threshold': return tr('Not enough yes votes.');
    case 'timeout': return tr('The 48-hour vote window ended without enough yes votes.');
    case 'no_explanation': return tr('No explanation came within 48 hours.');
    case 'left': return tr('The member left the group.');
    default: return '';
  }
}

function appealBadge(status: GroupAppeal['status']): { label: string; cls: string } {
  switch (status) {
    case 'asking': return { label: tr('Waiting for explanation'), cls: 'bg-amber-500/15 text-amber-600' };
    case 'open': return { label: tr('Vote open'), cls: 'bg-primary/10 text-primary' };
    case 'reinstated': return { label: tr('Reinstated ❄️'), cls: 'bg-primary/10 text-primary' };
    case 'denied': return { label: tr('Not reinstated'), cls: 'bg-muted text-muted-foreground' };
    default: return { label: tr('Expired'), cls: 'bg-muted text-muted-foreground' };
  }
}

/** G4: one "Ask why" appeal — the appellant explains, counted others vote, enough yes reinstates the day. */
function AppealCard({ appeal: a, onUpdate, onDecided }: {
  appeal: GroupAppeal;
  onUpdate: (next: GroupAppeal) => void;
  onDecided: () => void;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const first = (a.fullname || a.username).split(' ')[0];
  const left = hoursLeft(a.deadline);
  const badge = appealBadge(a.status);

  const act = async (key: string, fn: () => Promise<GroupAppeal>) => {
    if (busy) return;
    setBusy(key);
    try {
      const next = await fn();
      onUpdate(next);
      if (a.status === 'open' && next.status !== 'open') onDecided();
      if (key === 'explain') {
        setText('');
        if (next.status === 'denied' && next.reason === 'no_active') toast.info(tr('Explanation sent. No other member is active to vote.'));
        else toast.success(tr('Explanation sent to the group'));
      } else if (next.status === 'reinstated') {
        toast.success(tr("{name}'s {day} was reinstated ❄️", { name: first, day: a.weekday }));
      } else if (next.status === 'denied' || next.status === 'expired') {
        toast.info(tr("The group didn't reinstate {name}'s {day} this time", { name: first, day: a.weekday }));
      } else {
        toast.success(tr('Vote saved'));
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr('Something went wrong'));
    } finally {
      setBusy(null);
    }
  };

  const reason = appealReasonText(a.reason);

  return (
    <div className="rounded-2xl border border-border bg-card/60 p-4">
      <div className="flex items-center gap-3">
        <Avatar className="h-9 w-9 shrink-0">
          <AvatarImage src={face(a.username, a.avatar_url)} />
          <AvatarFallback>{a.username.charAt(0).toUpperCase()}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{a.fullname} <span className="font-normal text-muted-foreground">· {a.weekday}</span></div>
          <div className="truncate text-xs text-muted-foreground">
            {a.asked_by && !a.is_mine
              ? tr('Asked by {name}', { name: a.asked_by.fullname || a.asked_by.username })
              : tr('Missed purple day')}{left && (a.status === 'asking' || a.status === 'open') ? ` · ${left}` : ''}
          </div>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}>{badge.label}</span>
      </div>

      {a.status === 'asking' && (
        a.can_explain ? (
          <div className="mt-3 space-y-2">
            <p className="text-sm">
              {tr('Your group asked what happened on {day}. Explain within 48 hours.', { day: a.weekday })}
            </p>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder={tr("What happened? Keep it short and honest.")}
              className="w-full resize-none rounded-xl border border-border bg-background/60 p-3 text-sm outline-none focus:border-primary"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground tabular-nums">{text.length}/500</span>
              <Button size="sm" disabled={busy !== null || !text.trim()} onClick={() => { void act('explain', () => OutstagramAPI.explainAppeal(a.id, text.trim())); }}>
                {busy === 'explain' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
                {tr('Send explanation')}
              </Button>
            </div>
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">
            {tr('{name} was asked what happened on {day}. Waiting for their explanation.', { name: first, day: a.weekday })}
          </p>
        )
      )}

      {a.status === 'open' && (
        <div className="mt-3 space-y-3">
          {a.text && <blockquote className="border-l-2 border-primary/50 pl-3 text-sm italic text-muted-foreground">“{a.text}”</blockquote>}
          <p className="text-xs font-medium text-muted-foreground tabular-nums">
            {tr('{yes} yes · {no} no · needs {needed} of {counted} active members', {
              yes: a.tally.yes, no: a.tally.no, needed: a.tally.needed, counted: a.tally.counted,
            })}
          </p>
          {a.can_vote ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant={a.my_vote === 'yes' ? 'default' : 'outline'} disabled={busy !== null}
                onClick={() => { void act('yes', () => OutstagramAPI.voteAppeal(a.id, 'yes')); }}>
                {busy === 'yes' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
                {tr('Reinstate ❄️')}
              </Button>
              <Button size="sm" variant={a.my_vote === 'no' ? 'secondary' : 'outline'} disabled={busy !== null}
                onClick={() => { void act('no', () => OutstagramAPI.voteAppeal(a.id, 'no')); }}>
                {busy === 'no' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
                {tr('Not this time')}
              </Button>
              {a.my_vote && <span className="self-center text-xs text-muted-foreground">{tr('Your vote is saved. You can change it until the vote closes.')}</span>}
            </div>
          ) : a.is_mine ? (
            <p className="text-xs text-muted-foreground">{tr('Your explanation is with the group. The vote closes in 48 hours.')}</p>
          ) : (
            <p className="text-xs text-muted-foreground">{tr('Only members active in the last 14 days can vote.')}</p>
          )}
        </div>
      )}

      {a.status === 'reinstated' && (
        <p className="mt-2 text-sm text-primary">
          {tr("The group reinstated {name}'s {day} ❄️ — it counts as a streak freeze.", { name: first, day: a.weekday })}
        </p>
      )}

      {(a.status === 'denied' || a.status === 'expired') && (
        <p className="mt-2 text-sm text-muted-foreground">
          {tr("The group didn't reinstate {name}'s {day} this time.", { name: first, day: a.weekday })}
          {reason ? ` ${reason}` : ''}
        </p>
      )}
    </div>
  );
}
