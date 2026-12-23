
import { OutstagramAPI } from './api';
import { tr } from '../lib/tr';
import { studyOnly } from '../lib/age';

// Create a custom event dispatcher
const dispatchSessionExpiredEvent = () => {
  const event = new CustomEvent('sessionExpired');
  window.dispatchEvent(event);
};

let frozenShown = false;

export async function handleResponse<T>(response: Response): Promise<T | null> {
  if (response.status === 401) {
    OutstagramAPI.removeAuthToken();
    dispatchSessionExpiredEvent();
    throw new Error(tr('Session expired'));
  }

  if (response.status === 204) {
    return null; // No content to parse
  }

  if (!response.ok) {
    const errorText = await response.text();
    // FastAPI: {"detail": "..."} or {"detail": {"code", "message"}} (e.g. 403 email_unverified)
    let message = errorText || tr('Request failed');
    try {
      const d = JSON.parse(errorText)?.detail;
      if (typeof d === 'string') message = d;
      else if (d?.message) message = d.message;
      if (d?.code === 'email_unverified') window.dispatchEvent(new CustomEvent('emailUnverified'));
      // Frozen by an admin: sign out and say why (a sign-in attempt just shows the message in the form).
      if (d?.code === 'account_frozen' && OutstagramAPI.getAuthToken() && !frozenShown) {
        frozenShown = true;
        OutstagramAPI.removeAuthToken();
        localStorage.removeItem('outstagram_user');
        window.alert(message);
        window.location.reload();
      }
    } catch { /* not JSON */ }
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

/** Re-reads the access token for a retry: callers built their headers with the old one. */
function withCurrentToken(options?: RequestInit): RequestInit | undefined {
  if (!options?.headers) return options;
  const h = new Headers(options.headers);
  if (!h.has('Authorization')) return options;
  const t = OutstagramAPI.getAuthToken();
  if (t) h.set('Authorization', `Bearer ${t}`);
  return { ...options, headers: h };
}

/** fetch + session upkeep: refreshes the access token when it is about to expire, and once more after a
 * 401 (then retries). Only a failed refresh signs the user out. */
export async function fetchWithHandling(url: string, options?: RequestInit): Promise<Response> {
  // Under 18, no account: content comes in, nothing about them goes out (translated text is a lookup by question id).
  if ((options?.method ?? 'GET') !== 'GET' && !url.endsWith('/i18n/questions') && studyOnly() && !OutstagramAPI.getAuthToken()) {
    throw new Error(tr('This needs an account, and accounts are for people aged 18 or over.'));
  }
  if (OutstagramAPI.hasRefreshToken()) {
    const ttl = OutstagramAPI.accessTokenTtl();
    if (ttl == null || ttl < 120) await OutstagramAPI.refreshSession();
  }
  let response = await fetch(url, withCurrentToken(options));
  if (response.status === 401 && OutstagramAPI.hasRefreshToken() && await OutstagramAPI.refreshSession()) {
    response = await fetch(url, withCurrentToken(options));
  }
  if (response.status === 401) {
    OutstagramAPI.removeAuthToken();
    dispatchSessionExpiredEvent();
  }
  return response;
}
