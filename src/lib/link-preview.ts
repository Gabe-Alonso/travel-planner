import type { LinkPreview } from "@/lib/types";

// Different sites serve Open Graph tags to different visitors, so we try a couple:
// Booking.com answers the link-preview crawler, Airbnb answers a regular browser.
const USER_AGENTS = [
  "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
];

const MAX_BYTES = 1_500_000;

export function isBlockedHost(hostname: string) {
  const h = hostname.toLowerCase();
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (/^\[?(::1|fc|fd|fe80)/.test(h)) return true;
  const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 10 || a === 127 || a === 0 || a >= 224) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

function decodeEntities(s: string) {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d{1,6});/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]{1,5});/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&")
    .trim();
}

// Static patterns on purpose: building these from template strings is how the backslashes got lost before.
const META_TAG = /<meta\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi;
const ATTRIBUTE = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;

export function parsePreview(html: string, pageUrl: string): Omit<LinkPreview, "url"> {
  const meta: Record<string, string> = {};
  for (const [tag] of html.matchAll(META_TAG)) {
    const attrs: Record<string, string> = {};
    for (const [, name, dq, sq, bare] of tag.matchAll(ATTRIBUTE)) {
      attrs[name.toLowerCase()] ??= dq ?? sq ?? bare;
    }
    const key = (attrs.property ?? attrs.name ?? attrs.itemprop)?.toLowerCase();
    if (key && attrs.content) meta[key] ??= decodeEntities(attrs.content);
  }

  const titleTag = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1];
  const imageSrc = html.match(/<link[^>]+rel=["']image_src["'][^>]*href=["']([^"']+)["']/i)?.[1];

  let image: string | null = null;
  const rawImage =
    meta["og:image:secure_url"] ?? meta["og:image"] ?? meta["og:image:url"] ??
    meta["twitter:image"] ?? meta["twitter:image:src"] ?? meta["image"] ?? imageSrc;
  if (rawImage) {
    try {
      const resolved = new URL(rawImage, pageUrl);
      if (/^https?:$/.test(resolved.protocol)) image = resolved.toString();
    } catch {}
  }

  return {
    title: meta["og:title"] ?? meta["twitter:title"] ?? (titleTag ? decodeEntities(titleTag) : null),
    description: meta["og:description"] ?? meta["twitter:description"] ?? meta["description"] ?? null,
    image,
    siteName: meta["og:site_name"] ?? null,
  };
}

async function fetchHtml(url: string, userAgent: string) {
  const res = await fetch(url, {
    headers: {
      "user-agent": userAgent,
      accept: "text/html,application/xhtml+xml",
      "accept-language": "en-US,en;q=0.9",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  const finalUrl = res.url || url;
  if (!res.ok || !res.body || isBlockedHost(new URL(finalUrl).hostname)) return { html: null, finalUrl };

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let html = "";
  let bytes = 0;
  while (bytes < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    html += decoder.decode(value, { stream: true });
    if (/<\/head>/i.test(html)) break;
  }
  reader.cancel().catch(() => {});
  return { html, finalUrl };
}

/** Fetches a page and pulls out its title and thumbnail. Missing pieces come back as null. */
export async function fetchLinkPreview(url: string): Promise<LinkPreview> {
  const result: LinkPreview = { url, title: null, description: null, image: null, siteName: null };
  for (const ua of USER_AGENTS) {
    try {
      const { html, finalUrl } = await fetchHtml(url, ua);
      if (!html) continue;
      const found = parsePreview(html, finalUrl);
      result.title ??= found.title;
      result.description ??= found.description;
      result.image ??= found.image;
      result.siteName ??= found.siteName;
      if (result.image && result.title) break;
    } catch {
      // Timed out or refused; try the next user agent
    }
  }
  return result;
}
