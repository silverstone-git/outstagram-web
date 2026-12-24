import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { initUiLang, useUiLang } from './lib/tr'
import { startOffline } from './lib/offline'

// /admin/ is the outsie admin panel: its own lazily loaded bundle, gated server-side (OUTSIE_ADMIN_EMAILS).
const AdminApp = lazy(() => import('./features/admin/AdminApp.tsx'))
const base = import.meta.env.BASE_URL.replace(/\/$/, '')
const rest = window.location.pathname.slice(base.length).replace(/^\/|\/$/g, '')
// If Supabase sent the admin's Google sign-in back to the site root (redirect URL not allow-listed), finish it on /admin/.
if (rest !== 'admin' && sessionStorage.getItem('outsie_admin_pkce') && new URLSearchParams(window.location.search).has('code')) {
  window.location.replace(`${base}/admin/${window.location.search}`)
}

// The site text language: changing it re-renders the whole app (docs/i18n.md Phase 3).
// eslint-disable-next-line react-refresh/only-export-components -- the entry file renders, it exports nothing
function Site() {
  const lang = useUiLang()
  return <App key={lang} />
}

const render = () => createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {rest === 'admin'
      ? <Suspense fallback={null}><AdminApp /></Suspense>
      : <Site />}
  </StrictMode>,
)
// the admin panel stays English; the site waits (briefly) for the saved language so it never flashes English
if (rest === 'admin') render()
else initUiLang().finally(render)
if (rest !== 'admin') startOffline()
