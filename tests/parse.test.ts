import assert from "node:assert/strict";
import test from "node:test";
import type { Source } from "../src/sources";
import {
  historyPageUrl,
  paginationFromHtml,
  parseLib,
  parseListHtml,
  parseSource,
} from "../src/parse";

const source: Source = {
  slug: "jjxy",
  name: "继续教育学院",
  url: "https://jjxy.hunau.edu.cn/xwgg/tzgg/",
};

const NOW = "2026-12-08T10:00:00.000Z";

test("parseListHtml extracts article links, titles and dates", () => {
  const html = `
    <ul>
      <li><a href="/xwgg/tzgg/202612/t20261201_123.html" title="关于2026年冬季考试安排的通知">冬季考试安排通知</a>
          <span>2026-12-01</span></li>
    </ul>`;
  const items = parseListHtml(source, html, source.url, NOW);
  assert.equal(items.length, 1);
  assert.equal(items[0]!.title, "关于2026年冬季考试安排的通知");
  assert.equal(items[0]!.date, "2026-12-01");
  assert.equal(items[0]!.site, "jjxy");
  assert.equal(items[0]!.id, `jjxy--${items[0]!.id.split("--")[1]}`);
});

test("parseListHtml skips nav links, mailto and off-domain URLs", () => {
  const html = `
    <a class="nav" href="/xwgg/tzgg/202612/t20261201_111.html">导航</a>
    <a href="mailto:a@b.com">邮件</a>
    <a href="https://example.com/202612/t20261201_222.html">外站</a>
    <a href="/xwgg/tzgg/202612/t20261201_333.html">正常通知标题</a>`;
  const items = parseListHtml(source, html, source.url, NOW);
  assert.equal(items.length, 1);
  assert.equal(items[0]!.title, "正常通知标题");
});

test("parseListHtml marks attachments and keeps their links", () => {
  const html = `<a href="/xwgg/tzgg/202612/P020260101123456.pdf">附件通知标题</a>`;
  const items = parseListHtml(source, html, source.url, NOW);
  assert.equal(items.length, 1);
  assert.equal(items[0]!.attachment, true);
});

test("parseListHtml deduplicates repeated links", () => {
  const link = `<a href="/xwgg/tzgg/202612/t20261201_123.html">重复通知标题</a>`;
  assert.equal(parseListHtml(source, link + link, source.url, NOW).length, 1);
});

test("parseLib reads the library JSON payload", () => {
  const libSource: Source = {
    slug: "lib",
    name: "图书馆",
    url: "https://lib.hunau.edu.cn/",
    mode: "lib",
    lib: { appId: "60680", engineInstanceId: "153820", typeId: "2137301" },
  };
  const payload = {
    data: { datas: { datas: [
      { id: 42, "1": { value: "图书馆开放时间调整" }, "6": { value: "2026-12-01 10:00" } },
    ] } },
  };
  const items = parseLib(libSource, payload, NOW);
  assert.equal(items.length, 1);
  assert.equal(items[0]!.title, "图书馆开放时间调整");
  assert.equal(items[0]!.date, "2026-12-01");
});

test("parseSource honors an explicit pageUrl for history pages", () => {
  const generic: Source = { ...source, slug: "generic-demo" };
  const withInclude: Source = { ...generic, include: "/index_\\d+\\.html|/t20\\d{6}_" };
  const html = `<a href="index_1.html">相对链接通知标题</a>`;
  const page = "https://jjxy.hunau.edu.cn/xwgg/tzgg/index_1.html";
  const items = parseSource(withInclude, html, NOW, page);
  assert.equal(items.length, 1);
  assert.equal(items[0]!.url, "https://jjxy.hunau.edu.cn/xwgg/tzgg/index_1.html");
});

test("paginationFromHtml reads TRS countPage", () => {
  assert.deepEqual(paginationFromHtml("var countPage = 24;"), {
    totalPages: 24, stem: "index",
  });
});

test("paginationFromHtml reads countPage without a trailing semicolon", () => {
  assert.deepEqual(paginationFromHtml("var countPage = 3//共多少页"), {
    totalPages: 3, stem: "index",
  });
});

test("paginationFromHtml reads createPageHTML5 (jwc style)", () => {
  assert.deepEqual(
    paginationFromHtml('wcmUtil.createPageHTML5("58", "0", "index", "html");'),
    { totalPages: 58, stem: "index" },
  );
});

test("paginationFromHtml reads div_cutPage attributes", () => {
  assert.deepEqual(
    paginationFromHtml('<div class="div_cutPage" _pageCount = "58" _pageName = "list">'),
    { totalPages: 58, stem: "list" },
  );
});

test("paginationFromHtml ignores single-page and unpaginated sites", () => {
  assert.equal(paginationFromHtml("var countPage = 1;"), null);
  assert.equal(paginationFromHtml("<html>no pagination</html>"), null);
});

test("historyPageUrl builds index_N.html next to the source page", () => {
  assert.equal(historyPageUrl(source, 0), source.url);
  assert.equal(
    historyPageUrl(source, 2),
    "https://jjxy.hunau.edu.cn/xwgg/tzgg/index_2.html",
  );
});

test("historyPageUrl honors a custom stem", () => {
  assert.equal(
    historyPageUrl(source, 3, "list"),
    "https://jjxy.hunau.edu.cn/xwgg/tzgg/list_3.html",
  );
});
