import Cookies from 'js-cookie';

import { fetchWithHandling, handleResponse } from './handle-response';
import { tr } from '../lib/tr';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000";

// Development mode flag - set to false when real API is available
const USE_MOCK_API = false;

// You can change this to false to try connecting to the real API
// or add logic to detect if the API is available

// Auth types
export interface LoginCredentials {
  username: string;
  password: string;
}

export interface RegisterData {
  fullname: string;
  username: string;
  bio: string;
  email: string;
  password: string;
  date_of_birth: string;
}

export interface User {
  user_id: number;
  username: string;
  fullname: string;
  bio: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  refresh_token?: string;
  expires_in?: number;
  user: User;
}

export interface EmailLinkResult extends Partial<AuthResponse> {
  created?: boolean;
  next?: 'password' | null;
  reset_token?: string;
  changed_email?: string;
}

export interface RegisterResponse {
  user_id: number;
  username: string;
  fullname: string;
  bio: string;
}

// Post types
export interface MediaUrl {
  url: string;
  media_type: 'image' | 'video';
}

export interface PostMediaUrl {
  post_id: string;
  url: string;
  media_type?: 'image' | 'video';
}

export interface CreatePostData {
  media_urls: MediaUrl[];
  highlighted_by_author: boolean;
  caption: string;
  post_category: string;
  /** G2: the study group this post was written in (a slug). Members only. */
  group_slug?: string;
  /** G2: "group" = members only, "public" = everyone (with an "in {group}" chip). Default "public". */
  audience?: 'public' | 'group';
}

export interface Post {
  post_id: string;
  caption: string;
  post_category: string;
  datetime_posted: string;
  author_user_id: number;
  highlighted_by_author: boolean;
  is_liked: boolean;
  media_urls: PostMediaUrl[];
  author: string;
  author_avatar_url?: string | null;
  /** G2: "group" means members of `group_slug` only; public posts written in a group carry the chip. */
  audience?: 'public' | 'group';
  group_slug?: string | null;
  group_name?: string | null;
}

// Exam types
export interface ExamData {
  exam_title: string;
  exam_json_str: string;
}

export interface Exam {
  exam_id: string;
  exam_title: string;
  exam_json_str?: string;
  datetime_uploaded?: string;
}

// Comment and Like types
export interface Comment {
  comment_id: number;
  post_id: string;
  content: string;
  author_user_id: number;
  datetime_commented: string;
  author?: string;
  author_avatar_url?: string | null;
}

export interface Like {
  post_id: string;
  liker_user_id: number;
  liker_username?: string;
  datetime_liked: string;
}

// User Profile types
export interface UserProfile {
  user_id: number;
  fullname: string;
  username: string;
  bio: string;
  posts_count: number;
  followers_count: number;
  following_count: number;
  they_follow_you: number;
  you_follow_them: number;
  avatar_url?: string | null;
  /** daily exam streak (freezes counted) */
  streak?: number;
  /** the viewer blocked this account (server #121) */
  blocked_by_you?: boolean;
}

export type ReportKind = 'post' | 'comment' | 'user';

/** A row of GET /me/blocks. */
export interface BlockedUser {
  username: string;
  fullname: string;
  avatar_url?: string | null;
  blocked_at: string;
}

/** A row of GET /users/{u}/followers|following/{page}. */
export interface FollowUser {
  user_id: number;
  username: string;
  fullname: string;
  bio: string | null;
  avatar_url: string | null;
  you_follow_them: number;
  is_you: boolean;
}

// Follow Request types
export interface FollowRequest {
  request_id: number;
  requester_user_id: number;
  requested_user_id: number;
  datetime_requested: string;
  status: string;
  requester_username: string;
  requester_avatar_url?: string | null;
}

/** A row of GET /users/search. */
export interface UserSearchResult {
  user_id: number;
  username: string;
  fullname: string;
  bio: string | null;
  avatar_url: string | null;
}

export interface MediaUploadResponse {
  object_key: string;
  presigned_url: string;
  bytes?: number;
  media_type?: 'image' | 'video';
}

/** Everything here is counted from the database by GET /me/stats. */
export interface MyStats {
  posts: number; posts_this_week: number;
  achievements: number; achievements_this_month: number;
  study_groups: number; study_groups_this_month: number;
  followers: number; following: number;
  exams_taken: number; exams_this_week: number;
  avg_accuracy: number | null; best_score_pct: number | null;
  favorite_equations: number;
}
export interface TrendingTag { tag: string; posts: number }

/** Upload refused for size; the paywall has been opened if upgrading would help. */
/** GET /me: the account's email and whether it's confirmed (posting and the AI tutor need it). */
export interface MyParentConsent {
  needed: boolean; status?: 'none' | 'pending' | 'approved' | 'declined' | 'withdrawn' | 'not_parent' | 'expired' | 'failed' | 'replaced';
  verified?: boolean; parent_email?: string | null; asked_at?: string | null; required_from?: string;
}
export interface ParentConsentView {
  username: string; status: 'pending' | 'approved' | 'declined' | 'withdrawn' | 'not_parent'; verified: boolean;
  decided_at?: string | null; notice: { version: string; keep: string[]; why: string[]; never: string[] };
}

export interface Me {
  user_id: number;
  username: string;
  email: string;
  fullname?: string;
  bio?: string | null;
  email_verified: boolean;
  verification_required?: boolean;
  avatar_url?: string | null;
  needs_birth_date?: boolean;
  /** Off for under-18 accounts, or until the birth date is known (server src/repository/minors.py). */
  social?: { enabled: boolean; reason: 'under_18' | 'age_needed' | null };
}

export class UploadTooLargeError extends Error {}

// API service class
export class OutstagramAPI {
  public static getAuthToken(): string | undefined {
    return Cookies.get('outstagram_token');
  }

  // Sessions: a 30-minute access token (cookie) + a rotating 60-day refresh token (localStorage).
  // fetchWithHandling refreshes shortly before expiry and once more after a 401, so the user stays signed in.
  private static REFRESH_KEY = 'outstagram_refresh';
  private static NEXT_KEY = 'outstagram_login_next';
  private static refreshing: Promise<boolean> | null = null;

  /** Where to go after signing in (e.g. back to a study-group invite); survives the Google redirect. */
  static rememberLoginNext(): void {
    const next = new URLSearchParams(window.location.search).get('next');
    if (next && next.startsWith('/') && !next.startsWith('//')) sessionStorage.setItem(this.NEXT_KEY, next);
    else sessionStorage.removeItem(this.NEXT_KEY);
  }

  static takeLoginNext(): string | null {
    const next = sessionStorage.getItem(this.NEXT_KEY);
    sessionStorage.removeItem(this.NEXT_KEY);
    return next && next.startsWith('/') && !next.startsWith('//') ? next : null;
  }

  /** Accepts a token string or a sign-in response (which also carries the refresh token). */
  private static setAuthToken(tokenOrSession: string | Partial<AuthResponse>): void {
    const s = typeof tokenOrSession === 'string' ? { access_token: tokenOrSession } : tokenOrSession;
    if (!s.access_token) return;
    Cookies.set('outstagram_token', s.access_token, { expires: 60, secure: true, sameSite: 'strict' });
    if (s.refresh_token) localStorage.setItem(this.REFRESH_KEY, s.refresh_token);
  }

  public static removeAuthToken(): void {
    Cookies.remove('outstagram_token');
    localStorage.removeItem(this.REFRESH_KEY);
  }

  public static hasRefreshToken(): boolean {
    return !!localStorage.getItem(this.REFRESH_KEY);
  }

  /** Seconds until the access token expires (JWT `exp`); null when unknown. */
  public static accessTokenTtl(): number | null {
    const t = this.getAuthToken();
    if (!t) return null;
    try {
      const b64 = t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const exp = JSON.parse(atob(b64)).exp;
      return typeof exp === 'number' ? exp - Date.now() / 1000 : null;
    } catch { return null; }
  }

  /** Swap the refresh token for a new pair. One request at a time across tabs (rotation revokes the old
   * token, and re-using it signs every tab out). True when a usable access token is in place afterwards. */
  public static refreshSession(): Promise<boolean> {
    if (this.refreshing) return this.refreshing;
    const startedWith = localStorage.getItem(this.REFRESH_KEY);
    if (!startedWith) return Promise.resolve(false);
    const run = async (): Promise<boolean> => {
      const current = localStorage.getItem(this.REFRESH_KEY);
      if (!current) return false;
      // Another tab rotated it while we waited for the lock: its new access token is in the shared cookie.
      if (current !== startedWith) return (this.accessTokenTtl() ?? 0) > 30;
      try {
        const r = await fetch(`${API_BASE_URL}/auth/refresh`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh_token: current }),
        });
        if (!r.ok) {
          // 401 = expired/revoked: sign out. Network or 5xx: keep the token and try again later.
          if (r.status === 401 || r.status === 403) localStorage.removeItem(this.REFRESH_KEY);
          return false;
        }
        const data = (await r.json()) as AuthResponse;
        this.setAuthToken(data);
        if (data.user) {
          try {
            const prev = JSON.parse(localStorage.getItem('outstagram_user') ?? 'null');
            if (prev) localStorage.setItem('outstagram_user', JSON.stringify({ ...prev, ...data.user }));
          } catch { /* keep the stored user */ }
        }
        return true;
      } catch {
        return false;
      }
    };
    const locks = (navigator as Navigator & { locks?: LockManager }).locks;
    const p: Promise<boolean> = (locks ? (locks.request('outstagram-refresh', run) as unknown as Promise<boolean>) : run())
      .finally(() => { this.refreshing = null; });
    this.refreshing = p;
    return p;
  }

  /** Sign out this device on the server too (revokes the refresh token), then forget the tokens. */
  public static async logout(): Promise<void> {
    const rt = localStorage.getItem(this.REFRESH_KEY);
    this.removeAuthToken();
    if (rt) {
      try {
        await fetch(`${API_BASE_URL}/auth/logout`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: rt }),
        });
      } catch { /* offline: the token expires on its own */ }
    }
  }

  public static getAuthHeaders(): HeadersInit {
    const token = this.getAuthToken();
    return {
      'Content-Type': 'application/json',
      ...(token && { 'Authorization': `Bearer ${token}` }),
    };
  }

  // Mock data generators
  private static getMockUser(): User {
    return {
      user_id: 1,
      username: 'student_demo',
      fullname: 'Demo Student',
      bio: 'Passionate about learning and sharing knowledge! 🎓📚'
    };
  }

  private static getMockPosts(): Post[] {
    return [
      {
        post_id: 'mock-1',
        author: 'maya_student',
        author_user_id: 2,
        caption: 'Just aced my calculus exam! 📊 Score: 95/100 (95.0%) - Grade: A 🎉 All those late night study sessions paid off! Ready for the next challenge 💪 #StudyLife #ExamResult #MathIsLife',
        post_category: 'exam_result',
        datetime_posted: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
        highlighted_by_author: true,
        is_liked: false,
        media_urls: [{
          post_id: 'mock-1',
          url: 'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxzdHVkZW50JTIwc3R1ZHlpbmd8ZW58MXx8fHwxNzU4NjEyMzYwfDA&ixlib=rb-4.1.0&q=80&w=1080'
        }]
      },
      {
        post_id: 'mock-2',
        author: 'alex_achiever',
        author_user_id: 3,
        caption: 'Won first place in the university coding competition! 🏆 Three months of preparation and countless debugging sessions, but totally worth it! Thanks to my amazing study group for the support 👥 #Achievement #Coding #TeamWork',
        post_category: 'achievement',
        datetime_posted: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(),
        highlighted_by_author: true,
        is_liked: true,
        media_urls: [{
          post_id: 'mock-2',
          url: 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxjb2Rpbmcgd2luJTIwdHJvcGh5fGVufDF8fHx8MTc1ODYxMjM2MHww&ixlib=rb-4.1.0&q=80&w=1080'
        }]
      },
      {
        post_id: 'mock-3',
        author: 'study_buddy',
        author_user_id: 4,
        caption: 'Starting a new study group for Data Structures & Algorithms! 📚 We meet every Tuesday and Thursday at 7 PM in the library. Looking for 3-4 more dedicated students. DM me if interested! #StudyGroup #DSA #LetsLearnTogether',
        post_category: 'study_group',
        datetime_posted: new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString(),
        highlighted_by_author: false,
        is_liked: false,
        media_urls: [{
          post_id: 'mock-3',
          url: 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxzdHVkeSUyMGdyb3VwfGVufDF8fHx8MTc1ODYxMjM2MHww&ixlib=rb-4.1.0&q=80&w=1080'
        }]
      },
      {
        post_id: 'mock-4',
        author: 'project_master',
        author_user_id: 5,
        caption: 'Finally completed my machine learning project! 🤖 Built a sentiment analysis model with 89% accuracy. The dataset preprocessing was the hardest part, but learned so much about data cleaning and feature engineering! #MachineLearning #Project #DataScience',
        post_category: 'project',
        datetime_posted: new Date(Date.now() - 8 * 60 * 60 * 1000).toISOString(),
        highlighted_by_author: false,
        is_liked: true,
        media_urls: [{
          post_id: 'mock-4',
          url: 'https://images.unsplash.com/photo-1555949963-aa79dcee981c?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxtYWNoaW5lJTIwbGVhcm5pbmd8ZW58MXx8fHwxNzU4NjEyMzYwfDA&ixlib=rb-4.1.0&q=80&w=1080'
        }]
      }
    ];
  }

  // Helper method to simulate API delay
  private static async delay(ms: number = 500): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // Authentication
  static async login(credentials: LoginCredentials): Promise<AuthResponse | null> {
    if (USE_MOCK_API) {
      await this.delay();
      
      // Mock login validation
      if (credentials.username && credentials.password) {
        const mockUser = this.getMockUser();
        const mockResponse: AuthResponse = {
          access_token: 'mock-token-' + Date.now(),
          token_type: 'bearer',
          user: mockUser
        };
        
        this.setAuthToken(mockResponse);
        return mockResponse;
      } else {
        throw new Error(tr('Invalid credentials'));
      }
    }

    const formData = new URLSearchParams();
    formData.append('username', credentials.username);
    formData.append('password', credentials.password);

    const response = await fetchWithHandling(`${API_BASE_URL}/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: formData,
    });

    const data = await handleResponse<AuthResponse>(response);
    if (data) {
      this.setAuthToken(data);
    }
    return data;
  }

  // ---- Social sign-in (Google via Supabase Auth, PKCE). The backend says which providers are on. ----
  private static PKCE_KEY = 'outstagram_pkce_verifier';

  static async getAuthProviders(): Promise<{ supabase_url: string | null; providers: string[] }> {
    try {
      const r = await fetch(`${API_BASE_URL}/auth/providers`);
      if (r.ok) return await r.json();
    } catch { /* older backend or offline: no social buttons */ }
    return { supabase_url: null, providers: [] };
  }

  static async startSocialLogin(supabaseUrl: string, provider: string): Promise<void> {
    this.rememberLoginNext();
    const b64url = (bytes: Uint8Array) =>
      btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
    sessionStorage.setItem(this.PKCE_KEY, verifier);
    const params = new URLSearchParams({
      provider,
      redirect_to: window.location.origin + window.location.pathname,
      code_challenge: challenge,
      code_challenge_method: 's256',
    });
    window.location.assign(`${supabaseUrl}/auth/v1/authorize?${params}`);
  }

  /** On return from the provider: exchanges ?code= for an outsie session. Null when this isn't a callback. */
  static async completeSocialLogin(): Promise<AuthResponse | null> {
    const url = new URL(window.location.href);
    const code = url.searchParams.get('code');
    const providerError = url.searchParams.get('error_description') || url.searchParams.get('error');
    const verifier = sessionStorage.getItem(this.PKCE_KEY);
    if (!code && !providerError) return null;
    // Strip the OAuth params so a refresh doesn't replay them
    for (const k of ['code', 'error', 'error_code', 'error_description', 'state']) url.searchParams.delete(k);
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    sessionStorage.removeItem(this.PKCE_KEY);
    if (providerError) throw new Error(providerError);
    if (!verifier) throw new Error(tr('Sign-in session expired, please try again'));
    const r = await fetch(`${API_BASE_URL}/auth/supabase`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
    });
    if (!r.ok) {
      let detail = tr('Sign-in failed, please try again');
      try { const j = await r.json(); if (typeof j.detail === 'string') detail = j.detail; } catch { /* not JSON */ }
      throw new Error(detail);
    }
    const data = (await r.json()) as AuthResponse;
    this.setAuthToken(data);
    return data;
  }

  // ---- Emailed 6-digit codes: sign in, forgot password, confirm email (outsie asks Supabase to send them) ----

  private static async json<T>(path: string, body: unknown, auth = false): Promise<T | null> {
    const r = await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST',
      headers: auth ? this.getAuthHeaders() : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!r.ok) {
      let detail = tr('Request failed ({p0})', { p0: r.status });
      try {
        const j = await r.json();
        detail = typeof j.detail === 'string' ? j.detail : (j.detail?.message ?? (Array.isArray(j.detail) ? j.detail[0]?.msg : detail));
      } catch { /* not JSON */ }
      throw new Error(detail);
    }
    return r.status === 204 ? null : ((await r.json()) as T);
  }

  static async emailCodeStart(email: string): Promise<void> {
    await this.json('/auth/email/start', { email: email.trim().toLowerCase() });
  }

  static async emailCodeSignIn(email: string, code: string): Promise<AuthResponse> {
    const data = (await this.json<AuthResponse>('/auth/email/verify', { email: email.trim().toLowerCase(), code }))!;
    this.setAuthToken(data);
    return data;
  }

  /** Magic link from the code email: signs in (a forgot-password link also returns reset_token), or for a
   * change-email link, changes that account's email without signing in. */
  static async emailLinkSignIn(link: { token_hash?: string; access_token?: string }): Promise<EmailLinkResult> {
    const data = (await this.json<EmailLinkResult>('/auth/email/link', link))!;
    if (data.access_token) this.setAuthToken(data);
    return data;
  }

  static async resetPasswordWithLink(resetToken: string, newPassword: string): Promise<AuthResponse> {
    const data = (await this.json<AuthResponse>('/auth/password/reset-link', { reset_token: resetToken, new_password: newPassword }))!;
    this.setAuthToken(data);
    return data;
  }

  static async forgotPassword(email: string): Promise<void> {
    await this.json('/auth/password/forgot', { email: email.trim().toLowerCase() });
  }

  static async resetPassword(email: string, code: string, newPassword: string): Promise<AuthResponse> {
    const data = (await this.json<AuthResponse>('/auth/password/reset', {
      email: email.trim().toLowerCase(), code, new_password: newPassword,
    }))!;
    this.setAuthToken(data);
    return data;
  }

  static async getMe(): Promise<Me> {
    const r = await fetchWithHandling(`${API_BASE_URL}/me`, { headers: this.getAuthHeaders() });
    return (await handleResponse<Me>(r))!;
  }

  /** Under 18: whether a parent was asked, and their answer. */
  static async myParentConsent(): Promise<MyParentConsent> {
    const r = await fetchWithHandling(`${API_BASE_URL}/me/parent-consent`, { headers: this.getAuthHeaders() });
    return (await handleResponse<MyParentConsent>(r))!;
  }

  static async askParent(email: string): Promise<MyParentConsent> {
    const r = await fetchWithHandling(`${API_BASE_URL}/me/parent-consent`, {
      method: 'POST', headers: { ...this.getAuthHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ parent_email: email }),
    });
    return (await handleResponse<MyParentConsent>(r))!;
  }

  /** The parent's page: no action = read it, else the parent's answer. No sign-in; the token is the key. */
  static async parentConsent(token: string, action?: string, adult = false): Promise<ParentConsentView> {
    const r = await fetchWithHandling(`${API_BASE_URL}/parent-consent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, action, adult }),
    });
    return (await handleResponse<ParentConsentView>(r))!;
  }

  /** Answers needs_birth_date (once; later changes go through support). */
  static async setBirthDate(date: string): Promise<Me> {
    const r = await fetchWithHandling(`${API_BASE_URL}/me/birth-date`, {
      method: 'PUT', headers: { ...this.getAuthHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ date_of_birth: date }),
    });
    return (await handleResponse<Me>(r))!;
  }

  /** Profile photo: the server crops it to a 512 px square. Needs a confirmed email. */
  static async setAvatar(file: File): Promise<string | null> {
    const form = new FormData();
    form.append('file', file);
    const token = Cookies.get('outstagram_token');
    const r = await fetchWithHandling(`${API_BASE_URL}/me/avatar`, {
      method: 'PUT', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form,
    });
    return (await handleResponse<{ avatar_url: string | null }>(r))?.avatar_url ?? null;
  }

  /** Everything stored about the signed-in user, as a JSON file. */
  static async exportMyData(): Promise<Blob> {
    const r = await fetchWithHandling(`${API_BASE_URL}/me/export`, { headers: this.getAuthHeaders() });
    if (!r.ok) { await handleResponse(r); throw new Error(tr('Could not export your data')); }
    return r.blob();
  }

  /** Permanently deletes the account and everything in it. */
  static async deleteMyAccount(confirmUsername: string): Promise<void> {
    const r = await fetchWithHandling(`${API_BASE_URL}/me/delete`, {
      method: 'POST', headers: this.getAuthHeaders(), body: JSON.stringify({ confirm_username: confirmUsername.trim() }),
    });
    await handleResponse(r);
  }

  static async removeAvatar(): Promise<void> {
    const r = await fetchWithHandling(`${API_BASE_URL}/me/avatar`, { method: 'DELETE', headers: this.getAuthHeaders() });
    await handleResponse(r);
  }

  static async sendVerifyCode(): Promise<void> {
    const r = await fetchWithHandling(`${API_BASE_URL}/me/email/verify/start`, { method: 'POST', headers: this.getAuthHeaders() });
    await handleResponse(r);
  }

  static async verifyEmail(code: string): Promise<Me> {
    const r = await fetchWithHandling(`${API_BASE_URL}/me/email/verify`, {
      method: 'POST', headers: this.getAuthHeaders(), body: JSON.stringify({ code }),
    });
    return (await handleResponse<Me>(r))!;
  }

  static async register(userData: RegisterData): Promise<RegisterResponse | null> {
    if (USE_MOCK_API) {
      await this.delay();
      
      return {
        user_id: Math.floor(Math.random() * 1000) + 1,
        username: userData.username,
        fullname: userData.fullname,
        bio: userData.bio
      };
    }

    const response = await fetchWithHandling(`${API_BASE_URL}/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(userData),
    });

    return handleResponse<RegisterResponse>(response);
  }

  // Posts
  static async createPost(postData: CreatePostData): Promise<Post | null> {
    if (USE_MOCK_API) {
      await this.delay();
      
      const newPost: Post = {
        post_id: 'new-post-' + Date.now(),
        author: 'student_demo',
        author_user_id: 1,
        caption: postData.caption,
        post_category: postData.post_category,
        datetime_posted: new Date().toISOString(),
        highlighted_by_author: postData.highlighted_by_author,
        is_liked: false,
        media_urls: postData.media_urls.map(media => ({
          post_id: 'new-post-' + Date.now(),
          url: media.url
        }))
      };
      
      return newPost;
    }

    const response = await fetchWithHandling(`${API_BASE_URL}/posts`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify(postData),
    });
    // post limit (402) / videos on Free (403): open the upgrade sheet
    const { paywallFrom } = await import('../features/billing/billing');
    const pw = await paywallFrom(response);
    if (pw) throw new UploadTooLargeError(pw.message || tr('Upgrade needed'));

    return handleResponse<Post>(response);
  }

  static async uploadImages(files: File[]): Promise<MediaUrl[] | null> {
    if (USE_MOCK_API) {
      await this.delay(1000); // Simulate longer upload time
      
      // Return mock URLs for uploaded files
      return files.map((file, index) => {
          const isVideo = file.type.startsWith('video');
          return {
              url: `https://images.unsplash.com/photo-1434030216411-0b793f4b4173?mock=${index}`,
              media_type: isVideo ? 'video' : 'image'
          }
      });
    }

    if (files.length === 0) {
        return [];
    }

    const formData = new FormData();
    const token = this.getAuthToken();
    const headers = {
        'Accept': 'application/json',
        ...(token && { 'Authorization': `Bearer ${token}` }),
    };

    const getMediaType = (fileName: string): 'image' | 'video' => {
        const extension = fileName.split('.').pop()?.toLowerCase();
        if (extension && ['mp4', 'mov', 'avi', 'webm'].includes(extension)) {
            return 'video';
        }
        return 'image';
    };

    const tooLarge = async (response: Response) => {
        if (response.status !== 413) return;
        const { paywallFrom } = await import('../features/billing/billing');
        const d = await paywallFrom(response);
        const body = d ?? (await response.json().catch(() => ({})))?.detail;
        throw new UploadTooLargeError(body?.message || tr('File too large'));
    };

    // One file per request: a post's photos together can pass Cloud Run's 32 MB request cap (20 MB each on Contributor).
    if (files.length > 1) {
        const out: MediaUrl[] = [];
        for (const f of files) {
            const one = await this.uploadImages([f]);
            if (!one) return null;
            out.push(...one);
        }
        return out;
    }
    if (files.length === 1) {
        formData.append('file', files[0]);
        const response = await fetchWithHandling(`${API_BASE_URL}/media-upload`, {
            method: 'POST',
            headers,
            body: formData,
        });
        await tooLarge(response);

        const result = await handleResponse<MediaUploadResponse>(response);
        if (!result) return null;
        return [{
            url: result.presigned_url,
            media_type: result.media_type ?? getMediaType(result.object_key),
        }];
    } else {
        files.forEach(file => {
            formData.append('files', file);
        });

        const response = await fetchWithHandling(`${API_BASE_URL}/media-upload/bulk`, {
            method: 'POST',
            headers,
            body: formData,
        });
        await tooLarge(response);

        const results = await handleResponse<MediaUploadResponse[]>(response);
        if (!results) return null;
        return results.map(result => ({
            url: result.presigned_url,
            media_type: result.media_type ?? getMediaType(result.object_key),
        }));
    }
  }

  static async getFeed(page: number = 1, category?: string): Promise<Post[] | null> {
    if (USE_MOCK_API) {
      await this.delay();
      
      let posts = this.getMockPosts();
      
      // Filter by category if provided
      if (category && category !== '') {
        posts = posts.filter(post => post.post_category === category);
      }
      
      return posts;
    }

    const params = new URLSearchParams({ page: page.toString() });
    if (category) {
      params.append('category', category);
    }

    const response = await fetchWithHandling(`${API_BASE_URL}/feed?${params}`, {
      headers: this.getAuthHeaders(),
    });

    return handleResponse<Post[]>(response);
  }

  /** Report a post, comment or account to the admins (the admin review queue). `id` is the username for users. */
  static async report(kind: ReportKind, id: string, reason: string, note?: string): Promise<void> {
    const path = kind === 'post' ? `/posts/${encodeURIComponent(id)}/report`
      : kind === 'comment' ? `/comments/${encodeURIComponent(id)}/report` : `/users/${encodeURIComponent(id)}/report`;
    const response = await fetchWithHandling(`${API_BASE_URL}${path}`, {
      method: 'POST', headers: this.getAuthHeaders(), body: JSON.stringify({ reason, note }),
    });
    await handleResponse<unknown>(response);
  }

  /** Block: you stop seeing each other; any follow between you ends. Fires `userblocked` so lists drop them. */
  static async blockUser(username: string): Promise<void> {
    const response = await fetchWithHandling(`${API_BASE_URL}/users/${encodeURIComponent(username)}/block`, {
      method: 'POST', headers: this.getAuthHeaders(),
    });
    await handleResponse<unknown>(response);
    window.dispatchEvent(new CustomEvent<string>('userblocked', { detail: username }));
  }

  static async unblockUser(username: string): Promise<void> {
    const response = await fetchWithHandling(`${API_BASE_URL}/users/${encodeURIComponent(username)}/block`, {
      method: 'DELETE', headers: this.getAuthHeaders(),
    });
    if (!response.ok) await handleResponse<unknown>(response);
  }

  static async myBlocks(): Promise<BlockedUser[]> {
    const response = await fetchWithHandling(`${API_BASE_URL}/me/blocks`, { headers: this.getAuthHeaders() });
    return (await handleResponse<BlockedUser[]>(response)) ?? [];
  }

  /** Report a post to the admins (it lands in the admin review queue). */
  static async reportPost(postId: string, reason: string, note?: string): Promise<void> {
    const response = await fetchWithHandling(`${API_BASE_URL}/posts/${encodeURIComponent(postId)}/report`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify({ reason, note }),
    });
    await handleResponse<unknown>(response);
  }

  static async likePost(postId: string): Promise<Like | null> {
    if (USE_MOCK_API) {
      await this.delay(200);
      
      return {
        post_id: postId,
        liker_user_id: 1,
        datetime_liked: new Date().toISOString()
      };
    }

    const response = await fetchWithHandling(`${API_BASE_URL}/posts/${postId}/like`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
    });

    return handleResponse<Like>(response);
  }

  static async unlikePost(postId: string): Promise<void | null> {
    if (USE_MOCK_API) {
      await this.delay(200);
      return;
    }

    const response = await fetchWithHandling(`${API_BASE_URL}/posts/${postId}/like`, {
      method: 'DELETE',
      headers: this.getAuthHeaders(),
    });

    return handleResponse(response);
  }

  static async commentOnPost(postId: string, content: string): Promise<Comment | null> {
    const response = await fetchWithHandling(`${API_BASE_URL}/posts/${postId}/comment`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify({ content }),
    });

    return handleResponse<Comment>(response);
  }

  static async getPostLikes(postId: string, page: number = 1): Promise<Like[] | null> {
    const response = await fetchWithHandling(`${API_BASE_URL}/posts/${postId}/likes/${page}`, {
      headers: this.getAuthHeaders(),
    });

    return handleResponse<Like[]>(response);
  }

  static async getPostComments(postId: string, page: number = 1): Promise<Comment[] | null> {
    const response = await fetchWithHandling(`${API_BASE_URL}/posts/${postId}/comments/${page}`, {
      headers: this.getAuthHeaders(),
    });

    return handleResponse<Comment[]>(response);
  }

  static async getPost(postId: string): Promise<Post | null> {
    const response = await fetchWithHandling(`${API_BASE_URL}/posts/${postId}`, {
      headers: this.getAuthHeaders(),
    });

    return handleResponse<Post>(response);
  }

  // Exams
  static async createExam(examData: ExamData): Promise<Exam | null> {
    const response = await fetchWithHandling(`${API_BASE_URL}/pariksha`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(examData),
    });

    return handleResponse<Exam>(response);
  }

  static async getExams(page: number = 1): Promise<Exam[] | null> {
    const response = await fetchWithHandling(`${API_BASE_URL}/pariksha?page=${page}`);

    return handleResponse<Exam[]>(response);
  }

  static async getExam(examId: string): Promise<Exam | null> {
    const response = await fetchWithHandling(`${API_BASE_URL}/pariksha/${examId}`);

    return handleResponse<Exam>(response);
  }

  static async getMyStats(): Promise<MyStats | null> {
    const response = await fetchWithHandling(`${API_BASE_URL}/me/stats`, { headers: this.getAuthHeaders() });
    return handleResponse<MyStats>(response);
  }

  static async getTrending(days = 30): Promise<TrendingTag[]> {
    const response = await fetchWithHandling(`${API_BASE_URL}/trending?days=${days}`, { headers: this.getAuthHeaders() });
    return (await handleResponse<TrendingTag[]>(response)) ?? [];
  }

  // Dashboard
  static async getDashboard(page: number = 1): Promise<Post[] | null> {
    if (USE_MOCK_API) {
      await this.delay();
      
      // Return user's own posts for dashboard
      return [
        {
          post_id: 'user-post-1',
          author: 'student_demo',
          author_user_id: 1,
          caption: 'Just shared my latest exam results! 📊 Really proud of this achievement 🎉 Calculus has been challenging but I pushed through!',
          post_category: 'exam_result',
          datetime_posted: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
          highlighted_by_author: true,
          is_liked: false,
          media_urls: [{
            post_id: 'user-post-1',
            url: 'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxzdHVkZW50JTIwc3R1ZHlpbmd8ZW58MXx8fHwxNzU4NjEyMzYwfDA&ixlib=rb-4.1.0&q=80&w=1080'
          }]
        }
      ];
    }

    const response = await fetchWithHandling(`${API_BASE_URL}/dashboard/${page}`, {
      headers: this.getAuthHeaders(),
    });

    return handleResponse<Post[]>(response);
  }

  // User operations
  static async followUser(username: string): Promise<{ message: string } | null> {
    const response = await fetchWithHandling(`${API_BASE_URL}/users/${username}/follow`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
    });

    return handleResponse<{ message: string }>(response);
  }

  static async getUserProfile(username: string): Promise<UserProfile | null> {
    const response = await fetchWithHandling(`${API_BASE_URL}/users/${username}`, {
      headers: this.getAuthHeaders(),
    });

    return handleResponse<UserProfile>(response);
  }

  /** Unfollow, or cancel a pending request. */
  static async unfollowUser(username: string): Promise<void> {
    const r = await fetchWithHandling(`${API_BASE_URL}/users/${encodeURIComponent(username)}/follow`, {
      method: 'DELETE', headers: this.getAuthHeaders(),
    });
    if (!r.ok && r.status !== 404) throw new Error((await r.json().catch(() => null))?.detail || tr('Could not unfollow'));
  }

  /** `which`: followers or following; 30 per page. */
  static async getFollowList(username: string, which: 'followers' | 'following', page = 1): Promise<FollowUser[]> {
    const r = await fetchWithHandling(`${API_BASE_URL}/users/${encodeURIComponent(username)}/${which}/${page}`, {
      headers: this.getAuthHeaders(),
    });
    return (await handleResponse<FollowUser[]>(r)) ?? [];
  }

  static async getUserPosts(username: string, page: number = 1): Promise<Post[] | null> {
    const response = await fetchWithHandling(`${API_BASE_URL}/users/${username}/posts/${page}`, {
      headers: this.getAuthHeaders(),
    });

    return handleResponse<Post[]>(response);
  }

  static async getFollowRequests(): Promise<FollowRequest[] | null> {
    const response = await fetchWithHandling(`${API_BASE_URL}/follow-requests`, {
      headers: this.getAuthHeaders(),
    });

    return handleResponse<FollowRequest[]>(response);
  }

  static async approveFollowRequest(requestId: number): Promise<{ user1_id: number; user2_id: number; being_followed: number; datetime_friended: string } | null> {
    const response = await fetchWithHandling(`${API_BASE_URL}/request-approve/${requestId}`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
    });

    return handleResponse<{ user1_id: number; user2_id: number; being_followed: number; datetime_friended: string }>(response);
  }

  /** Decline a follow request addressed to you (they can ask again later). */
  static async rejectFollowRequest(requestId: number): Promise<void> {
    const r = await fetchWithHandling(`${API_BASE_URL}/request-reject/${requestId}`, {
      method: 'POST', headers: this.getAuthHeaders(),
    });
    await handleResponse(r);
  }

  /** Edit your name (1–60) and/or bio (≤ 160; "" clears it). Returns the GET /me body. */
  static async updateProfile(changes: { fullname?: string; bio?: string }): Promise<Me> {
    const r = await fetchWithHandling(`${API_BASE_URL}/me`, {
      method: 'PUT', headers: this.getAuthHeaders(), body: JSON.stringify(changes),
    });
    return (await handleResponse<Me>(r))!;
  }

  /** Delete your own post with its comments, likes and files (DELETE /posts/{id}, author only). */
  static async deletePost(postId: string): Promise<void> {
    const r = await fetchWithHandling(`${API_BASE_URL}/posts/${encodeURIComponent(postId)}`, {
      method: 'DELETE', headers: this.getAuthHeaders(),
    });
    await handleResponse(r);
    window.dispatchEvent(new CustomEvent('postdeleted', { detail: postId }));
  }

  /** Delete a comment: allowed for its author and for the post's author. */
  static async deleteComment(postId: string, commentId: number): Promise<void> {
    const r = await fetchWithHandling(`${API_BASE_URL}/posts/${encodeURIComponent(postId)}/comments/${commentId}`, {
      method: 'DELETE', headers: this.getAuthHeaders(),
    });
    await handleResponse(r);
  }

  /** Username prefix or name substring; never includes yourself. */
  static async searchUsers(q: string, limit = 20): Promise<UserSearchResult[]> {
    const r = await fetchWithHandling(`${API_BASE_URL}/users/search?q=${encodeURIComponent(q)}&limit=${limit}`, {
      headers: this.getAuthHeaders(),
    });
    return (await handleResponse<UserSearchResult[]>(r)) ?? [];
  }

  // ---- Study groups G1 (outstagram_mobile/docs/study-groups.md; server: src/repository/groups.py) ----

  /** A group's public page data. No auth needed; `code` unlocks a private group's description;
   *  `ref` (a member's username from the invite link) counts one invite-link open per visitor per day. */
  static async getPublicGroup(slug: string, code?: string | null, ref?: string | null): Promise<PublicGroup> {
    const params = new URLSearchParams();
    if (code) params.set('code', code);
    if (ref) params.set('ref', ref);
    const q = params.toString() ? `?${params.toString()}` : '';
    const r = await fetchWithHandling(`${API_BASE_URL}/public/groups/${encodeURIComponent(slug)}${q}`);
    const g = await handleResponse<PublicGroup>(r);
    if (!g) throw new Error(tr('Group not found'));
    return g;
  }

  /** G5: invite-link growth for the group's owner/admins (brought, link opens, conversion per member). */
  static async groupGrowth(slug: string): Promise<GroupGrowth> {
    const r = await fetchWithHandling(`${API_BASE_URL}/groups/${encodeURIComponent(slug)}/growth`, {
      headers: this.getAuthHeaders(),
    });
    const g = await handleResponse<GroupGrowth>(r);
    if (!g) throw new Error(tr('Could not load invite stats'));
    return g;
  }

  /** G5: best public groups for Explore (public, 2+ members, not ones I'm in), best first. */
  static async discoverGroups(limit = 6): Promise<DiscoverGroup[]> {
    const r = await fetchWithHandling(`${API_BASE_URL}/explore/groups?limit=${limit}`, { headers: this.getAuthHeaders() });
    return (await handleResponse<DiscoverGroup[]>(r)) ?? [];
  }

  /** Join a group (POST /groups/{slug}/join). `ref` is the member whose invite link brought them in. */
  static async joinGroup(slug: string, opts?: { code?: string | null; ref?: string | null }): Promise<GroupDetail> {
    const r = await fetchWithHandling(`${API_BASE_URL}/groups/${encodeURIComponent(slug)}/join`, {
      method: 'POST', headers: this.getAuthHeaders(),
      body: JSON.stringify({ code: opts?.code ?? null, ref: opts?.ref ?? null }),
    });
    const d = await handleResponse<GroupDetail>(r);
    if (!d) throw new Error(tr('Could not join the group'));
    return d;
  }

  /** The group's member view (roster with purple streaks, invite code) if you are in it, else null
   *  (GET /groups/{slug}: 200 member, 403 not a member). */
  static async getMyGroup(slug: string): Promise<GroupDetail | null> {
    const r = await fetchWithHandling(`${API_BASE_URL}/groups/${encodeURIComponent(slug)}`, { headers: this.getAuthHeaders() });
    if (r.status === 403 || r.status === 404) return null;
    return handleResponse<GroupDetail>(r);
  }

  /** Start a study group (POST /groups; verified email needed). Returns the new group (with its slug). */
  static async createGroup(body: { name: string; description?: string; visibility: 'public' | 'private'; track?: string | null }): Promise<{ slug: string }> {
    const r = await fetchWithHandling(`${API_BASE_URL}/groups`, { method: 'POST', headers: this.getAuthHeaders(), body: JSON.stringify(body) });
    const g = await handleResponse<{ slug: string }>(r);
    if (!g) throw new Error(tr('Could not create the group'));
    return g;
  }

  /** The groups you are in (GET /groups/mine): the composer's "post to" picker. */
  static async myGroups(): Promise<GroupSummary[]> {
    const r = await fetchWithHandling(`${API_BASE_URL}/groups/mine`, { headers: this.getAuthHeaders() });
    return (await handleResponse<GroupSummary[]>(r)) ?? [];
  }

  /** A group's feed: every post written in it, newest first, members only (GET /groups/{slug}/posts). */
  static async groupPosts(slug: string, page = 1): Promise<Post[]> {
    const r = await fetchWithHandling(`${API_BASE_URL}/groups/${encodeURIComponent(slug)}/posts?page=${page}`, {
      headers: this.getAuthHeaders(),
    });
    return (await handleResponse<Post[]>(r)) ?? [];
  }

  /** G3: the accountability board — every member with today's status and purple streak (members only). */
  static async groupBoard(slug: string): Promise<GroupBoard> {
    const r = await fetchWithHandling(`${API_BASE_URL}/groups/${encodeURIComponent(slug)}/board`, {
      headers: this.getAuthHeaders(),
    });
    const b = await handleResponse<GroupBoard>(r);
    if (!b) throw new Error(tr('Could not load the board'));
    return b;
  }

  /** G3: nudge a member whose practice is still pending. True when it had already been sent today. */
  static async nudgeMember(slug: string, username: string): Promise<boolean> {
    const r = await fetchWithHandling(
      `${API_BASE_URL}/groups/${encodeURIComponent(slug)}/nudge/${encodeURIComponent(username)}`,
      { method: 'POST', headers: this.getAuthHeaders() },
    );
    const d = await handleResponse<{ ok: boolean; duplicate: boolean; recipient: string }>(r);
    return d?.duplicate === true;
  }

  /** G3: nudges sent to me in the last two days (the bell inbox). */
  static async myNudges(): Promise<GroupNudge[]> {
    const r = await fetchWithHandling(`${API_BASE_URL}/me/nudges`, { headers: this.getAuthHeaders() });
    return (await handleResponse<GroupNudge[]>(r)) ?? [];
  }

  /** G4: ask why about a member's missed purple day (creates an `asking` appeal). */
  static async askAppeal(slug: string, username: string, day: string): Promise<GroupAppeal> {
    const r = await fetchWithHandling(`${API_BASE_URL}/groups/${encodeURIComponent(slug)}/appeals`, {
      method: 'POST', headers: this.getAuthHeaders(), body: JSON.stringify({ username, day }),
    });
    const a = await handleResponse<GroupAppeal>(r);
    if (!a) throw new Error(tr('Could not ask why'));
    return a;
  }

  /** G4: the group's appeals (members only): active ones to explain / vote on, then recent outcomes. */
  static async groupAppeals(slug: string): Promise<GroupAppeal[]> {
    const r = await fetchWithHandling(`${API_BASE_URL}/groups/${encodeURIComponent(slug)}/appeals`, {
      headers: this.getAuthHeaders(),
    });
    return (await handleResponse<GroupAppeal[]>(r)) ?? [];
  }

  /** G4: the appellant explains what happened (within 48 h of being asked). */
  static async explainAppeal(id: number, text: string): Promise<GroupAppeal> {
    const r = await fetchWithHandling(`${API_BASE_URL}/appeals/${id}/explain`, {
      method: 'POST', headers: this.getAuthHeaders(), body: JSON.stringify({ text }),
    });
    const a = await handleResponse<GroupAppeal>(r);
    if (!a) throw new Error(tr('Could not send the explanation'));
    return a;
  }

  /** G4: a counted other votes yes (reinstate) or no (not this time). */
  static async voteAppeal(id: number, vote: 'yes' | 'no'): Promise<GroupAppeal> {
    const r = await fetchWithHandling(`${API_BASE_URL}/appeals/${id}/vote`, {
      method: 'POST', headers: this.getAuthHeaders(), body: JSON.stringify({ vote }),
    });
    const a = await handleResponse<GroupAppeal>(r);
    if (!a) throw new Error(tr('Could not send the vote'));
    return a;
  }

  /** G4: appeals about me (asks, open votes on my explanation, recent outcomes) for the bell inbox. */
  static async myAppeals(): Promise<GroupAppeal[]> {
    const r = await fetchWithHandling(`${API_BASE_URL}/me/appeals`, { headers: this.getAuthHeaders() });
    return (await handleResponse<GroupAppeal[]>(r)) ?? [];
  }
}

// --- study groups (G1) ---------------------------------------------------------------------------------

export interface GroupPurple {
  current: number;
  longest: number;
  scheduled_today: boolean;
  today_questions: number;
  min_questions?: number;
  today_purple: boolean;
  today_status: 'done' | 'pending' | 'rest';
  has_schedules: boolean;
}

export interface GroupMember {
  username: string;
  fullname: string;
  avatar_url?: string | null;
  role: string;
  purple: GroupPurple;
  joined_at?: string;
  /** G5: current members who joined via this member's invite link (members' view only). */
  brought?: number;
}

/** G5: invite-link growth for one group (owner/admins). */
export interface GroupGrowthMember {
  username: string;
  fullname: string;
  avatar_url?: string | null;
  role: string;
  brought: number;
  opens: number;
  conversion: number | null;
}

export interface GroupGrowth {
  slug: string;
  name: string;
  total_brought: number;
  total_opens: number;
  conversion: number | null;
  members: GroupGrowthMember[];
}

/** G5: a "best group" card on Explore (public groups only). */
export interface DiscoverGroup {
  slug: string;
  name: string;
  description: string;
  track?: string | null;
  member_count: number;
  max_members: number;
  combined_purple_days: number;
  creator: { username: string; fullname: string; avatar_url?: string | null };
  member_previews: { username: string; fullname: string; avatar_url?: string | null }[];
  created_at: string;
}

export interface PublicGroup {
  slug: string;
  name: string;
  visibility: string;
  track?: string | null;
  member_count: number;
  max_members: number;
  creator: { username: string; fullname: string; avatar_url?: string | null };
  created_at: string;
  card_url: string;
  private: boolean;
  invite_valid: boolean;
  description: string;
  members: GroupMember[];
  combined_purple_days?: number;
}

export interface GroupDetail {
  id: number;
  slug: string;
  name: string;
  description: string;
  visibility: string;
  track?: string | null;
  member_count: number;
  max_members: number;
  invite_code?: string | null;
  creator: { username: string; fullname: string; avatar_url?: string | null };
  members: GroupMember[];
  me: { role: string; joined_at: string; brought?: number };
}

/** A row of the G3 accountability board (GET /groups/{slug}/board). */
export interface GroupBoardMember extends GroupMember {
  is_me: boolean;
  muted: boolean;
  nudgeable: boolean;
  nudged_today: boolean;
  /** G4: missed days the viewer can still "Ask why" about (empty for oneself or a muted viewer). */
  appealable_days?: string[];
}

/** G4: "Ask why" appeal for a missed purple day (explanation -> vote -> streak freeze). */
export interface GroupAppeal {
  id: number;
  group_slug: string;
  group_name: string;
  username: string;
  fullname: string;
  avatar_url?: string | null;
  day: string;
  weekday: string;
  text?: string | null;
  status: 'asking' | 'open' | 'reinstated' | 'denied' | 'expired';
  reason?: string | null;
  created_at: string;
  opened_at?: string | null;
  decided_at?: string | null;
  deadline?: string | null;
  asked_by?: { username: string; fullname: string; avatar_url?: string | null } | null;
  is_mine: boolean;
  my_vote?: 'yes' | 'no' | null;
  can_explain: boolean;
  can_vote: boolean;
  tally: { yes: number; no: number; counted: number; needed: number; group_size: number };
}

export interface GroupBoard {
  today: string;
  member_count: number;
  max_members: number;
  members: GroupBoardMember[];
}

/** A nudge sent to me by a group mate (GET /me/nudges). */
export interface GroupNudge {
  id: number;
  group_slug: string;
  group_name: string;
  from: { username: string; fullname: string; avatar_url?: string | null };
  created_at: string;
}

/** A row of GET /groups/mine (the composer's group picker). */
export interface GroupSummary {
  slug: string;
  name: string;
  description: string;
  visibility: string;
  track?: string | null;
  member_count: number;
  max_members: number;
  role: string;
  creator: { username: string; fullname: string; avatar_url?: string | null };
  joined_at?: string;
  created_at?: string;
  /** G5: members I brought into this group via my invite link. */
  brought?: number;
}
