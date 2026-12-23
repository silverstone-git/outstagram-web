import type { ReactNode } from 'react';
import { Download, Globe, Mail, Phone } from 'lucide-react';
import { BrandLogo } from '../../components/Brand';
import { Button } from '../../components/ui/button';
import { APPS, CONTACT, pageHref } from './routes';
import { UI_LANGUAGES, UI_LANGUAGE_NAMES, setUiLang, tr, uiLang } from '../../lib/tr';

type Props = { children: ReactNode; onLogin: () => void; loggedIn?: boolean };

/** The site text language, also for visitors who can't read the current one: a globe and native names (the phone's own list). */
function SiteLanguage() {
  return (
    <label className="state relative inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-full px-2.5 text-muted-foreground focus-within:ring-[3px] focus-within:ring-ring/50">
      <Globe className="h-5 w-5 sm:h-4 sm:w-4" aria-hidden /><span className="hidden sm:inline" aria-hidden>{UI_LANGUAGE_NAMES[uiLang()]}</span>
      <select aria-label={tr('Language')} value={uiLang()} onChange={(e) => void setUiLang(e.target.value)} data-testid="site-language"
        className="absolute inset-0 w-full cursor-pointer opacity-0 [&>option]:bg-card [&>option]:text-foreground">
        {UI_LANGUAGES.map((c) => <option key={c} value={c}>{UI_LANGUAGE_NAMES[c]}</option>)}
      </select>
    </label>
  );
}

export function PublicLayout({ children, onLogin, loggedIn }: Props) {
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="sticky top-0 z-20 border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
          <a href={pageHref('')} className="flex items-center">
            <BrandLogo size="sm" />
          </a>
          <nav className="ml-auto flex items-center gap-1 sm:gap-4 text-sm">
            <SiteLanguage />
            <a href={pageHref('pricing')} className="hidden sm:inline text-muted-foreground hover:text-foreground">{tr('Pricing')}</a>
            <a href={pageHref('contact')} className="hidden sm:inline text-muted-foreground hover:text-foreground">{tr('Contact')}</a>
            <Button size="sm" onClick={onLogin}>{loggedIn ? tr('Open app') : tr('Log in')}</Button>
          </nav>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-border bg-card/50">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-3 text-sm">
          <div>
            <BrandLogo size="sm" className="mb-2" />
            <p className="text-muted-foreground">{tr('Practice exams, an AI tutor that knows your textbooks, and a feed to share your wins. Made in {p0}.', { p0: CONTACT.country })}</p>
            <div className="mt-4 flex flex-col gap-1.5">
              <div className="font-semibold mb-1">{tr('Get the app')}</div>
              <button type="button" onClick={onLogin} className="flex items-center gap-2 text-left text-muted-foreground hover:text-foreground"><Globe className="h-4 w-4" />{tr('Web: works in your browser')}</button>
              <a className="flex items-center gap-2 text-muted-foreground hover:text-foreground" href={APPS.androidApk} target="_blank" rel="noopener noreferrer"><Download className="h-4 w-4" />{tr('Android (APK)')}</a>
              <span className="text-muted-foreground">{tr('iOS: coming soon')}</span>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="font-semibold mb-1">{tr('Policies')}</div>
            <a className="text-muted-foreground hover:text-foreground" href={pageHref('pricing')}>{tr('Pricing')}</a>
            <a className="text-muted-foreground hover:text-foreground" href={pageHref('terms')}>{tr('Terms of Service')}</a>
            <a className="text-muted-foreground hover:text-foreground" href={pageHref('privacy')}>{tr('Privacy Policy')}</a>
            <a className="text-muted-foreground hover:text-foreground" href={pageHref('refunds')}>{tr('Refund & Cancellation Policy')}</a>
          </div>
          <div className="flex flex-col gap-1.5">
            <a className="font-semibold mb-1" href={pageHref('contact')}>{tr('Contact us')}</a>
            <a className="flex items-center gap-2 text-muted-foreground hover:text-foreground" href={`mailto:${CONTACT.email}`}><Mail className="h-4 w-4" />{CONTACT.email}</a>
            <a className="flex items-center gap-2 text-muted-foreground hover:text-foreground" href={CONTACT.phoneHref}><Phone className="h-4 w-4" />{CONTACT.phone}</a>
          </div>
        </div>
        <div className="border-t border-border py-4 text-center text-xs text-muted-foreground">{tr('© {p0} Outstagram, operated by {p1}. All rights reserved.', { p0: new Date().getFullYear(), p1: CONTACT.legalName })}</div>
      </footer>
    </div>
  );
}
