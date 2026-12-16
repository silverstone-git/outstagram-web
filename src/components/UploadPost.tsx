import React, { useState, useEffect } from 'react';
import { RichCaption } from './RichCaption';
import { Camera, Image, X, Sparkles, Hash, MapPin, Users, Trophy, BookOpen, GraduationCap, Award, Star, Video } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import { Input } from './ui/input';
import { Avatar, AvatarImage, AvatarFallback } from './ui/avatar';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Switch } from './ui/switch';
import { Label } from './ui/label';
import { toast } from 'sonner';
import { OutstagramAPI, UploadTooLargeError } from '../services/api';
import { compressImage, formatBytes } from '../lib/compress';
import { BillingAPI, openPaywall } from '../features/billing/billing';
import type { User as ApiUser, CreatePostData, GroupSummary } from '../services/api';
import type { PostCategory } from '../types/post';
import { tr } from '../lib/tr';

interface UploadPostProps {
  user: ApiUser;
  initialCategory?: PostCategory;
  /** Prefilled post (the exam result card's "Post to feed"). */
  draft?: { files: File[]; caption: string };
  /** G2: opened for one study group (slug), from the group page or a post's group chip. */
  initialGroup?: string;
}

interface FilePreview {
  url: string;
  type: 'image' | 'video';
}

/** Photos + videos per post (the server's media_per_post). */
const MAX_MEDIA = 4;
/** Videos pass through the API here, and Cloud Run caps a request at 32 MB (the app uploads straight to storage). */
const WEB_VIDEO_MAX = 30_000_000;

function UploadPost({ user, initialCategory, draft, initialGroup }: UploadPostProps) {
  const [caption, setCaption] = useState(draft?.caption ?? '');
  const [previews, setPreviews] = useState<FilePreview[]>(() =>
    (draft?.files ?? []).map((f) => ({ url: URL.createObjectURL(f), type: f.type.startsWith('video/') ? 'video' : 'image' })));
  const [selectedFiles, setSelectedFiles] = useState<File[]>(draft?.files ?? []);
  const [hashtags, setHashtags] = useState('');
  const [location, setLocation] = useState('');
  const [postCategory, setPostCategory] = useState<PostCategory>(initialCategory ?? "academic");
  // G2: post into a study group (members only), either group-only or visible to everyone with the chip.
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [groupSlug, setGroupSlug] = useState<string>(initialGroup ?? '');
  const [groupOnly, setGroupOnly] = useState(true);
  const [status, setStatus] = useState<string | null>(null);
  const [isHighlighted, setIsHighlighted] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [examData, setExamData] = useState({
    subject: '',
    score: '',
    totalMarks: '',
    grade: ''
  });

  // Cleanup object URLs when component unmounts or files change
  useEffect(() => {
    return () => {
      previews.forEach(preview => URL.revokeObjectURL(preview.url));
    };
  }, [previews]);

  // G2: the groups you can post to. Quiet on failure (the composer still works as a normal post).
  useEffect(() => {
    let alive = true;
    OutstagramAPI.myGroups().then((gs) => {
      if (!alive) return;
      setGroups(gs);
      // opened from a group the user has left since: fall back to a normal post
      setGroupSlug((s) => (s && !gs.some((g) => g.slug === s) ? '' : s));
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    try {
      const files = event.target.files;
      if (files) {
        const fileArray = Array.from(files);
        
        // Types here; plan limits (count, video size, videos at all) are checked on Share.
        const typed = fileArray.filter(file => {
          const isValidType = file.type.startsWith('image/') || file.type.startsWith('video/');
          if (!isValidType) toast.warning(tr('File type not supported: {p0}', { p0: file.name }));
          return isValidType;
        });
        const room = Math.max(0, MAX_MEDIA - selectedFiles.length);
        if (typed.length > room) toast.warning(tr('A post can have up to {MAX_MEDIA} photos or videos.', { MAX_MEDIA }));
        const validFiles = typed.slice(0, room);
        
        setSelectedFiles(prev => [...prev, ...validFiles]);

        const newPreviews = validFiles.map(file => ({
          url: URL.createObjectURL(file),
          type: (file.type.startsWith('image/') ? 'image' : 'video') as 'image' | 'video'
        }));
        setPreviews(prev => [...prev, ...newPreviews]);
      }
    } catch {
      toast.error(tr('Error selecting files. Please try again.'));
    }
  };

  const removeFile = (index: number) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
    setPreviews(prev => {
      const newPreviews = prev.filter((_, i) => i !== index);
      URL.revokeObjectURL(previews[index].url);
      return newPreviews;
    });
  };

  const handleShare = async () => {
    // A post needs media, unless it is written into a group (accountability updates are often text-only).
    if ((selectedFiles.length === 0 && !groupSlug) || !caption.trim()) return;

    setIsUploading(true);
    try {
      // Plan limits first (lib/plans.py): videos (none on Free, size by plan), then compress photos.
      const st = await BillingAPI.status().catch(() => null);
      const limit = st?.limits.media_bytes ?? 200_000;
      const videoLimit = st ? st.limits.video_bytes : 0;
      const videos = selectedFiles.filter((f) => f.type.startsWith('video/'));
      if (videos.length && videoLimit === 0) {
        openPaywall({ code: 'video_not_allowed', needs: 'pro',
          message: tr('Posting videos needs Pro (up to 4 MB) or Contributor (up to 500 MB).') });
        return;
      }
      const bigVideo = videos.find((f) => videoLimit != null && f.size > videoLimit);
      if (bigVideo && videoLimit != null) {
        openPaywall({ code: 'media_too_large', needs: st?.plan === 'pro' ? 'contributor' : undefined,
          message: tr('"{p0}" is {p1}; videos are posted as they are and your plan allows {p2}.', { p0: bigVideo.name, p1: formatBytes(bigVideo.size), p2: formatBytes(videoLimit) }) });
        return;
      }
      const tooBigForWeb = videos.find((f) => f.size > WEB_VIDEO_MAX);
      if (tooBigForWeb) {
        toast.error(tr('"{p0}" is {p1}. The web uploads videos up to {p2}; post bigger ones from the Android app.', { p0: tooBigForWeb.name, p1: formatBytes(tooBigForWeb.size), p2: formatBytes(WEB_VIDEO_MAX) }));
        return;
      }
      setStatus('Compressing…');
      const files = await Promise.all(selectedFiles.map((f) => compressImage(f, limit)));
      const saved = selectedFiles.reduce((a, f) => a + f.size, 0) - files.reduce((a, f) => a + f.size, 0);
      const big = files.find((f) => f.size > limit);
      if (big) {
        openPaywall({ code: 'media_too_large',
          message: tr('"{p0}" is {p1} even after compression; your plan allows {p2} per file.', { p0: big.name, p1: formatBytes(big.size), p2: formatBytes(limit) }) });
        return;
      }
      setStatus(saved > 50_000 ? tr('Uploading (compressed, saved {p0})…', { p0: formatBytes(saved) }) : tr('Uploading…'));
      const mediaUrls = await OutstagramAPI.uploadImages(files);
      if (!mediaUrls) {
        toast.error(tr('Failed to upload media. Please try again.'));
        return;
      }

      // Enhance caption with exam data if it's an exam result post
      let enhancedCaption = caption;
      if (postCategory === "exam_result" && examData.subject && examData.score && examData.totalMarks) {
        const percentage = ((parseFloat(examData.score) / parseFloat(examData.totalMarks)) * 100).toFixed(1);
        enhancedCaption += `\n\n📊 ${examData.subject} Result: ${examData.score}/${examData.totalMarks} (${percentage}%)`;
        if (examData.grade) {
          enhancedCaption += ` - Grade: ${examData.grade}`;
        }
      }

      const postCategoryLabel = postCategories.find(c => c.value === postCategory)?.label || postCategory;

      const postData: CreatePostData = {
        media_urls: mediaUrls,
        highlighted_by_author: isHighlighted,
        caption: `${enhancedCaption} ${hashtags}`.trim(),
        post_category: postCategoryLabel,
      };
      if (groupSlug) {
        postData.group_slug = groupSlug;
        postData.audience = groupOnly ? 'group' : 'public';
      }

      await OutstagramAPI.createPost(postData);
      
      // Reset form
      setCaption('');
      setPreviews([]);
      setSelectedFiles([]);
      setHashtags('');
      setLocation('');
      setPostCategory(initialCategory ?? "academic");
      setIsHighlighted(false);
      setExamData({ subject: '', score: '', totalMarks: '', grade: '' });
      setGroupSlug(initialGroup ?? '');

      const groupName = groups.find((g) => g.slug === groupSlug)?.name;
      toast.success(groupName
        ? (groupOnly
            ? tr('Posted to {name} — only members can see it.', { name: groupName })
            : tr('Posted to {name} and your followers.', { name: groupName }))
        : tr('Post shared successfully! 🎉'));
    } catch (e) {
      if (!(e instanceof UploadTooLargeError)) toast.error(tr('Failed to share post. Please try again.'));
    } finally {
      setIsUploading(false);
      setStatus(null);
    }
  };
  
  const postCategories = [
    { value: "tech", label: tr('Technology'), icon: Sparkles },
    { value: "entertainment", label: tr('Entertainment'), icon: Video },
    { value: "business", label: tr('Business'), icon: Award },
    { value: "vlog", label: tr('Vlog'), icon: Camera },
    { value: "lifestyle", label: tr('Lifestyle'), icon: Users },
    { value: "academic", label: tr('Academic'), icon: BookOpen },
    { value: "achievement", label: tr('Achievement'), icon: Trophy },
    { value: "study_group", label: tr('Study Group'), icon: Users },
    { value: "exam_result", label: tr('Exam Result'), icon: GraduationCap },
    { value: "project", label: tr('Project'), icon: Award },
  ];

  const studentHashtags = [
    '#StudyLife', '#ExamPrep', '#StudentVibes', '#AcademicGoals', 
    '#StudyGroup', '#ProjectWork', '#CampusLife', '#StudentSuccess'
  ];

  const trendingHashtags = postCategory === "academic" || postCategory === "exam_result" || postCategory === "achievement" 
    ? studentHashtags 
    : ['#GenZVibes', '#AestheticLife', '#PlantParent', '#FoodieLife', '#SelfCare', '#Mindful'];

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="sticky top-0 bg-card/80 backdrop-blur-md border-b border-border p-4 z-10">
        <div className="max-w-md lg:max-w-5xl mx-auto flex items-center justify-between">
          <h1 className="text-xl font-bold text-primary">{tr('✨ Create Post')}</h1>
          <Button 
            onClick={handleShare}
            className="bg-accent hover:bg-accent/90 text-accent-foreground"
            disabled={(previews.length === 0 && !groupSlug) || !caption.trim() || isUploading}
          >
            {isUploading ? (status ? tr('Working…') : tr('Sharing...')) : tr('Share')}
          </Button>
        </div>
      </div>

      {/* lg: media on the left (sticky), everything else in the right column */}
      <div className="max-w-md lg:max-w-5xl mx-auto p-4 lg:p-8 space-y-6 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-x-8 lg:gap-y-6 lg:items-start lg:[&>*]:col-start-2">
        {/* User Info */}
        <div className="flex items-center gap-3">
          <Avatar className="w-12 h-12 ring-2 ring-primary/30">
            <AvatarImage src={`https://api.dicebear.com/7.x/avataaars/svg?seed=${user.username}`} />
            <AvatarFallback>{user.username.charAt(0).toUpperCase()}</AvatarFallback>
          </Avatar>
          <div>
            <div className="font-medium text-card-foreground">{user.fullname}</div>
            <div className="text-sm text-muted-foreground">@{user.username}</div>
          </div>
        </div>

        {/* Image Selection */}
        <Card className="bg-card border-border lg:col-start-1! lg:row-start-1 lg:row-span-12 lg:sticky lg:top-24">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-card-foreground">
              <Image className="w-5 h-5 text-primary" />
              {tr('Choose Media')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {previews.length > 0 ? (
              <div className="grid grid-cols-3 gap-2">
                {previews.map((preview, index) => (
                  <div key={index} className="relative aspect-square rounded-xl overflow-hidden">
                    {preview.type === 'image' ? (
                      <img src={preview.url} alt={tr('Preview {index}', { index })} className="w-full h-full object-cover" />
                    ) : (
                      <video src={preview.url} className="w-full h-full object-cover" />
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => removeFile(index)}
                      className="absolute top-1 right-1 bg-background/60 hover:bg-background/80 h-6 w-6"
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <label className="cursor-pointer">
                  <input
                    type="file"
                    accept="image/*,video/*"
                    multiple
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <div className="flex flex-col items-center justify-center h-24 border-2 border-dashed border-primary/30 text-primary rounded-lg hover:bg-primary/10 transition-colors">
                    <Camera className="w-6 h-6" />
                    <span className="text-sm mt-1">{tr('Add Media')}</span>
                  </div>
                </label>
                <div className="flex flex-col items-center justify-center h-24 border-2 border-dashed border-border rounded-lg">
                  <Video className="w-6 h-6 text-muted-foreground" />
                  <span className="text-sm mt-1 text-muted-foreground">{tr('Live (Soon)')}</span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Post Category, Exam Result, Caption, etc. remain the same */}
        {/* G2: post into one of your study groups (members only), group-only or with the public chip */}
        {groups.length > 0 && (
          <Card className="bg-card border-border">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-card-foreground">
                <Users className="w-5 h-5 text-primary" />
                {tr('Post to')}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Select value={groupSlug || '__public'} onValueChange={(value) => setGroupSlug(value === '__public' ? '' : value)}>
                <SelectTrigger className="border-border bg-input-background text-foreground" aria-label={tr('Post to')}>
                  <SelectValue placeholder={tr('Everyone')} />
                </SelectTrigger>
                <SelectContent className="bg-card border-border">
                  <SelectItem value="__public" className="text-card-foreground">{tr('Everyone (public post)')}</SelectItem>
                  {groups.map((g) => (
                    <SelectItem key={g.slug} value={g.slug} className="text-card-foreground">
                      {tr('Study group: {name}', { name: g.name })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {groupSlug && (
                <div className="flex items-start justify-between gap-3 rounded-xl border border-border bg-background/50 p-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{tr('Only group members can see this')}</div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {groupOnly
                        ? tr('Your group sees it on the group page; it shows in no feed, profile or search.')
                        : tr('Everyone sees it, tagged with the group name, so classmates can find you.')}
                    </p>
                  </div>
                  <Switch checked={groupOnly} onCheckedChange={setGroupOnly} aria-label={tr('Only group members can see this')} />
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Post Category */}
        <Card className="bg-card border-border">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-card-foreground">
              <BookOpen className="w-5 h-5 text-primary" />
              {tr('Post Category')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Select value={postCategory} onValueChange={(value) => setPostCategory(value as PostCategory)}>
              <SelectTrigger className="border-border bg-input-background text-foreground">
                <SelectValue placeholder={tr('Select category')} />
              </SelectTrigger>
              <SelectContent className="bg-card border-border">
                {postCategories.map((category) => (
                  <SelectItem key={category.value} value={category.value} className="text-card-foreground">
                    {category.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardContent>
        </Card>

        {/* Exam Result Input (only for exam_result category) */}
        {postCategory === "exam_result" && (
          <Card className="bg-gradient-to-r from-accent/20 to-primary/20 border-accent/30">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-card-foreground">
                <GraduationCap className="w-5 h-5 text-accent" />
                {tr('Exam Details')}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Input
                  placeholder={tr('Subject')}
                  value={examData.subject}
                  onChange={(e) => setExamData(prev => ({ ...prev, subject: e.target.value }))}
                  className="border-border bg-input-background text-foreground placeholder:text-muted-foreground"
                />
                <Input
                  placeholder={tr('Grade/Score')}
                  value={examData.grade}
                  onChange={(e) => setExamData(prev => ({ ...prev, grade: e.target.value }))}
                  className="border-border bg-input-background text-foreground placeholder:text-muted-foreground"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Input
                  placeholder={tr('Your Score')}
                  type="number"
                  value={examData.score}
                  onChange={(e) => setExamData(prev => ({ ...prev, score: e.target.value }))}
                  className="border-border bg-input-background text-foreground placeholder:text-muted-foreground"
                />
                <Input
                  placeholder={tr('Total Marks')}
                  type="number"
                  value={examData.totalMarks}
                  onChange={(e) => setExamData(prev => ({ ...prev, totalMarks: e.target.value }))}
                  className="border-border bg-input-background text-foreground placeholder:text-muted-foreground"
                />
              </div>
              {examData.score && examData.totalMarks && (
                <div className="text-center p-3 bg-primary/10 rounded-lg">
                  <div className="text-lg font-bold text-primary">
                    {((parseFloat(examData.score) / parseFloat(examData.totalMarks)) * 100).toFixed(1)}%
                  </div>
                  <div className="text-sm text-muted-foreground">{tr('Score Percentage')}</div>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Caption */}
        <Card className="bg-card border-border">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-card-foreground">
              <Sparkles className="w-5 h-5 text-accent" />
              {tr('Caption')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Textarea
              placeholder={
                postCategory === "exam_result" ? "Share your exam experience! How did you prepare? ✨" :
                postCategory === "achievement" ? "Tell us about your achievement! 🏆" :
                postCategory === "study_group" ? "Looking for study partners? Share your study plans! 📚" :
                tr('What\'s on your mind? ✨')
              }
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              className="min-h-24 border-border bg-input-background text-foreground placeholder:text-muted-foreground resize-none"
            />
            {/\$[^$\s]|\\[([]/.test(caption) && (
              <div className="mt-2 rounded-lg border border-border bg-secondary/40 p-2 text-sm">
                <p className="mb-1 text-xs text-muted-foreground">{tr('Preview')}</p>
                <RichCaption text={caption} />
              </div>
            )}
            <div className="mt-2 flex justify-between gap-2 text-sm text-muted-foreground">
              <span className="text-xs">{tr('Maths: wrap LaTeX in $…$ or $$…$$')}</span>
              <span>{caption.length}/2200</span>
            </div>
          </CardContent>
        </Card>

        {/* Hashtags */}
        <Card className="bg-card border-border">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-card-foreground">
              <Hash className="w-5 h-5 text-primary" />
              {tr('Hashtags')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input
              placeholder={tr('#hashtags #separated #by #spaces')}
              value={hashtags}
              onChange={(e) => setHashtags(e.target.value)}
              className="border-border bg-input-background text-foreground placeholder:text-muted-foreground"
            />
            <div>
              <p className="text-sm text-muted-foreground mb-2">Trending:</p>
              <div className="flex flex-wrap gap-2">
                {trendingHashtags.map((tag, index) => (
                  <Button
                    key={index}
                    variant="outline"
                    size="sm"
                    onClick={() => setHashtags(prev => prev ? `${prev} ${tag}` : tag)}
                    className="text-xs border-primary/30 text-primary hover:bg-primary/10"
                  >
                    {tag}
                  </Button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Highlight Toggle */}
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Star className="w-4 h-4 text-accent" />
                <div>
                  <Label htmlFor="highlight-toggle" className="font-medium text-card-foreground">
                    {tr('Highlight this post')}
                  </Label>
                  <p className="text-sm text-muted-foreground">
                    {postCategory === "achievement" || postCategory === "exam_result" 
                      ? tr('Showcase your academic success!') 
                      : tr('Make this post stand out in your profile')}
                  </p>
                </div>
              </div>
              <Switch
                id="highlight-toggle"
                checked={isHighlighted}
                onCheckedChange={setIsHighlighted}
              />
            </div>
          </CardContent>
        </Card>

        {/* Location & Privacy */}
        <div className="grid grid-cols-1 gap-4">
          <Card className="bg-card border-border">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-2">
                <MapPin className="w-4 h-4 text-primary" />
                <span className="font-medium text-card-foreground">{tr('Add Location')}</span>
              </div>
              <Input
                placeholder={
                  postCategory === "study_group" ? "Study location (Library, Cafe, etc.)" :
                  postCategory === "exam_result" ? "Exam center or school name" :
                  tr('Where was this taken?')
                }
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="border-border bg-input-background text-foreground placeholder:text-muted-foreground"
              />
            </CardContent>
          </Card>

          <Card className="bg-card border-border">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-2">
                <Users className="w-4 h-4 text-primary" />
                <span className="font-medium text-card-foreground">{tr('Privacy')}</span>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" className="border-primary/30 text-primary bg-primary/10">
                  {tr('🌍 Public')}
                </Button>
                <Button variant="outline" size="sm" className="border-border text-muted-foreground">
                  {tr('👥 Study Circle')}
                </Button>
                <Button variant="outline" size="sm" className="border-border text-muted-foreground">
                  {tr('🔒 Private')}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Post Button */}
        <Button 
          onClick={handleShare}
          className="w-full bg-gradient-to-r from-primary to-accent hover:from-primary/90 hover:to-accent/90 text-primary-foreground"
          disabled={previews.length === 0 || !caption.trim() || isUploading}
        >
          {isUploading ? (
            <>
              <div className="w-4 h-4 mr-2 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent" />
              {status || tr('Sharing...')}
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4 mr-2" />
              {postCategory === "exam_result" ? 'Share Your Results! 🎉' :
               postCategory === "achievement" ? 'Share Your Achievement! 🏆' :
               postCategory === "study_group" ? tr('Find Study Buddies! 📚') :
               tr('Share Your Moment ✨')}
            </>
          )}
        </Button>
      </div>
    </div>
  );
}

export { UploadPost };
