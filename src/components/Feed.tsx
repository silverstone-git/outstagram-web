import React, { useState, useEffect, useCallback } from 'react';
import { RichCaption } from './RichCaption';
import { Heart, MessageCircle, Share2, Trophy, BookOpen, GraduationCap, Users, Sparkles } from 'lucide-react';
import { Card, CardContent, CardHeader } from './ui/card';
import { Button } from './ui/button';
import { Avatar, AvatarImage, AvatarFallback } from './ui/avatar';
import { ImageWithFallback } from './figma/ImageWithFallback';
import { toast } from 'sonner';
import { OutstagramAPI } from '../services/api';
import type { DiscoverGroup, Post } from '../services/api';
import { categoryKey } from '../types/post';
import { openPost, openProfile } from '../lib/nav';
import { groupHref } from '../features/public/routes';
import { UserSearch } from './UserSearch';
import { sharePost } from '../lib/share';
import { ReportMenu } from './ReportMenu';
import { t_, tr } from '../lib/tr';

const myId = (): number | null => {
  try { return JSON.parse(localStorage.getItem('outstagram_user') ?? 'null')?.user_id ?? null; } catch { return null; }
};

// Types
interface CategoryOption {
  value: string;
  label: string;
  icon: React.ComponentType<{ className?: string }> | null;
}

// Constants
const CATEGORY_OPTIONS: CategoryOption[] = [
  { value: '', label: t_('🌟 All Posts'), icon: null },
  { value: 'general', label: t_('✨ General'), icon: null },
  { value: 'academic', label: t_('📚 Academic'), icon: BookOpen },
  { value: 'achievement', label: t_('🏆 Achievement'), icon: Trophy },
  { value: 'exam_result', label: t_('📊 Exam Results'), icon: GraduationCap },
  { value: 'study_group', label: t_('👥 Study Groups'), icon: null },
  { value: 'project', label: t_('💡 Projects'), icon: null },
];

const CATEGORY_STYLES = {
  exam_result: 'bg-accent/20 text-accent',
  achievement: 'bg-primary/20 text-primary',
  academic: 'bg-blue-500/20 text-blue-600 dark:text-blue-400',
  default: 'bg-secondary/20 text-secondary-foreground',
} as const;

// Utility Functions
// Server timestamps are naive UTC (no "Z"), so a browser in IST would read a fresh post as hours old.
const serverDate = (s: string) => new Date(/[zZ]$|[+-]\d{2}:?\d{2}$/.test(s) ? s : `${s}Z`);

const formatTimeAgo = (dateString: string): string => {
  const date = serverDate(dateString);
  const now = new Date();
  const diffInHours = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60));
  
  if (diffInHours < 1) return tr('Just now');
  if (diffInHours < 24) return `${diffInHours}h`;
  return `${Math.floor(diffInHours / 24)}d`;
};

const getCategoryIcon = (category: string) => {
  switch (categoryKey(category)) {
    case 'academic': return <BookOpen className="w-4 h-4" />;
    case 'achievement': return <Trophy className="w-4 h-4" />;
    case 'exam_result': return <GraduationCap className="w-4 h-4" />;
    default: return null;
  }
};

const getCategoryStyle = (category: string): string => {
  return CATEGORY_STYLES[categoryKey(category) as keyof typeof CATEGORY_STYLES] || CATEGORY_STYLES.default;
};

// Sub-components
interface CategoryFilterProps {
  categories: CategoryOption[];
  selectedCategory: string;
  onCategoryChange: (category: string) => void;
}

const CategoryFilter: React.FC<CategoryFilterProps> = ({ 
  categories, 
  selectedCategory, 
  onCategoryChange 
}) => (
  <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
    {categories.map((category) => {
      const IconComponent = category.icon;
      const isSelected = selectedCategory === category.value;
      
      return (
        <Button
          key={category.value}
          variant={isSelected ? "default" : "outline"}
          size="sm"
          onClick={() => onCategoryChange(category.value)}
          className={`flex-shrink-0 ${
            isSelected 
              ? 'bg-primary text-primary-foreground' 
              : 'border-primary/30 text-primary hover:bg-primary/10'
          }`}
        >
          {IconComponent && <IconComponent className="w-4 h-4 mr-1" />}
          {tr(category.label)}
        </Button>
      );
    })}
  </div>
);

interface PostHeaderProps {
  post: Post;
}

const PostHeader: React.FC<PostHeaderProps> = ({ post }) => (
  <CardHeader className="pb-3">
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-3">
        <Avatar className="w-10 h-10 ring-2 ring-primary/30">
          <AvatarImage src={post.author_avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${post.author}`} />
          <AvatarFallback>{post.author.charAt(0).toUpperCase()}</AvatarFallback>
        </Avatar>
        <div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => openProfile(post.author)} className="font-medium text-card-foreground hover:underline">{post.author}</button>
            {getCategoryIcon(post.post_category)}
            {post.highlighted_by_author && (
              <div className="px-2 py-1 bg-accent/20 text-accent text-xs rounded-full">
                {tr('⭐ Featured')}
              </div>
            )}
            {/* G2: written in a study group (the chip opens the group's page) */}
            {post.group_slug && post.group_name && (
              <a href={groupHref(post.group_slug)}
                className="max-w-[10rem] truncate rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary hover:underline">
                {tr('in {name}', { name: post.group_name })}
              </a>
            )}
            {post.audience === 'group' && (
              <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
                {tr('Group only')}
              </span>
            )}
          </div>
          <div className="text-sm text-muted-foreground">
            @{post.author} • {formatTimeAgo(post.datetime_posted)}
          </div>
        </div>
      </div>
      <ReportMenu id={post.post_id} author={post.author} mine={post.author_user_id === myId()} />
    </div>
  </CardHeader>
);

interface PostActionsProps {
  post: Post;
  onLike: (postId: string) => void;
}

const PostActions: React.FC<PostActionsProps> = ({ post, onLike }) => (
  <div className="flex items-center justify-between mb-3">
    <div className="flex items-center gap-4">
      <Button 
        variant="ghost" 
        size="sm" 
        onClick={() => onLike(post.post_id)}
        className={`p-2 transition-colors ${post.is_liked ? 'text-red-500' : 'text-muted-foreground hover:text-red-500'}`}
      >
        <Heart className={`w-6 h-6 transition-all ${post.is_liked ? 'fill-red-500 scale-110' : ''}`} />
      </Button>
      <Button variant="ghost" size="sm" aria-label={tr('Comments')} onClick={() => openPost(post.post_id)}
        className="p-2 text-muted-foreground hover:text-primary">
        <MessageCircle className="w-6 h-6" />
      </Button>
      <Button variant="ghost" size="sm" aria-label={tr('Share post')} onClick={() => sharePost(post.post_id, post.author)}
        className="p-2 text-muted-foreground hover:text-primary">
        <Share2 className="w-6 h-6" />
      </Button>
    </div>
  </div>
);

interface PostContentProps {
  post: Post;
  onLike: (postId: string) => void;
}

const PostContent: React.FC<PostContentProps> = ({ post, onLike }) => {
  const getMediaType = (url: string): 'image' | 'video' => {
    const extension = url.split('.').pop()?.toLowerCase().split('?')[0];
    if (extension && ['mp4', 'mov', 'avi', 'webm'].includes(extension)) {
      return 'video';
    }
    return 'image';
  };

  return (
    <CardContent className="p-0">
      {post.media_urls && post.media_urls.length > 0 && (
        <div className="aspect-square overflow-hidden bg-muted">
          {getMediaType(post.media_urls[0].url) === 'video' ? (
            <video
              src={post.media_urls[0].url}
              controls
              className="w-full h-full object-cover"
            />
          ) : (
            <ImageWithFallback
              src={post.media_urls[0].url}
              alt={tr('Post by {p0}', { p0: post.author })}
              className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
            />
          )}
        </div>
      )}

      <div className="p-4">
        <PostActions post={post} onLike={onLike} />

        {/* Caption */}
        <div className="text-card-foreground mb-2">
          <span className="font-medium">@{post.author}</span>{' '}
          <RichCaption className="text-sm" text={post.caption} postId={post.post_id} />
        </div>

        {/* Category Badge */}
        {post.post_category !== 'general' && (
          <div className="mb-3">
            <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${getCategoryStyle(post.post_category)}`}>
              {getCategoryIcon(post.post_category)}
              {post.post_category.replace('_', ' ').toUpperCase()}
            </span>
          </div>
        )}
      </div>
    </CardContent>
  );
};

interface PostCardProps {
  post: Post;
  onLike: (postId: string) => void;
}

const PostCard: React.FC<PostCardProps> = ({ post, onLike }) => (
  <Card 
    className={`bg-card border-border overflow-hidden transition-shadow hover:shadow-lg ${
      post.highlighted_by_author ? 'ring-2 ring-accent/50' : ''
    }`}
  >
    <PostHeader post={post} />
    <PostContent post={post} onLike={onLike} />
  </Card>
);

interface LoadingStateProps {
  message?: string;
}

const LoadingState: React.FC<LoadingStateProps> = ({ message = tr('Loading feed...') }) => (
  <div className="text-center py-8">
    <div className="animate-spin w-8 h-8 border-2 border-primary border-t-transparent rounded-full mx-auto mb-2"></div>
    <p className="text-muted-foreground">{message}</p>
  </div>
);

interface EmptyStateProps {
  selectedCategory: string;
  onViewAll: () => void;
}

const EmptyState: React.FC<EmptyStateProps> = ({ selectedCategory, onViewAll }) => {
  const categoryLabel = tr(CATEGORY_OPTIONS.find(c => c.value === selectedCategory)?.label ?? '').toLowerCase();
  
  return (
    <div className="text-center py-12">
      <div className="text-6xl mb-4">📚</div>
      <h3 className="text-lg font-medium text-card-foreground mb-2">{tr('No posts yet!')}</h3>
      <p className="text-muted-foreground mb-4">
        Be the first to share your {selectedCategory ? categoryLabel : 'content'}!
      </p>
      <Button 
        variant="outline" 
        onClick={onViewAll}
        className="border-primary/30 text-primary hover:bg-primary/10"
      >
        View All Posts
      </Button>
    </div>
  );
};

// Main Component
function Feed() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [discover, setDiscover] = useState<DiscoverGroup[]>([]);
  useEffect(() => {
    const gone = (e: Event) => setPosts((ps) => ps.filter((p) => p.post_id !== (e as CustomEvent<string>).detail));
    const blocked = (e: Event) => setPosts((ps) => ps.filter((p) => p.author !== (e as CustomEvent<string>).detail));
    window.addEventListener('postdeleted', gone);
    window.addEventListener('userblocked', blocked);
    return () => { window.removeEventListener('postdeleted', gone); window.removeEventListener('userblocked', blocked); };
  }, []);

  // G5: best public study groups (Explore shows the ones the viewer isn't in, best first).
  useEffect(() => {
    OutstagramAPI.discoverGroups().then(setDiscover).catch(() => { /* no groups section */ });
  }, []);

  const loadFeed = useCallback(async (page: number = 1) => {
    try {
      setIsLoading(true);
      const feedPosts = await OutstagramAPI.getFeed(page, selectedCategory || undefined);
      
      setPosts(prevPosts => {
        if (!feedPosts) return page === 1 ? [] : prevPosts;
        return page === 1 ? feedPosts : [...prevPosts, ...feedPosts];
      });
      setCurrentPage(page);
    } catch (error) {
      console.error('Error loading feed:', error);
      // TODO: Add error state handling
    } finally {
      setIsLoading(false);
    }
  }, [selectedCategory]);

  useEffect(() => {
    loadFeed(1);
  }, [loadFeed]);

  const handleLikePost = useCallback(async (postId: string) => {
    // Optimistic update
    setPosts(prevPosts => 
      prevPosts.map(post => 
        post.post_id === postId 
          ? { ...post, is_liked: !post.is_liked }
          : post
      )
    );
    
    try {
      const postToUpdate = posts.find(post => post.post_id === postId);
      if (!postToUpdate) return;

      if (postToUpdate.is_liked) { // If it was liked, now unliking
        await OutstagramAPI.unlikePost(postId);
      } else { // If it was not liked, now liking
        await OutstagramAPI.likePost(postId);
      }
    } catch (error) {
      console.error('Error liking/unliking post:', error);
      toast.error(posts.find(post => post.post_id === postId)?.is_liked ? tr('Could not like the post.') : tr('Could not unlike the post.'));
      // Revert optimistic update on error
      setPosts(prevPosts => 
        prevPosts.map(post => 
          post.post_id === postId 
            ? { ...post, is_liked: !post.is_liked }
            : post
        )
      );
    }
  }, [posts]);

  const handleCategoryChange = useCallback((category: string) => {
    setSelectedCategory(category);
    setCurrentPage(1);
  }, []);

  const handleLoadMore = useCallback(() => {
    loadFeed(currentPage + 1);
  }, [currentPage, loadFeed]);

  const handleViewAll = useCallback(() => {
    setSelectedCategory('');
  }, []);

  const isInitialLoading = isLoading && posts.length === 0;
  const hasNoPosts = !isLoading && posts.length === 0;
  const canLoadMore = !isLoading && posts.length > 0;

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 bg-card/80 backdrop-blur-md border-b border-border p-4 z-10">
        <div className="max-w-md md:max-w-xl mx-auto space-y-3">
          <h1 className="text-xl font-bold text-primary">{tr('✨ Your Feed')}</h1>
          <UserSearch />
          <CategoryFilter 
            categories={CATEGORY_OPTIONS}
            selectedCategory={selectedCategory}
            onCategoryChange={handleCategoryChange}
          />
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-md md:max-w-xl mx-auto space-y-4 p-4 md:py-8">
        {selectedCategory === '' && discover.length > 0 && (
          <section aria-label={tr('Best study groups')} className="mb-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-bold text-card-foreground">
                <Users className="h-4 w-4 text-primary" />{tr('Best study groups')}
              </h2>
              <span className="text-xs text-muted-foreground">{tr('Public groups you can join')}</span>
            </div>
            <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-hide">
              {discover.map((g) => (
                <a key={g.slug} href={groupHref(g.slug)}
                  className="block w-60 shrink-0 rounded-2xl border border-border bg-card/60 p-3 transition-colors hover:border-primary/50">
                  <div className="flex items-center gap-2">
                    <Avatar className="h-8 w-8 shrink-0">
                      <AvatarImage src={g.creator.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${g.creator.username}`} />
                      <AvatarFallback>{g.creator.username.charAt(0).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{g.name}</div>
                      <div className="truncate text-[11px] text-muted-foreground">{tr('by @{username}', { username: g.creator.username })}</div>
                    </div>
                  </div>
                  {g.description && <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{g.description}</p>}
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary">
                      {g.member_count === 1 ? tr('1 member') : tr('{n} members', { n: g.member_count })}
                    </span>
                    {g.combined_purple_days > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-secondary-foreground">
                        <Sparkles className="h-3 w-3" />{tr('{n} purple days', { n: g.combined_purple_days })}
                      </span>
                    )}
                  </div>
                </a>
              ))}
            </div>
          </section>
        )}

        {isInitialLoading && <LoadingState />}

        {posts.map((post) => (
          <PostCard 
            key={post.post_id} 
            post={post} 
            onLike={handleLikePost}
          />
        ))}

        {canLoadMore && (
          <div className="text-center py-8">
            <Button 
              variant="outline" 
              onClick={handleLoadMore}
              disabled={isLoading}
              className="border-primary/30 text-primary hover:bg-primary/10 disabled:opacity-50"
            >
              {isLoading ? tr('Loading...') : tr('Load More Posts ✨')}
            </Button>
          </div>
        )}

        {hasNoPosts && (
          <EmptyState 
            selectedCategory={selectedCategory}
            onViewAll={handleViewAll}
          />
        )}
      </main>
    </div>
  );
}

export { Feed, PostCard };
