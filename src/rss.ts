import { SOURCE_BY_SLUG } from "./sources";
import type { FeedItem } from "./types";
import { cdata, escapeXml, idHash, rfc822 } from "./utils";

export interface FeedOptions {
  title: string;
  link: string;
  description: string;
  selfUrl: string;
  baseUrl: string;
  items: FeedItem[];
  /** Items per page. 0 means unlimited (single page). */
  limit: number;
  /** 1-based page number. Ignored when limit is 0. */
  page: number;
  /** Canonical feed URL without query, for rel=first/prev/next/last links. */
  pagingBase: string;
  /** dedupe cross-site reposts by (title, date) */
  dedupe: boolean;
}

function enclosureType(url: string): string {
  if (/\.pdf(?:$|\?)/i.test(url)) return "application/pdf";
  if (/\.docx?$/i.test(url)) return "application/msword";
  if (/\.xlsx?$/i.test(url)) return "application/vnd.ms-excel";
  if (/\.pptx?$/i.test(url)) return "application/vnd.ms-powerpoint";
  if (/\.zip$/i.test(url)) return "application/zip";
  return "application/octet-stream";
}

function normalizeTitle(title: string): string {
  return title.replace(/\s+/g, "").replace(/[，。！？、：；“”‘’《》()（）\[\]【】]/g, "").toLowerCase();
}

export const MAX_ALL_ITEMS = 2000;

export interface PaginatedResult {
  items: FeedItem[];
  total: number;
  page: number;
  totalPages: number;
  limit: number;
}

export function paginateItems(
  rawItems: FeedItem[],
  options: { limit: number; page: number; dedupe: boolean },
): PaginatedResult {
  let items = rawItems;
  if (options.dedupe) {
    const seen = new Set<string>();
    items = items.filter((item) => {
      const key = idHash(normalizeTitle(item.title) + "|" + item.date);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  const total = items.length;
  const { limit } = options;
  const page = Math.max(1, options.page);
  const totalPages = limit > 0 ? Math.max(1, Math.ceil(total / limit)) : 1;
  const currentPage = Math.min(page, totalPages);
  if (limit > 0) {
    const start = (currentPage - 1) * limit;
    items = items.slice(start, start + limit);
  } else if (items.length > MAX_ALL_ITEMS) {
    items = items.slice(0, MAX_ALL_ITEMS);
  }
  return { items, total, page: currentPage, totalPages, limit };
}

export function renderRss(options: FeedOptions): string {
  const { baseUrl, limit } = options;
  const { items, page: currentPage, totalPages } = paginateItems(options.items, {
    limit,
    page: options.page,
    dedupe: options.dedupe,
  });

  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push('<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">');
  out.push("<channel>");
  out.push(`<title>${escapeXml(options.title)}</title>`);
  out.push(`<link>${escapeXml(options.link)}</link>`);
  out.push(`<description>${escapeXml(options.description)}</description>`);
  out.push("<language>zh-cn</language>");
  out.push(`<lastBuildDate>${rfc822(Date.now())}</lastBuildDate>`);
  out.push(`<atom:link href="${escapeXml(options.selfUrl)}" rel="self" type="application/rss+xml" />`);
  if (totalPages > 1) {
    const pageUrl = (n: number) => `${options.pagingBase}?limit=${limit}&page=${n}`;
    const link = (rel: string, n: number) =>
      `<atom:link href="${escapeXml(pageUrl(n))}" rel="${rel}" type="application/rss+xml" />`;
    out.push(link("first", 1));
    if (currentPage > 1) out.push(link("prev", currentPage - 1));
    if (currentPage < totalPages) out.push(link("next", currentPage + 1));
    out.push(link("last", totalPages));
  }

  for (const item of items) {
    const source = SOURCE_BY_SLUG.get(item.site);
    const fullUrl = `${baseUrl}/full/${encodeURIComponent(item.id)}`;
    const description =
      `<p>${escapeXml(item.title)}</p>` +
      `<p>${escapeXml(item.date)} · ${escapeXml(item.siteName)}</p>` +
      `<p><a href="${escapeXml(item.url)}">${item.attachment ? "附件链接" : "原文链接"}</a>` +
      ` · <a href="${escapeXml(fullUrl)}">${item.attachment ? "通过本服务打开" : "按需加载全文"}</a>` +
      "</p>";

    out.push("<item>");
    out.push(`<title>${escapeXml(item.title)}</title>`);
    out.push(`<link>${escapeXml(item.url)}</link>`);
    out.push(`<guid isPermaLink="true">${escapeXml(item.url)}</guid>`);
    out.push(`<pubDate>${rfc822(item.timestamp)}</pubDate>`);
    out.push(`<category>${escapeXml(item.siteName)}</category>`);
    if (source) {
      out.push(`<source url="${escapeXml(source.url)}">${escapeXml(source.name)}</source>`);
    }
    out.push(`<description>${cdata(description)}</description>`);
    out.push(`<content:encoded>${cdata(description)}</content:encoded>`);
    if (item.attachment) {
      out.push(`<enclosure url="${escapeXml(item.url)}" type="${enclosureType(item.url)}" length="0" />`);
    }
    out.push("</item>");
  }

  out.push("</channel>");
  out.push("</rss>");
  return out.join("\n");
}
