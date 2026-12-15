import type { Source } from "./sources";
import {
  absoluteUrl,
  canonicalUrl,
  dateFromHtml,
  dateFromUrl,
  decodeEntities,
  idHash,
  shanghaiToday,
  stripTags,
} from "./utils";
import type { FeedItem } from "./types";

const ARTICLE_RE = /\/20\d{4}\/t20\d{6}_\d+\.html/i;
const ALT_ARTICLE_RE = /\/\d{5,}\/\d+\.html$/;
const ATTACH_RE = /\.(pdf|docx?|xlsx?|pptx?|zip|rar|txt|wps)(?:$|\?)/i;
const NAV_RE = /(?:^|\s)(nav|menu|footer|friend|search|login|breadcrumb|pagination)(?:\s|$|[-_])/i;

function attrValue(attrs: string, name: string): string {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const m = attrs.match(re);
  return m ? decodeEntities((m[1] ?? m[2] ?? m[3] ?? "").trim()) : "";
}

/** Some templates leak the date column into the anchor text. */
function cleanTitle(title: string): string {
  return title
    .replace(/^\s*\d{1,2}\s+20\d{2}[-/.]\d{1,2}\s+/, "")
    .replace(/^\s*20\d{2}[-/.]\d{1,2}[-/.]\d{1,2}\s+/, "")
    .replace(/\s+\d{1,2}[.-]\d{1,2}\s*20\d{2}\s*$/, "")
    .replace(/^\s*[\[【]\s*通知公告\s*[\]】]\s*/, "")
    .trim();
}

/** Smallest li/p/tr/div wrapper around a link, used to find its date. */
function nearestBlock(html: string, start: number, end: number): string {
  const from = Math.max(0, start - 800);
  const before = html.slice(from, start);
  let best = -1;
  let bestTag = "";
  for (const tag of ["li", "p", "tr", "div"]) {
    const re = new RegExp(`<${tag}\\b[^>]*>`, "gi");
    let m: RegExpExecArray | null;
    while ((m = re.exec(before)) !== null) {
      if (m.index > best) {
        best = m.index;
        bestTag = tag;
      }
    }
  }
  const fallback = html.slice(Math.max(0, start - 200), Math.min(html.length, end + 200));
  if (best < 0) return fallback;
  const after = html.slice(end, Math.min(html.length, end + 1200));
  const close = after.toLowerCase().indexOf(`</${bestTag}>`);
  if (close < 0 || close > 1000) return fallback;
  return html.slice(from + best, end + close + bestTag.length + 3);
}

export function parseListHtml(
  source: Source,
  html: string,
  pageUrl: string,
  nowIso: string,
): FeedItem[] {
  const items: FeedItem[] = [];
  const seen = new Set<string>();
  const extraInclude = source.include ? new RegExp(source.include, "i") : null;
  const extraExclude = source.exclude ? new RegExp(source.exclude, "i") : null;
  const aRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;

  while ((m = aRe.exec(html)) !== null) {
    const attrs = m[1] ?? "";
    const inner = m[2] ?? "";
    // Nested anchors (e.g. bwc wraps a category link inside the title link)
    // are matched first by the regex; skip the wrapper.
    if (/<a\b/i.test(inner)) continue;
    const href = attrValue(attrs, "href");
    if (!href) continue;
    const lower = href.trim().toLowerCase();
    if (lower.startsWith("javascript:") || lower.startsWith("#") || lower.startsWith("mailto:")) continue;
    if (NAV_RE.test(attrValue(attrs, "class"))) continue;

    const url = absoluteUrl(href, pageUrl);
    if (!url) continue;
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      continue;
    }
    if (!parsed.hostname.endsWith("hunau.edu.cn")) continue;

    const attachment = ATTACH_RE.test(parsed.pathname);
    const article = ARTICLE_RE.test(parsed.pathname) || ALT_ARTICLE_RE.test(parsed.pathname);
    if (!article && !attachment && !(extraInclude && extraInclude.test(parsed.pathname))) continue;
    if (extraExclude && extraExclude.test(parsed.pathname + " " + stripTags(inner))) continue;

    // title="..." is usually the full title; anchor text is often truncated.
    const rawTitle = attrValue(attrs, "title");
    const title = cleanTitle(stripTags(rawTitle || inner));
    if (title.length < 4) continue;

    const block = nearestBlock(html, m.index, m.index + m[0].length);
    const visible = source.dateMode === "url" ? null : dateFromHtml(block);
    const fromUrl = dateFromUrl(parsed.pathname);
    // A few sites display stale dates that disagree with the article URL by
    // months or years (ltxc, tpd, gfxy...). Trust the URL in that case, but keep
    // the visible date for the common 1-2 day publish/update difference.
    const trustworthyVisible =
      visible &&
      (!fromUrl || Math.abs(visible.timestamp - fromUrl.timestamp) <= 14 * 86400000);
    const date = (trustworthyVisible ? visible : null) ??
      fromUrl ?? {
        date: shanghaiToday(),
        timestamp: Date.parse(nowIso),
      };

    const canonical = canonicalUrl(url);
    const id = `${source.slug}--${idHash(canonical)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    items.push({
      id,
      site: source.slug,
      siteName: source.name,
      title,
      url: canonical,
      date: date.date,
      timestamp: date.timestamp,
      attachment,
      firstSeen: nowIso,
      updatedAt: nowIso,
    });
  }
  return items;
}

export interface Pagination {
  /** Total number of list pages as reported by the site (1-based count). */
  totalPages: number;
  /** Filename stem for history pages, e.g. "index" -> index_1.html. */
  stem: string;
}

/** Detect pagination on .hunau.edu.cn list pages. Two TRS variants are common:
 *   - `var countPage = 24;`                      (jjxy, kjc, yjsy ...)
 *   - `createPageHTML5("58", "0", "index", "html")` + `_pageCount = "58"` (jwc ...)
 * Returns null when the page advertises no usable history. */
export function paginationFromHtml(html: string): Pagination | null {
  let totalPages = 0;
  let stem = "index";

  // Some sites write `var countPage = 3//共多少页` with no trailing semicolon.
  const legacy = html.match(/countPage\s*=\s*(\d+)(?![\d.])/);
  if (legacy) {
    totalPages = Number(legacy[1]);
  } else {
    const call = html.match(/createPageHTML\d*\s*\(\s*["'](\d+)["']\s*,\s*["']\d+["']\s*,\s*["']([^"']+)["']\s*,\s*["']([^"']+)["']/i);
    if (call) {
      totalPages = Number(call[1]);
      stem = call[2] || "index";
    } else {
      const attr = html.match(/_pageCount\s*=\s*["'](\d+)["']/i);
      if (attr) totalPages = Number(attr[1]);
      const name = html.match(/_pageName\s*=\s*["']([^"']+)["']/i);
      if (name) stem = name[1] || "index";
    }
  }

  if (!Number.isFinite(totalPages) || totalPages < 2) return null;
  return { totalPages, stem };
}

/** URL of a zero-based history page. Page 0 is the canonical source URL;
 *  older TRS pages live at `<stem>_<n>.html` next to it (n starts at 1). */
export function historyPageUrl(source: Source, page: number, stem = "index"): string {
  if (page <= 0) return source.url;
  const url = new URL(source.url);
  const segments = url.pathname.split("/");
  const last = segments[segments.length - 1];
  const base = last.replace(/\.html?$/i, "") || "index";
  const name = stem === "index" ? base : stem;
  segments[segments.length - 1] = `${name}_${page}.html`;
  url.pathname = segments.join("/");
  return url.toString();
}

interface LibRow {
  id?: number | string;
  "1"?: { value?: string };
  "6"?: { value?: string };
}

export function parseLib(source: Source, payload: unknown, nowIso: string): FeedItem[] {
  const data = payload as {
    data?: { datas?: { datas?: LibRow[] } };
  };
  const rows = data.data?.datas?.datas ?? [];
  const origin = new URL(source.url).origin;
  const api = source.lib;
  const items: FeedItem[] = [];
  const seen = new Set<string>();

  for (const row of rows) {
    const title = stripTags(String(row["1"]?.value ?? ""));
    if (title.length < 4 || row.id == null) continue;
    const m = String(row["6"]?.value ?? "").match(/^(20\d{2})-(\d{1,2})-(\d{1,2})/);
    const date = m
      ? (() => {
          const date = `${m[1]}-${m[2]!.padStart(2, "0")}-${m[3]!.padStart(2, "0")}`;
          const timestamp = Date.parse(`${date}T00:00:00+08:00`);
          return { date, timestamp };
        })()
      : { date: shanghaiToday(), timestamp: Date.parse(nowIso) };
    const url = `${origin}/engine2/general/${row.id}/detail?engineInstanceId=${api?.engineInstanceId ?? ""}&pageType=1&typeId=${api?.typeId ?? ""}`;
    const canonical = canonicalUrl(url);
    const id = `${source.slug}--${idHash(canonical)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    items.push({
      id,
      site: source.slug,
      siteName: source.name,
      title,
      url: canonical,
      date: date.date,
      timestamp: date.timestamp,
      attachment: false,
      firstSeen: nowIso,
      updatedAt: nowIso,
    });
  }
  return items;
}

/** Fetch with a hard timeout and a Content-Length guard (list pages are small). */
export async function fetchList(source: Source): Promise<string | unknown> {
  const headers = {
    "User-Agent": "Mozilla/5.0 (compatible; HunauRSS/1.0; +RSS reader)",
    Accept: "text/html,application/json;q=0.9",
  };
  const doFetch = (): Promise<Response> => {
    if (source.mode === "lib" && source.lib) {
      const body = new URLSearchParams({
        engineInstanceId: source.lib.engineInstanceId,
        pageNum: "1",
        pageSize: "50",
        typeId: source.lib.typeId,
        sw: "",
      });
      return fetch(
        `${new URL(source.url).origin}/engine2/general/${source.lib.appId}/type/more-datas`,
        { method: "POST", headers, body, signal: AbortSignal.timeout(12000) },
      );
    }
    return fetch(source.url, { headers, signal: AbortSignal.timeout(12000) });
  };
  let response: Response | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      response = await doFetch();
      break;
    } catch (error) {
      if (attempt === 1) throw error;
      await new Promise((resolve) => setTimeout(resolve, 800));
    }
  }
  if (!response) throw new Error(`No response from ${source.slug}`);
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`HTTP ${response.status} from ${source.slug}`);
  }
  const length = Number(response.headers.get("content-length") ?? 0);
  if (length > 1_500_000) {
    await response.body?.cancel();
    throw new Error(`Response too large from ${source.slug}`);
  }
  if (source.mode === "lib") return (await response.json()) as unknown;
  return await response.text();
}

export function parseSource(
  source: Source,
  body: string | unknown,
  nowIso: string,
  pageUrl = source.url,
): FeedItem[] {
  return source.mode === "lib"
    ? parseLib(source, body, nowIso)
    : parseListHtml(source, typeof body === "string" ? body : "", pageUrl, nowIso);
}
