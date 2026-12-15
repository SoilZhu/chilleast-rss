import assert from "node:assert/strict";
import test from "node:test";
import { renderRss } from "../src/rss";
import type { FeedItem } from "../src/types";

function item(n: number): FeedItem {
  return {
    id: `site--${n}`,
    site: "jjxy",
    siteName: "继续教育学院",
    title: `通知标题 ${n}`,
    url: `https://jjxy.hunau.edu.cn/2026/t20260101_${n}.html`,
    date: "2026-01-01",
    timestamp: Date.parse("2026-01-01T00:00:00+08:00") + n,
    attachment: false,
    firstSeen: "2026-01-01T02:00:00.000Z",
    updatedAt: "2026-01-01T02:00:00.000Z",
  };
}

const items = Array.from({ length: 25 }, (_, i) => item(i));
const base = {
  title: "测试 feed",
  link: "https://example.com/notify",
  description: "测试",
  baseUrl: "https://example.com",
  pagingBase: "https://example.com/notify/rss",
  dedupe: false,
};

test("default page renders first limit items", () => {
  const xml = renderRss({ ...base, items, limit: 10, page: 1, selfUrl: "https://example.com/notify/rss?limit=10&page=1" });
  assert.equal((xml.match(/<item>/g) ?? []).length, 10);
  assert.match(xml, /通知标题 0/);
  assert.doesNotMatch(xml, /通知标题 10/);
});

test("page=2 renders the next slice", () => {
  const xml = renderRss({ ...base, items, limit: 10, page: 2, selfUrl: "https://example.com/notify/rss?limit=10&page=2" });
  assert.equal((xml.match(/<item>/g) ?? []).length, 10);
  assert.match(xml, /通知标题 10/);
  assert.doesNotMatch(xml, /通知标题 0<\/title>/);
});

test("last page renders the remainder", () => {
  const xml = renderRss({ ...base, items, limit: 10, page: 3, selfUrl: "https://example.com/notify/rss?limit=10&page=3" });
  assert.equal((xml.match(/<item>/g) ?? []).length, 5);
  assert.match(xml, /通知标题 24/);
});

test("out-of-range page clamps to last page", () => {
  const xml = renderRss({ ...base, items, limit: 10, page: 99, selfUrl: "url" });
  assert.equal((xml.match(/<item>/g) ?? []).length, 5);
});

test("limit=0 ignores page and renders all items", () => {
  const xml = renderRss({ ...base, items, limit: 0, page: 5, selfUrl: "url" });
  assert.equal((xml.match(/<item>/g) ?? []).length, 25);
  assert.doesNotMatch(xml, /rel="next"/);
});

test("paging emits first/next/last links with correct URLs", () => {
  const xml = renderRss({ ...base, items, limit: 10, page: 1, selfUrl: "url" });
  assert.match(xml, /href="https:\/\/example\.com\/notify\/rss\?limit=10&amp;page=1" rel="first"/);
  assert.match(xml, /href="https:\/\/example\.com\/notify\/rss\?limit=10&amp;page=2" rel="next"/);
  assert.match(xml, /href="https:\/\/example\.com\/notify\/rss\?limit=10&amp;page=3" rel="last"/);
  assert.doesNotMatch(xml, /rel="prev"/);
});

test("middle page has both prev and next", () => {
  const xml = renderRss({ ...base, items, limit: 10, page: 2, selfUrl: "url" });
  assert.match(xml, /page=1" rel="prev"/);
  assert.match(xml, /page=3" rel="next"/);
});

test("last page has prev but no next", () => {
  const xml = renderRss({ ...base, items, limit: 10, page: 3, selfUrl: "url" });
  assert.match(xml, /page=2" rel="prev"/);
  assert.doesNotMatch(xml, /rel="next"/);
});

test("single page emits no navigation links", () => {
  const xml = renderRss({ ...base, items: items.slice(0, 3), limit: 10, page: 1, selfUrl: "url" });
  assert.doesNotMatch(xml, /rel="(first|prev|next|last)"/);
});

test("dedupe happens before paging so pages stay consistent", () => {
  const dupes = [item(1), item(1), item(2), item(3)];
  const xml = renderRss({ ...base, items: dupes, limit: 2, page: 2, selfUrl: "url", dedupe: true });
  assert.equal((xml.match(/<item>/g) ?? []).length, 1);
  assert.match(xml, /通知标题 3/);
});
