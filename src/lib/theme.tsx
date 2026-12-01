import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { tr } from './tr';

export type Theme = 'dark' | 'light';
const KEY = 'outstagram_theme';

export function getTheme(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

/** Applies a theme. `sync` (a user's choice) also saves it to the account so the app and other browsers get it;
 *  the account's theme arriving on sign-in is applied with sync = false (lib/i18n.tsx). */
export function setTheme(t: Theme, sync = true) {
  document.documentElement.classList.toggle('dark', t === 'dark');
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'dark' ? '#0f0f23' : '#f6f7fb');
  try { localStorage.setItem(KEY, t); } catch { /* private mode */ }
  window.dispatchEvent(new CustomEvent('themechange', { detail: t }));
  if (sync) import('./i18n').then((m) => m.savePrefs({ theme: t })).catch(() => { /* offline: kept on this device */ });
}

export function useTheme(): [Theme, () => void] {
  const [theme, set] = useState<Theme>(getTheme);
  useEffect(() => {
    const on = (e: Event) => set((e as CustomEvent<Theme>).detail);
    window.addEventListener('themechange', on);
    return () => window.removeEventListener('themechange', on);
  }, []);
  return [theme, () => setTheme(theme === 'dark' ? 'light' : 'dark')];
}

/** Sun/moon button that flips light/dark mode; remembered on this device and synced to the account. */
export function ThemeToggle({ className = '' }: { className?: string }) {
  const [theme, toggle] = useTheme();
  const dark = theme === 'dark';
  return (
    <button type="button" onClick={toggle} role="switch" aria-checked={dark}
      aria-label={dark ? tr('Switch to light mode') : tr('Switch to dark mode')} title={dark ? tr('Light mode') : tr('Dark mode')}
      className={`inline-flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors ${className}`}>
      {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
    </button>
  );
}
