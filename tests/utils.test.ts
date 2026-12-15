import assert from "node:assert/strict";
import test from "node:test";
import {
  canonicalUrl,
  cdata,
  dateFromHtml,
  dateFromUrl,
  decodeEntities,
  escapeXml,
  idHash,
  rfc822,
  stripTags,
} from "../src/utils";

test("decodeEntities handles numeric, hex and named entities", () => {
  assert.equal(decodeEntities("A&amp;B&#x4E2D;&#20013;&nbsp;C"), "A&B中中 C");
  assert.equal(decodeEntities("&unknown;"), "&unknown;");
});

test("stripTags drops markup and collapses whitespace", () => {
  assert.equal(stripTags("<p> Hello&nbsp; <b>world</b> </p>"), "Hello world");
  assert.equal(stripTags("a<br/>b"), "a b");
});

test("canonicalUrl strips hash and forces https", () => {
  assert.equal(
    canonicalUrl("http://example.com/a?x=1#frag"),
    "https://example.com/a?x=1",
  );
});

test("idHash is deterministic and stable-length", () => {
  const a = idHash("abc");
  assert.equal(a, idHash("abc"));
  assert.notEqual(a, idHash("abd"));
  assert.match(a, /^[0-9a-f]{16}$/);
});

test("escapeXml and cdata protect XML special characters", () => {
  assert.equal(escapeXml(`<a href="x">&'`), "&lt;a href=&quot;x&quot;&gt;&amp;&apos;");
  assert.equal(cdata("a]]>b"), "<![CDATA[a]]]]><![CDATA[>b]]>");
});

test("dateFromUrl parses tYYYYMMDD article paths", () => {
  assert.deepEqual(dateFromUrl("/info/202606/t20260603_123.html"), {
    date: "2026-06-03",
    timestamp: Date.parse("2026-06-03T00:00:00+08:00"),
  });
  assert.equal(dateFromUrl("/info/no-date.html"), null);
});

test("dateFromHtml handles the em-MM.DD-YYYY form used by the main site", () => {
  const got = dateFromHtml("<span><em>12.08</em>2026</span>");
  assert.equal(got?.date, "2026-12-08");
});

test("dateFromHtml handles plain YYYY-MM-DD", () => {
  assert.equal(dateFromHtml("<td>2026-12-08 10:31</td>")?.date, "2026-12-08");
});

test("dateFromHtml rejects impossible dates", () => {
  assert.equal(dateFromHtml("<td>2026-13-45</td>"), null);
});

test("rfc822 emits GMT timestamps", () => {
  assert.equal(rfc822(Date.parse("2026-12-08T00:00:00Z")), "Tue, 08 Dec 2026 00:00:00 GMT");
});
