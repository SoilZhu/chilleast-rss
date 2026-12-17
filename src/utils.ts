const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", mdash: "—",
  ndash: "–", hellip: "…", middot: "·", copy: "©", reg: "®",
  times: "×", deg: "°", yen: "¥",
};

export function decodeEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === "#") {
      const hex = code[1]?.toLowerCase() === "x";
      const n = parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff
        ? String.fromCodePoint(n)
        : whole;
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

/** Turn an HTML fragment into readable plain text (used for titles and dates). */
export function stripTags(html: string): string {
  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<\/(?:p|li|div|tr|h\d)>/gi, " ")
      .replace(/<[^>]*>/g, ""),
  )
    .replace(/[\u200b-\u200f\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function absoluteUrl(href: string, base: string): string {
  try {
    return new URL(href, base).toString();
  } catch {
    return "";
  }
}

export function canonicalUrl(url: string): string {
  try {
    const u = new URL(url);
    u.hash = "";
    u.protocol = "https:";
    return u.toString();
  } catch {
    return url;
  }
}

/** Fast, non-cryptographic deterministic ID (not used for any security purpose). */
function fnv1a(s: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function djb2(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  }
  return h >>> 0;
}

export function idHash(s: string): string {
  return (
    fnv1a(s, 2166136261).toString(16).padStart(8, "0") +
    djb2(s).toString(16).padStart(8, "0")
  );
}

export function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function cdata(s: string): string {
  return `<![CDATA[${s.replace(/\]\]>/g, "]]]]><![CDATA[>")}]]>`;
}

export function shanghaiToday(): string {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

export interface YMD { y: number; m: number; d: number }

export function makeDate(parts: YMD): { date: string; timestamp: number } | null {
  const { y, m, d } = parts;
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) {
    return null;
  }
  const date = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const timestamp = Date.parse(`${date}T00:00:00+08:00`);
  if (!Number.isFinite(timestamp) || timestamp > Date.now() + 24 * 3600 * 1000) return null;
  return { date, timestamp };
}

export function dateFromUrl(url: string): { date: string; timestamp: number } | null {
  const m = url.match(/\/t(20\d{2})(\d{2})(\d{2})_/);
  if (m) return makeDate({ y: +m[1], m: +m[2], d: +m[3] });
  // Some list-only pages link PDF attachments whose date is only in P0+YYMMDD.
  const p = url.match(/\/P0(?:20)?(\d{2})(\d{2})(\d{2})/);
  return p ? makeDate({ y: 2000 + +p[1], m: +p[2], d: +p[3] }) : null;
}

/** Year from the /YYYYMM/ directory of an article URL (works for t*.html and P*.pdf). */
export function yearFromUrl(url: string): number | null {
  const path = new URL(url).pathname;
  const dir = path.match(/\/(20\d{2})\d{2}\//);
  if (dir) return Number(dir[1]);
  const t = path.match(/\/t(20\d{2})\d{4}_/);
  return t ? Number(t[1]) : null;
}

/** Visible date from the container HTML. Order matters: the <em>MM.DD</em>YYYY
 *  form used by the main site must be handled before generic YYYY-MM-DD. */
export function dateFromHtml(block: string): { date: string; timestamp: number } | null {
  let m = block.match(/<em[^>]*>\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})\s*<\/em>\s*(20\d{2})/i);
  if (m) {
    const r = makeDate({ y: +m[3], m: +m[1], d: +m[2] });
    if (r) return r;
  }
  m = block.match(/(20\d{2})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})/);
  if (m) {
    const r = makeDate({ y: +m[1], m: +m[2], d: +m[3] });
    if (r) return r;
  }
  m = block.match(/(?:^|[^\d])(\d{1,2})\s*[.\-/]\s*(\d{1,2})\s*[^\d]{0,10}(20\d{2})(?:[^\d]|$)/);
  if (m) {
    const r = makeDate({ y: +m[3], m: +m[1], d: +m[2] });
    if (r) return r;
  }
  return null;
}

/** Unix ms -> RFC 822 for RSS <pubDate>. */
export function rfc822(timestamp: number): string {
  return new Date(timestamp).toUTCString();
}

export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Max-Age": "86400",
};

/** Clone a Response with permissive CORS headers attached. */
export function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

export function textResponse(body: string, contentType: string, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": contentType, ...extraHeaders },
  });
}
