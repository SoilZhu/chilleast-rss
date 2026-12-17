import type { Source } from "./sources";
import { SITE_RULES } from "./rules";
import type { HtmlSiteRule, PagerKind, SiteDateRule, SiteRule } from "./rules";
import {
  absoluteUrl,
  canonicalUrl,
  dateFromHtml,
  dateFromUrl,
  decodeEntities,
  idHash,
  makeDate,
  shanghaiToday,
  stripTags,
  yearFromUrl,
} from "./utils";
import type { FeedItem } from "./types";

const ARTICLE_RE = /\/20\d{4}\/t20\d{6}_\d+\.html/i;
const ALT_ARTICLE_RE = /\/\d{5,}\/\d+\.html$/;
const ATTACH_RE = /\.(pdf|docx?|xlsx?|pptx?|zip|rar|txt|wps|jpe?g|png)(?:$|\?)/i;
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
    // Line breaks inside Chinese titles (eco, zyxy, xky ...) should not turn into spaces.
    .replace(/([\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])/g, "$1")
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

function paginationFor(pager: PagerKind, html: string): Pagination | null {
  if (pager === "none") return null;
  if (pager === "countPage") {
    // Some sites write `var countPage = 3//共多少页` with no trailing semicolon.
    const m = html.match(/countPage\s*=\s*(\d+)(?![\d.])/);
    const totalPages = m ? Number(m[1]) : 0;
    return Number.isFinite(totalPages) && totalPages >= 2 ? { totalPages, stem: "index" } : null;
  }
  if (pager === "createPageHTML5") {
    const m = html.match(
      /createPageHTML\d*\s*\(\s*["'](\d+)["']\s*,\s*["']\d+["']\s*,\s*["']([^"']+)["']/i,
    );
    if (!m) return null;
    const totalPages = Number(m[1]);
    return Number.isFinite(totalPages) && totalPages >= 2
      ? { totalPages, stem: m[2] || "index" }
      : null;
  }
  const count = html.match(/_pageCount\s*=\s*["'](\d+)["']/i);
  const totalPages = count ? Number(count[1]) : 0;
  if (!Number.isFinite(totalPages) || totalPages < 2) return null;
  const name = html.match(/_pageName\s*=\s*["']([^"']+)["']/i);
  return { totalPages, stem: name?.[1] || "index" };
}

/** Detect pagination on .hunau.edu.cn list pages. Two TRS variants are common:
 *   - `var countPage = 24;`                      (jjxy, kjc, yjsy ...)
 *   - `createPageHTML5("58", "0", "index", "html")` + `_pageCount = "58"` (jwc ...)
 * Pass a pager dialect to restrict detection to the site's known rule. */
export function paginationFromHtml(html: string, pager?: PagerKind): Pagination | null {
  if (pager) return paginationFor(pager, html);
  return (
    paginationFor("countPage", html) ??
    paginationFor("createPageHTML5", html) ??
    paginationFor("pageAttr", html)
  );
}

/** Use the site's own pager dialect when it has a rule, else fall back to probing. */
export function paginationForSource(source: Source, html: string): Pagination | null {
  const rule = source.rule ?? SITE_RULES[source.slug];
  if (rule) return rule.kind === "html" ? paginationFor(rule.pager, html) : null;
  return paginationFromHtml(html);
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
  [field: string]: unknown;
}

function libField(row: LibRow, field: string): string {
  const cell = row[field] as { value?: string } | undefined;
  return cell && typeof cell === "object" ? String(cell.value ?? "") : "";
}

export function parseLib(source: Source, payload: unknown, nowIso: string): FeedItem[] {
  const data = payload as {
    data?: { datas?: { datas?: LibRow[] } };
  };
  const rows = data.data?.datas?.datas ?? [];
  const origin = new URL(source.url).origin;
  const api = source.lib;
  const rule = source.rule?.kind === "lib" ? source.rule : SITE_RULES[source.slug]?.kind === "lib"
    ? (SITE_RULES[source.slug] as Extract<SiteRule, { kind: "lib" }>)
    : null;
  const titleField = rule?.titleField ?? "1";
  const dateField = rule?.dateField ?? "6";
  const items: FeedItem[] = [];
  const seen = new Set<string>();

  for (const row of rows) {
    const title = stripTags(libField(row, titleField));
    if (title.length < 4 || row.id == null) continue;
    const rawDate = libField(row, dateField);
    const m = rawDate.match(/^(20\d{2})-(\d{1,2})-(\d{1,2})/);
    const date = m
      ? (() => {
          const date = `${m[1]}-${m[2]!.padStart(2, "0")}-${m[3]!.padStart(2, "0")}`;
          const timestamp = Date.parse(`${date}T00:00:00+08:00`);
          return { date, timestamp };
        })()
      : { date: shanghaiToday(), timestamp: Date.parse(nowIso) };
    const urlPath = rule
      ? rule.urlTemplate
          .replace("{id}", String(row.id))
          .replace("{engineInstanceId}", api?.engineInstanceId ?? "")
          .replace("{typeId}", api?.typeId ?? "")
      : `/engine2/general/${row.id}/detail?engineInstanceId=${api?.engineInstanceId ?? ""}&pageType=1&typeId=${api?.typeId ?? ""}`;
    const url = `${origin}${urlPath}`;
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

function sliceRegion(html: string, region?: HtmlSiteRule["region"]): string {
  if (!region) return html;
  const start = new RegExp(region.start).exec(html);
  if (!start) return "";
  const from = start.index + start[0].length;
  if (!region.end) return html.slice(from);
  const rest = html.slice(from);
  const end = new RegExp(region.end).exec(rest);
  return end ? rest.slice(0, end.index) : rest;
}

function ruleDate(
  dateRule: SiteDateRule,
  block: string,
  url: string,
): { date: string; timestamp: number } | null {
  if ("from" in dateRule) return dateFromUrl(url);
  const match = new RegExp(dateRule.pattern, "i").exec(block);
  if (!match) return null;
  const parts: Partial<Record<"y" | "m" | "d", number>> = {};
  dateRule.order.forEach((part, index) => {
    const digits = match[index + 1]?.match(/\d+/);
    if (digits) parts[part] = Number(digits[0]);
  });
  if (!parts.y) {
    const year = yearFromUrl(url);
    if (year) parts.y = year;
  }
  if (!parts.y || !parts.m || !parts.d) return null;
  return makeDate({ y: parts.y, m: parts.m, d: parts.d });
}

/** Parse a list page with the site-specific rule authored in src/rules.ts. */
export function parseByRule(
  source: Source,
  rule: HtmlSiteRule,
  html: string,
  pageUrl: string,
  nowIso: string,
): FeedItem[] {
  const scope = sliceRegion(html, rule.region);
  if (!scope) return [];
  const itemRe = new RegExp(rule.item, "gi");
  const linkRe = new RegExp(rule.link, "i");
  const titleRe = new RegExp(rule.title, "i");
  const excludeRe = rule.exclude ? new RegExp(rule.exclude, "i") : null;
  const items: FeedItem[] = [];
  const seen = new Set<string>();
  let match: RegExpExecArray | null;

  while ((match = itemRe.exec(scope)) !== null) {
    const block = match[0];
    if (!block) {
      itemRe.lastIndex++;
      continue;
    }
    const linkMatch = linkRe.exec(block);
    const href = decodeEntities(linkMatch?.[1]?.trim() ?? "");
    if (!href || /^(?:javascript:|#|mailto:)/i.test(href)) continue;
    const url = absoluteUrl(href, pageUrl);
    if (!url) continue;
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      continue;
    }
    if (!parsed.hostname.endsWith("hunau.edu.cn")) continue;
    const canonical = canonicalUrl(url);
    if (excludeRe?.test(canonical)) continue;

    const titleMatch = titleRe.exec(block);
    if (!titleMatch?.[1]) continue;
    // Some title attributes carry escaped markup (&lt;p&gt;...); decode before stripping.
    const title = cleanTitle(stripTags(decodeEntities(titleMatch[1])));
    if (title.length < 2) continue;

    const date = ruleDate(rule.date, block, canonical);
    if (!date) continue;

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
      attachment: ATTACH_RE.test(parsed.pathname),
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
      const rule = source.rule ?? SITE_RULES[source.slug];
      const apiPath = rule?.kind === "lib"
        ? rule.apiPath.replace("{appId}", source.lib.appId)
        : `/engine2/general/${source.lib.appId}/type/more-datas`;
      return fetch(`${new URL(source.url).origin}${apiPath}`, {
        method: "POST",
        headers,
        body,
        signal: AbortSignal.timeout(12000),
      });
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
  const rule = source.rule ?? SITE_RULES[source.slug];
  if (source.mode === "lib" || rule?.kind === "lib") {
    return parseLib(source, body, nowIso);
  }
  if (rule?.kind === "html") {
    return parseByRule(
      source,
      rule,
      typeof body === "string" ? body : "",
      pageUrl,
      nowIso,
    );
  }
  return parseListHtml(source, typeof body === "string" ? body : "", pageUrl, nowIso);
}
