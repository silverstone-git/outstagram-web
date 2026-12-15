// Vercel Edge Function behind study-group links (api/group/[slug].ts, rewritten from /g/<slug> by vercel.json). It fetches the
// app shell and injects Open Graph / Twitter tags from outsie's public group API, so WhatsApp,
// Instagram and Telegram previews show the group's name, description and 1080×1920 card. The React
// app boots from the same HTML and renders GroupPage from the browser's pathname
// (src/features/public/GroupPage.tsx, outstagram_mobile/docs/study-groups.md).
export const config = { runtime: 'edge' };

const DEFAULT_API = 'https://outsie.aryan.cfd';

interface PublicGroup {
  slug: string;
  name: string;
  visibility?: string;
  description?: string;
  member_count: number;
  private?: boolean;
  invite_valid?: boolean;
  card_url?: string;
  combined_purple_days?: number;
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function tags(opts: { title: string; description: string; url: string; image?: string | null; imageAlt?: string; noindex?: boolean }): string {
  const t = esc(opts.title);
  const d = esc(opts.description);
  const lines = [
    `<meta property="og:site_name" content="Outstagram" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${t}" />`,
    `<meta property="og:description" content="${d}" />`,
    `<meta property="og:url" content="${esc(opts.url)}" />`,
  ];
  if (opts.image) {
    lines.push(
      `<meta property="og:image" content="${esc(opts.image)}" />`,
      `<meta property="og:image:width" content="1080" />`,
      `<meta property="og:image:height" content="1920" />`,
      `<meta property="og:image:alt" content="${esc(opts.imageAlt || opts.title)}" />`,
    );
  }
  lines.push(
    `<meta name="twitter:card" content="${opts.image ? 'summary_large_image' : 'summary'}" />`,
    `<meta name="twitter:title" content="${t}" />`,
    `<meta name="twitter:description" content="${d}" />`,
  );
  if (opts.image) lines.push(`<meta name="twitter:image" content="${esc(opts.image)}" />`);
  if (opts.noindex) lines.push(`<meta name="robots" content="noindex" />`);
  return lines.join('\n    ');
}

function withTags(shell: string, title: string, meta: string): string {
  let html = shell.replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(title)}</title>`);
  html = html.replace(/<meta\s+name="description"[^>]*>\s*/i, '');
  if (/<\/head>/i.test(html)) html = html.replace(/<\/head>/i, `    ${meta}\n  </head>`);
  return html;
}

function htmlResponse(html: string, status: number, cacheControl: string): Response {
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export default async function handler(request: Request): Promise<Response> {
  const url = new URL(request.url);
  // vercel.json rewrites /g/:slug (and /g/:slug/) to /api/group/:slug. The dynamic segment is the
  // last pathname segment (also in the slug query param); ?code=…&ref=… are forwarded unchanged.
  let rawSlug = url.searchParams.get('slug') || '';
  if (!rawSlug) {
    const seg = url.pathname.split('/').filter(Boolean).pop() || '';
    try { rawSlug = decodeURIComponent(seg); } catch { rawSlug = ''; }
  }
  const slug = /^[A-Za-z0-9-]{1,64}$/.test(rawSlug) ? rawSlug : '';
  const code = url.searchParams.get('code') || '';
  const api = (process.env.OUTSIE_API_BASE || process.env.VITE_API_BASE_URL || DEFAULT_API).replace(/\/+$/, '');
  const origin = url.origin;

  let shell = '';
  try {
    const r = await fetch(`${origin}/index.html`, { headers: { 'User-Agent': 'outstagram-og' } });
    if (r.ok) shell = await r.text();
  } catch { /* 503 below */ }
  if (!shell) return new Response('Service unavailable', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

  const canonical = `${origin}/g/${slug}`;
  if (!slug) {
    return htmlResponse(
      withTags(shell, 'Group not found · Outstagram', tags({
        title: 'Group not found · Outstagram',
        description: 'This study group does not exist or was deleted.',
        url: `${origin}/g/`,
        noindex: true,
      })),
      404,
      'public, s-maxage=30',
    );
  }

  let group: PublicGroup | null = null;
  let apiStatus = 0;
  try {
    const qs = code ? `?code=${encodeURIComponent(code)}` : '';
    const r = await fetch(`${api}/public/groups/${encodeURIComponent(slug)}${qs}`, { headers: { Accept: 'application/json' } });
    apiStatus = r.status;
    if (r.ok) group = (await r.json()) as PublicGroup;
  } catch { /* API unreachable: the shell still loads and shows the error itself */ }

  if (!group) {
    if (apiStatus === 404) {
      return htmlResponse(
        withTags(shell, 'Group not found · Outstagram', tags({
          title: 'Group not found · Outstagram',
          description: 'This study group does not exist or was deleted.',
          url: canonical,
          noindex: true,
        })),
        404,
        'public, s-maxage=30',
      );
    }
    return htmlResponse(
      withTags(shell, 'Study group on Outstagram', tags({
        title: 'Study group on Outstagram',
        description: 'Join a study group on Outstagram and keep your purple streak going together.',
        url: canonical,
      })),
      200,
      'public, s-maxage=30',
    );
  }

  const isPrivate = !!group.private || group.visibility === 'private';
  const validCode = !isPrivate || !!group.invite_valid;
  const title = `${group.name} · Study group on Outstagram`;
  let description: string;
  if (!isPrivate) {
    description = group.description?.trim() || `${group.name} is a study group on Outstagram: ${group.member_count} members practising together.`;
    if (group.combined_purple_days) description += ` ${group.combined_purple_days} purple days together.`;
  } else if (validCode) {
    description = group.description?.trim() || `You're invited to ${group.name}, a private study group on Outstagram.`;
  } else {
    description = `${group.name} is a private study group on Outstagram. Ask a member for an invite link.`;
  }
  const card = group.card_url || `/public/groups/${encodeURIComponent(slug)}/card.png`;
  const image = validCode ? `${api}${card}${code ? `?code=${encodeURIComponent(code)}` : ''}` : null;
  const meta = tags({
    title,
    description,
    url: canonical,
    image,
    imageAlt: `${group.name} — study group on Outstagram`,
    noindex: isPrivate && !validCode,
  });
  return htmlResponse(withTags(shell, title, meta), 200, 'public, s-maxage=120, stale-while-revalidate=600');
}
