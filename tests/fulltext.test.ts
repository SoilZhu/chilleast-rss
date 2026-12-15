import assert from "node:assert/strict";
import test from "node:test";
import type { FeedItem } from "../src/types";
import {
  dropLeadingTitle,
  findContent,
  fulltextCacheKey,
  sanitize,
  stripNoiseBlocks,
  stripNoiseInline,
  wrapFulltext,
} from "../src/fulltext";

const ARTICLE = "https://jjxy.hunau.edu.cn/xwgg/tzgg/202612/t20261201_123.html";

const item: FeedItem = {
  id: "jjxy--abc",
  site: "jjxy",
  siteName: "继续教育学院",
  title: "关于考试安排的通知",
  url: ARTICLE,
  date: "2026-12-01",
  timestamp: Date.parse("2026-12-01T00:00:00+08:00"),
  attachment: false,
  firstSeen: "2026-12-01T02:00:00.000Z",
  updatedAt: "2026-12-01T02:00:00.000Z",
};

test("findContent prefers the editor container", () => {
  const html = `<div class="trs_editor_view"><p>正文内容在这里，足够长以通过长度检查。</p></div>`;
  assert.match(findContent(html), /正文内容在这里/);
});

test("findContent falls back to paragraphs", () => {
  const html = `<html><body><p>第一段正文内容。</p><p>第二段正文内容。</p></body></html>`;
  assert.match(findContent(html), /第一段正文内容/);
});

test("sanitize removes scripts and event handlers, keeps links", () => {
  const dirty = `<p onclick="alert(1)">正文</p><script>bad()</script><a href="/a.html">链接</a>`;
  const clean = sanitize(dirty, ARTICLE);
  assert.doesNotMatch(clean, /<script/);
  assert.doesNotMatch(clean, /onclick/);
  assert.match(clean, /href="https:\/\/jjxy\.hunau\.edu\.cn\/a\.html"/);
});

test("sanitize preserves javascript: hrefs without rewriting them", () => {
  const clean = sanitize(`<a href="javascript:void(0)">x</a>`, ARTICLE);
  assert.match(clean, /href="javascript:void\(0\)"/);
});

test("stripNoiseBlocks removes whole metadata spans", () => {
  const html = `<div><span>【作者】张三</span><p>真正的正文内容</p></div>`;
  const clean = stripNoiseBlocks(html);
  assert.doesNotMatch(clean, /作者/);
  assert.match(clean, /真正的正文内容/);
});

test("stripNoiseInline keeps sentences that merely mention a time", () => {
  assert.equal(stripNoiseInline("<p>会议时间：下周三下午三点</p>"), "<p>会议时间：下周三下午三点</p>");
  assert.equal(stripNoiseInline("<p>【编辑】张三</p>正文"), "<p></p>正文");
});

test("dropLeadingTitle removes a repeated title paragraph", () => {
  const body = `<p>关于考试安排的通知</p><p>正文第一段内容。</p>`;
  assert.equal(dropLeadingTitle(body, item.title), "<p>正文第一段内容。</p>");
});

test("dropLeadingTitle keeps body when first paragraph is not the title", () => {
  const body = `<p>正文第一段内容。</p>`;
  assert.equal(dropLeadingTitle(body, item.title), body);
});

test("fulltextCacheKey hashes the canonical URL", () => {
  assert.equal(fulltextCacheKey(item), fulltextCacheKey({ ...item, title: "changed" }));
  assert.notEqual(fulltextCacheKey(item), fulltextCacheKey({ ...item, url: ARTICLE + "?x=1" }));
});

test("wrapFulltext builds a standalone document with title and source link", () => {
  const html = wrapFulltext(item, "<p>正文</p>");
  assert.match(html, /<!doctype html>/);
  assert.match(html, /<title>关于考试安排的通知<\/title>/);
  assert.match(html, /原文链接/);
  assert.match(html, /<article class="body">/);
});
