import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from "@tailwindcss/vite";
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

// Public pages get real URLs on any static host (no SPA fallback needed): dist/<page>/index.html is a
// copy of the app shell, which renders the page from the pathname (src/features/public/routes.ts).
// p/ and u/ hold share links (/p/?id=..., /u/?name=...), which the Android app also opens (App Links).
// admin/ is the admin panel (src/features/admin, lazily loaded).
// signin/ is the magic link in the code email (/signin/?h=...), also an Android App Link.
const PUBLIC_PAGES = ['pricing', 'terms', 'privacy', 'refunds', 'contact', 'p', 'u', 'signin', 'admin'];
const publicPages = (): Plugin => ({
  name: 'public-pages',
  apply: 'build',
  closeBundle() {
    const dist = path.resolve(__dirname, 'dist');
    const html = fs.readFileSync(path.join(dist, 'index.html'));
    for (const p of PUBLIC_PAGES) {
      fs.mkdirSync(path.join(dist, p), { recursive: true });
      fs.writeFileSync(path.join(dist, p, 'index.html'), html);
    }
  },
});

// dist/sw.js: the site opens without internet (offline/sw.js). Lists what the site needs to start; the admin panel,
// old font formats and the language files (kept when first used) stay out.
const offline = (): Plugin => {
  let env: Record<string, string> = {};
  return {
    name: 'offline',
    apply: 'build',
    configResolved(c) { env = c.env; },
    closeBundle() {
      const dist = path.resolve(__dirname, 'dist');
      const assets = fs.readdirSync(path.join(dist, 'assets')).filter((f) => /\.(js|css|woff2|svg|png|webp)$/.test(f) && !f.startsWith('AdminApp'));
      const files = ['index.html', 'manifest.webmanifest', 'favicon.svg', 'icon-192.png', ...assets.map((f) => `assets/${f}`)];
      const sw = fs.readFileSync(path.resolve(__dirname, 'offline/sw.js'), 'utf8');
      const hash = createHash('sha256').update(sw);
      for (const f of files) hash.update(f).update(fs.readFileSync(path.join(dist, f)));
      // the same defaults as src/services/api.ts and features/exams/engine.ts
      const media = new URL(env.VITE_API_R2_PUBLIC_ENDPOINT || 'https://outsiebucket.aryan.cfd').origin;
      fs.writeFileSync(path.join(dist, 'sw.js'), sw.replace("'__VERSION__'", JSON.stringify(hash.digest('hex').slice(0, 12)))
        .replace('__FILES__', JSON.stringify(files))
        .replace("'__API__'", JSON.stringify((env.VITE_API_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '')))
        .replace("'__MEDIA__'", JSON.stringify(media)));
    },
  };
};

// VITE_BASE lets the same build live under a sub-path (e.g. /outstagram/ on aryan.cfd previews).
// https://vite.dev/config/
export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  plugins: [react(), tailwindcss(), publicPages(), offline()],
})
