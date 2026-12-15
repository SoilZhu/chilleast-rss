import assert from "node:assert/strict";
import test from "node:test";
import { emptyAll, mergeAll, mergeItems } from "../src/store";
import type { FeedItem, SiteIndex } from "../src/types";

function makeItem(site: string, n: number, ts: number): FeedItem {
  return {
    id: `${site}--${n}`,
    site,
    siteName: site,
    title: `标题 ${n}`,
    url: `https://${site}.hunau.edu.cn/t20260101_${n}.html`,
    date: "2026-01-01",
    timestamp: ts,
    attachment: false,
    firstSeen: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

test("mergeItems sorts descending by timestamp then ascending by id", () => {
  const { items } = mergeItems(
    [makeItem("jjxy", 2, 100), makeItem("jjxy", 1, 100)],
    [makeItem("jjxy", 3, 200)],
  );
  assert.deepEqual(items.map((i) => i.id), ["jjxy--3", "jjxy--1", "jjxy--2"]);
});

test("mergeAll caps merged index to maxItems while keeping newest", () => {
  const site: SiteIndex = {
    slug: "jjxy",
    name: "继续教育学院",
    url: "https://jjxy.hunau.edu.cn/xwgg/tzgg/",
    updatedAt: "2026-01-01T00:00:00.000Z",
    health: { ok: true, updatedAt: "2026-01-01T00:00:00.000Z", found: 5, added: 5 },
    items: [1, 2, 3, 4, 5].map((n) => makeItem("jjxy", n, n * 100)),
  };
  const merged = mergeAll(emptyAll("2026-01-01T00:00:00.000Z"), [site], "2026-01-01T00:00:00.000Z", 3);
  assert.deepEqual(merged.items.map((i) => i.id), ["jjxy--5", "jjxy--4", "jjxy--3"]);
});
