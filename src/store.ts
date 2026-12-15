import type { SourceGroup } from "./sources";
import type { AllIndex, FeedItem, SiteHealth, SiteIndex } from "./types";

export interface PollCursor {
  /** Next zero-based history page to fetch. 1 means page index_1.html. */
  nextPage: number;
  /** True once the last advertised page has been reached. */
  done: boolean;
  updatedAt: string;
}

const JSON_META = { contentType: "application/json; charset=utf-8" };
const HTML_META = { contentType: "text/html; charset=utf-8" };

export const siteKey = (slug: string): string => `sites/${slug}.json`;
/** Canonical R2 keys for the two merged indexes. */
export const allKey = (group: SourceGroup = "notify"): string =>
  group === "activity" ? "all/activity.json" : "all/notify.json";
/** Keys written by older versions, still readable so an upgrade keeps the archive. */
const legacyAllKey = (group: SourceGroup): string =>
  group === "activity" ? "all/hd.json" : "_all.json";
export const fulltextKey = (hash: string): string => `fulltext/${hash}.html`;
export const cursorKey = (slug: string): string => `_cursor/${slug}.json`;

async function getJson<T>(bucket: R2Bucket, key: string): Promise<T | null> {
  const object = await bucket.get(key);
  if (!object) return null;
  return (await object.json()) as T;
}

async function putJson(bucket: R2Bucket, key: string, value: unknown): Promise<void> {
  await bucket.put(key, JSON.stringify(value), { httpMetadata: JSON_META });
}

export function readSite(bucket: R2Bucket, slug: string): Promise<SiteIndex | null> {
  return getJson<SiteIndex>(bucket, siteKey(slug));
}

export function writeSite(bucket: R2Bucket, index: SiteIndex): Promise<void> {
  return putJson(bucket, siteKey(index.slug), index);
}

export async function readAll(
  bucket: R2Bucket,
  group: SourceGroup = "notify",
): Promise<AllIndex | null> {
  const current = await getJson<AllIndex>(bucket, allKey(group));
  if (current) return current;
  // Fall back to the pre-rename key; the next cron write migrates it.
  return await getJson<AllIndex>(bucket, legacyAllKey(group));
}

export function writeAll(
  bucket: R2Bucket,
  index: AllIndex,
  group: SourceGroup = "notify",
): Promise<void> {
  return putJson(bucket, allKey(group), index);
}

export function readCursor(bucket: R2Bucket, slug: string): Promise<PollCursor | null> {
  return getJson<PollCursor>(bucket, cursorKey(slug));
}

export function writeCursor(bucket: R2Bucket, slug: string, cursor: PollCursor): Promise<void> {
  return putJson(bucket, cursorKey(slug), cursor);
}

export async function readFulltext(bucket: R2Bucket, key: string): Promise<string | null> {
  const object = await bucket.get(key);
  return object ? await object.text() : null;
}

export async function writeFulltext(bucket: R2Bucket, key: string, html: string): Promise<void> {
  await bucket.put(key, html, { httpMetadata: HTML_META });
}

export function emptySite(slug: string, name: string, url: string, nowIso: string): SiteIndex {
  return {
    slug,
    name,
    url,
    updatedAt: nowIso,
    health: { ok: true, updatedAt: nowIso, found: 0, added: 0 },
    items: [],
  };
}

export function emptyAll(nowIso: string): AllIndex {
  return { updatedAt: nowIso, items: [], health: {} };
}

export const ALL_INDEX_MAX_ITEMS = 2000;

function compareItems(a: FeedItem, b: FeedItem): number {
  if (b.timestamp !== a.timestamp) return b.timestamp - a.timestamp;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function mergeItems(existing: FeedItem[], incoming: FeedItem[]): { items: FeedItem[]; added: number } {
  const map = new Map(existing.map((item) => [item.id, item]));
  let added = 0;
  for (const item of incoming) {
    const old = map.get(item.id);
    if (old) {
      // Keep firstSeen so the archive remembers when we first saw the notice.
      item.firstSeen = old.firstSeen;
      if (old.title !== item.title || old.date !== item.date || old.url !== item.url) {
        item.updatedAt = item.updatedAt || new Date().toISOString();
      }
    } else {
      added++;
    }
    map.set(item.id, item);
  }
  const items = [...map.values()].sort(compareItems);
  return { items, added };
}

export function mergeAll(
  existing: AllIndex,
  siteIndexes: SiteIndex[],
  nowIso: string,
  maxItems = ALL_INDEX_MAX_ITEMS,
): AllIndex {
  const map = new Map(existing.items.map((item) => [item.id, item]));
  const health: Record<string, SiteHealth> = { ...existing.health };
  for (const index of siteIndexes) {
    for (const item of index.items) map.set(item.id, item);
    health[index.slug] = index.health;
  }
  const sorted = [...map.values()].sort(compareItems);
  return {
    updatedAt: nowIso,
    items: maxItems > 0 ? sorted.slice(0, maxItems) : sorted,
    health,
  };
}
