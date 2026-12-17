import { fetchArticle, fulltextCacheKey } from "./fulltext";
import { fetchList, historyPageUrl, paginationForSource, parseSource } from "./parse";
import { paginateItems, renderRss } from "./rss";
import {
  emptyAll,
  emptySite,
  fulltextKey,
  mergeAll,
  mergeItems,
  readAll,
  readCursor,
  readFulltext,
  readSite,
  writeAll,
  writeCursor,
  writeFulltext,
  writeSite,
} from "./store";
import { SOURCES, SOURCES_BY_GROUP, SOURCE_BY_SLUG } from "./sources";
import type { SourceGroup } from "./sources";
import type { AllIndex, SiteIndex } from "./types";
import { CORS_HEADERS, escapeXml, idHash, jsonResponse, textResponse, withCors } from "./utils";

const RSS_TYPE = "application/rss+xml; charset=utf-8";
/** Workers Free allows 50 subrequests per invocation, and R2 operations count
 *  too. Per source we spend ~5 fixed (readSite, page 1, readCursor, writeSite,
 *  writeCursor), plus 4 for the two merged indexes, plus up to 2 extra for the
 *  legacy-key fallback on a fresh install. That leaves ~12 history pages for
 *  a 6-source shard. The budget is shared across the whole shard. */
const HISTORY_PAGE_BUDGET = 12;

interface PageBudget {
  pagesLeft: number;
}

function baseUrl(request: Request): string {
  const url = new URL(request.url);
  return `${url.protocol}//${url.host}`;
}

function limitFrom(params: URLSearchParams): number {
  const raw = params.get("limit");
  if (!raw) return 200;
  if (raw === "all") return 0;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), 2000) : 200;
}

function pageFrom(params: URLSearchParams): number {
  const raw = params.get("page");
  if (!raw) return 1;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? Math.min(n, 1000) : 1;
}

/** Feed self URL: canonical path + normalized paging query, so aliases and
 *  different parameter orders all resolve to one identity per page. */
function feedSelfUrl(base: string, path: string, limit: number, page: number): string {
  const query = `limit=${limit === 0 ? "all" : limit}&page=${page}`;
  return `${base}${canonicalPath(path)}?${query}`;
}

/** Old URLs stay reachable, but feeds must advertise one canonical self URL,
 *  otherwise readers treat /rss and /notify/rss as two separate subscriptions. */
function canonicalPath(path: string): string {
  if (path === "/" || path === "/notify") return "/notify";
  if (path === "/hd" || path === "/activity") return "/activity";
  if (path === "/rss" || path === "/notify/rss") return "/notify/rss";
  if (path === "/hd/rss" || path === "/activity/rss") return "/activity/rss";
  if (path.startsWith("/rss/")) return `/notify/rss/${path.slice("/rss/".length)}`;
  if (path.startsWith("/hd/rss/")) return `/activity/rss/${path.slice("/hd/rss/".length)}`;
  return path;
}

function cachedFeedResponse(
  body: string,
  contentType: string,
  updatedAt: string,
  selfUrl: string,
  request: Request,
): Response {
  const etag = `"${idHash(updatedAt + selfUrl + body.length)}"`;
  if (request.headers.get("If-None-Match") === etag) {
    return new Response(null, { status: 304, headers: { ETag: etag } });
  }
  return textResponse(body, contentType, 200, {
    ETag: etag,
    "Cache-Control": "public, max-age=300, stale-while-revalidate=86400",
  });
}

function renderJsonFeed(options: {
  title: string;
  group: SourceGroup;
  slug?: string;
  updatedAt: string;
  baseUrl: string;
  items: Parameters<typeof paginateItems>[0];
  limit: number;
  page: number;
  dedupe: boolean;
}): string {
  const paged = paginateItems(options.items, {
    limit: options.limit,
    page: options.page,
    dedupe: options.dedupe,
  });
  return JSON.stringify({
    title: options.title,
    group: options.group,
    ...(options.slug ? { slug: options.slug } : {}),
    updatedAt: options.updatedAt,
    page: paged.page,
    limit: paged.limit,
    total: paged.total,
    totalPages: paged.totalPages,
    items: paged.items.map((item) => ({
      id: item.id,
      site: item.site,
      siteName: item.siteName,
      title: item.title,
      url: item.url,
      fullUrl: `${options.baseUrl}/full/${encodeURIComponent(item.id)}`,
      date: item.date,
      timestamp: item.timestamp,
      attachment: item.attachment,
    })),
  });
}

async function validToken(provided: string | null, expected: string | undefined): Promise<boolean> {
  if (!provided || !expected) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(provided)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  return crypto.subtle.timingSafeEqual(a, b);
}

async function pollOneSource(
  env: Env,
  source: (typeof SOURCES)[number],
  nowIso: string,
  budget: PageBudget,
): Promise<SiteIndex> {
  let existing: SiteIndex | null = null;
  try {
    existing = await readSite(env.RSS, source.slug);
  } catch (error) {
    console.error(JSON.stringify({ msg: "r2 read failed", slug: source.slug, error: String(error) }));
  }
  const base = existing ?? emptySite(source.slug, source.name, source.url, nowIso);
  const knownIds = new Set(base.items.map((item) => item.id));
  try {
    const raw = await fetchList(source);
    let parsed = parseSource(source, raw, nowIso);

    // Chase history from the saved cursor. Stop as soon as a page contains any
    // already-archived item: that is where our archive meets the site's history.
    // Skip that overlapping page so the next poll doesn't get stuck on it.
    // Cap the page count so a shard stays under the 50-subrequest budget.
    if (source.mode !== "lib" && typeof raw === "string") {
      try {
        const pagination = paginationForSource(source, raw);
        if (pagination) {
          const cursor = await readCursor(env.RSS, source.slug);
          if (!cursor?.done) {
            let page = cursor?.nextPage ?? 1;
            while (page < pagination.totalPages && budget.pagesLeft > 0) {
              const pageUrl = historyPageUrl(source, page, pagination.stem);
              budget.pagesLeft--;
              const pageRaw = await fetchList({ ...source, url: pageUrl });
              if (typeof pageRaw !== "string") break;
              const older = parseSource(source, pageRaw, nowIso, pageUrl);
              parsed = [...parsed, ...older];
              page++;
              if (older.some((item) => knownIds.has(item.id))) break;
            }
            await writeCursor(env.RSS, source.slug, {
              nextPage: page,
              done: page >= pagination.totalPages,
              updatedAt: nowIso,
            });
          }
        }
      } catch (error) {
        // A history page failure must never take down the regular poll.
        console.error(JSON.stringify({ msg: "history page failed", slug: source.slug, error: String(error) }));
      }
    }

    const { items, added } = mergeItems(base.items, parsed);
    const index: SiteIndex = {
      ...base,
      name: source.name,
      url: source.url,
      updatedAt: nowIso,
      health: { ok: true, updatedAt: nowIso, found: parsed.length, added },
      items,
    };
    await writeSite(env.RSS, index);
    return index;
  } catch (error) {
    console.error(JSON.stringify({ msg: "source poll failed", slug: source.slug, error: String(error) }));
    const index: SiteIndex = {
      ...base,
      updatedAt: base.updatedAt,
      health: {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
        updatedAt: nowIso,
        found: 0,
        added: 0,
      },
    };
    await writeSite(env.RSS, index);
    return index;
  }
}

/** One shard = about 5-6 sources. Keeps each invocation under free-plan
 *  limits (50 subrequests / 10 ms CPU). */
async function pollShard(env: Env, shard: number, shardCount: number): Promise<void> {
  const nowIso = new Date().toISOString();
  const sources = SOURCES.filter((_, i) => i % shardCount === shard);
  const byGroup: Record<SourceGroup, SiteIndex[]> = { notify: [], activity: [] };
  const budget: PageBudget = { pagesLeft: HISTORY_PAGE_BUDGET };
  // Small concurrency keeps simultaneous outbound connections <= 6.
  for (let i = 0; i < sources.length; i += 3) {
    const batch = sources.slice(i, i + 3);
    const done = await Promise.all(batch.map((source) => pollOneSource(env, source, nowIso, budget)));
    done.forEach((index, n) => {
      const group = batch[n]?.group ?? "notify";
      byGroup[group].push(index);
    });
  }
  for (const group of ["notify", "activity"] as const) {
    const indexes = byGroup[group];
    if (!indexes.length) continue;
    let all: AllIndex | null = null;
    try {
      all = await readAll(env.RSS, group);
    } catch (error) {
      console.error(JSON.stringify({ msg: "all index read failed", group, error: String(error) }));
    }
    const next = mergeAll(all ?? emptyAll(nowIso), indexes, nowIso);
    await writeAll(env.RSS, next, group);
    console.log(
      JSON.stringify({
        msg: "shard complete",
        shard,
        group,
        sources: indexes.length,
        items: next.items.length,
        failed: indexes.filter((i) => !i.health.ok).map((i) => i.slug),
      }),
    );
  }
}

async function handleFull(request: Request, env: Env, id: string): Promise<Response> {
  const sep = id.indexOf("--");
  if (sep < 0) return jsonResponse({ error: "bad id" }, 400);
  const slug = id.slice(0, sep);
  if (!SOURCE_BY_SLUG.has(slug)) return jsonResponse({ error: "unknown site" }, 404);
  const index = await readSite(env.RSS, slug);
  const item = index?.items.find((i) => i.id === id);
  if (!item) return jsonResponse({ error: "item not found" }, 404);
  if (item.attachment) {
    return Response.redirect(item.url, 302);
  }

  const key = fulltextKey(fulltextCacheKey(item));
  let html = await readFulltext(env.RSS, key);
  let cached = html !== null;
  if (!html) {
    html = await fetchArticle(item);
    await writeFulltext(env.RSS, key, html);
  }
  return textResponse(html, "text/html; charset=utf-8", 200, {
    "Cache-Control": `public, max-age=86400${cached ? "" : ", stale-while-revalidate=604800"}`,
    "X-Fulltext-Cache": cached ? "hit" : "miss",
  });
}

function groupLabel(group: SourceGroup): string {
  return group === "activity" ? "学术活动" : "通知公告";
}

function groupIndex(group: SourceGroup): string {
  return group === "activity" ? "/activity" : "/notify";
}

function groupRss(group: SourceGroup): string {
  return group === "activity" ? "/activity/rss" : "/notify/rss";
}

type FeedFormat = "rss" | "json";

async function serveMergedFeed(
  request: Request,
  env: Env,
  group: SourceGroup,
  selfUrl: string,
  base: string,
  limit: number,
  page: number,
  format: FeedFormat = "rss",
): Promise<Response> {
  const all = await readAll(env.RSS, group);
  if (!all) {
    return jsonResponse(
      { error: `尚未抓取任何${groupLabel(group)}，请先运行 Cron 或 /admin/poll?shard=0` },
      503,
    );
  }
  const title = `湖南农业大学${groupLabel(group)}（全校合并）`;
  if (format === "json") {
    const body = renderJsonFeed({
      title,
      group,
      updatedAt: all.updatedAt,
      baseUrl: base,
      items: all.items,
      limit,
      page,
      dedupe: true,
    });
    return cachedFeedResponse(body, "application/json; charset=utf-8", all.updatedAt, selfUrl, request);
  }
  const xml = renderRss({
    title,
    link: `${base}${groupIndex(group)}`,
    description: `${SOURCES_BY_GROUP[group].length} 个站点${groupLabel(group)}聚合，按发布时间排序`,
    selfUrl,
    baseUrl: base,
    items: all.items,
    limit,
    page,
    pagingBase: `${base}${groupRss(group)}`,
    dedupe: true,
  });
  return cachedFeedResponse(xml, RSS_TYPE, all.updatedAt, selfUrl, request);
}

async function serveSiteFeed(
  request: Request,
  env: Env,
  group: SourceGroup,
  slug: string,
  selfUrl: string,
  base: string,
  limit: number,
  page: number,
  shardCount: number,
  format: FeedFormat = "rss",
): Promise<Response> {
  const source = SOURCE_BY_SLUG.get(slug);
  if (!source || (source.group ?? "notify") !== group) {
    return jsonResponse({ error: "unknown site" }, 404);
  }
  const site = await readSite(env.RSS, slug);
  if (!site) {
    const shard = SOURCES.findIndex((s) => s.slug === slug) % shardCount;
    return jsonResponse(
      { error: "该站点尚未抓取", slug, shard, hint: `/admin/poll?shard=${shard}` },
      404,
    );
  }
  if (!site.items.length && !site.health.ok) {
    return jsonResponse(
      { error: "抓取失败且没有历史数据", slug, detail: site.health.error },
      503,
    );
  }
  const title = `湖南农业大学 - ${source.name} - ${groupLabel(group)}`;
  if (format === "json") {
    const body = renderJsonFeed({
      title,
      group,
      slug,
      updatedAt: site.updatedAt,
      baseUrl: base,
      items: site.items,
      limit,
      page,
      dedupe: false,
    });
    return cachedFeedResponse(body, "application/json; charset=utf-8", site.updatedAt, selfUrl, request);
  }
  const xml = renderRss({
    title,
    link: source.url,
    description: `${source.name} ${groupLabel(group)}归档（共 ${site.items.length} 条）`,
    selfUrl,
    baseUrl: base,
    items: site.items,
    limit,
    page,
    pagingBase: `${base}${groupRss(group)}/${slug}`,
    dedupe: false,
  });
  return cachedFeedResponse(xml, RSS_TYPE, site.updatedAt, selfUrl, request);
}

function indexPage(base: string, group: SourceGroup): Response {
  const index = groupIndex(group);
  const rss = groupRss(group);
  const label = groupLabel(group);
  const rows = SOURCES_BY_GROUP[group].map(
    (s) =>
      `<li><a href="${base}${rss}/${escapeXml(s.slug)}">${escapeXml(s.name)}</a> <span>${escapeXml(s.slug)}</span></li>`,
  ).join("\n");
  const cross = group === "activity"
    ? `<p><a href="${base}/notify">← 通知公告 RSS</a></p>`
    : `<p><a href="${base}/activity">学术活动 RSS →</a></p>`;
  return textResponse(
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>湖南农业大学${label} RSS</title><link rel="canonical" href="${base}${index}"><link rel="alternate" type="application/rss+xml" title="${label}（全校合并）" href="${base}${rss}"><style>body{max-width:760px;margin:32px auto;padding:0 16px;font:15px/1.6 -apple-system,"PingFang SC",sans-serif;color:#222}li{margin:4px 0}span{color:#888;font-size:12px}a{color:#0969da}</style></head><body><h1>湖南农业大学${label} RSS</h1><p><a href="${base}${rss}">全校合并 RSS</a> · <a href="${base}/status">状态</a> · <a href="${base}/sources">源列表</a></p>${cross}<h2>按站点订阅</h2><ul>${rows}</ul></body></html>`,
    "text/html; charset=utf-8",
  );
}

async function handleRequest(request: Request, env: Env): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const base = baseUrl(request);
  try {
    if (path === "/" || path === "/notify") return indexPage(base, "notify");
    if (path === "/hd" || path === "/activity") return indexPage(base, "activity");
    if (path === "/sources") return jsonResponse(SOURCES);
    if (path === "/status") {
      const [notify, activity] = await Promise.all([
        readAll(env.RSS, "notify"),
        readAll(env.RSS, "activity"),
      ]);
      return jsonResponse({
        notify: { updatedAt: notify?.updatedAt ?? null, items: notify?.items.length ?? 0 },
        activity: { updatedAt: activity?.updatedAt ?? null, items: activity?.items.length ?? 0 },
        sites: SOURCES.length,
        health: { ...(notify?.health ?? {}), ...(activity?.health ?? {}) },
      });
    }
    const shardCount = Number(env.SHARD_COUNT ?? 12) || 12;
    const limit = limitFrom(url.searchParams);
    const page = pageFrom(url.searchParams);
    const selfUrl = feedSelfUrl(base, path, limit, page);
    if (path === "/rss" || path === "/notify/rss") {
      return await serveMergedFeed(request, env, "notify", selfUrl, base, limit, page, "rss");
    }
    if (path === "/notify/json") {
      return await serveMergedFeed(request, env, "notify", selfUrl, base, limit, page, "json");
    }
    if (path === "/hd/rss" || path === "/activity/rss") {
      return await serveMergedFeed(request, env, "activity", selfUrl, base, limit, page, "rss");
    }
    if (path === "/activity/json") {
      return await serveMergedFeed(request, env, "activity", selfUrl, base, limit, page, "json");
    }
    if (path.startsWith("/rss/") || path.startsWith("/notify/rss/")) {
      const prefix = path.startsWith("/notify/rss/") ? "/notify/rss/" : "/rss/";
      return await serveSiteFeed(
        request, env, "notify", path.slice(prefix.length), selfUrl, base, limit, page, shardCount, "rss",
      );
    }
    if (path.startsWith("/notify/json/")) {
      return await serveSiteFeed(
        request, env, "notify", path.slice("/notify/json/".length), selfUrl, base, limit, page, shardCount, "json",
      );
    }
    if (path.startsWith("/hd/rss/") || path.startsWith("/activity/rss/")) {
      const prefix = path.startsWith("/activity/rss/") ? "/activity/rss/" : "/hd/rss/";
      return await serveSiteFeed(
        request, env, "activity", path.slice(prefix.length), selfUrl, base, limit, page, shardCount, "rss",
      );
    }
    if (path.startsWith("/activity/json/")) {
      return await serveSiteFeed(
        request, env, "activity", path.slice("/activity/json/".length), selfUrl, base, limit, page, shardCount, "json",
      );
    }
    if (path.startsWith("/full/")) {
      return await handleFull(request, env, decodeURIComponent(path.slice("/full/".length)));
    }
    if (path === "/admin/poll") {
      if (!(await validToken(url.searchParams.get("token"), env.ADMIN_TOKEN))) {
        return jsonResponse({ error: "not found" }, 404);
      }
      const shardCount = Number(env.SHARD_COUNT ?? 12) || 12;
      const raw = url.searchParams.get("shard");
      const shard = raw === null
        ? Math.floor(new Date().getUTCMinutes() / 5) % shardCount
        : Number(raw) % shardCount;
      await pollShard(env, shard, shardCount);
      return jsonResponse({ ok: true, shard, shardCount });
    }
    return jsonResponse({ error: "not found" }, 404);
  } catch (error) {
    console.error(
      JSON.stringify({
        msg: "request failed",
        path,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return jsonResponse({ error: "internal error" }, 500);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return withCors(await handleRequest(request, env));
  },

  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    const shardCount = Number(env.SHARD_COUNT ?? 12) || 12;
    const minute = new Date(controller.scheduledTime).getUTCMinutes();
    const shard = Math.floor(minute / 5) % shardCount;
    await pollShard(env, shard, shardCount);
  },
} satisfies ExportedHandler<Env>;
