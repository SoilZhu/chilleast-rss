import assert from "node:assert/strict";
import test from "node:test";
import { parseSource, paginationForSource } from "../src/parse";
import { SITE_RULES } from "../src/rules";
import { SOURCE_BY_SLUG, SOURCES } from "../src/sources";

const NOW = "2026-12-18T00:00:00.000Z";
const notices = SOURCES.filter((s) => (s.group ?? "notify") === "notify");

function parse(slug: string, html: string) {
  const source = SOURCE_BY_SLUG.get(slug);
  assert.ok(source, `missing source ${slug}`);
  return parseSource(source, html, NOW);
}

test("every notice source has its own rule", () => {
  assert.equal(notices.length, 47);
  for (const source of notices) {
    assert.ok(SITE_RULES[source.slug], `missing rule for ${source.slug}`);
    assert.ok(source.rule, `rule not attached to ${source.slug}`);
  }
  assert.equal(Object.keys(SITE_RULES).length, 47);
});

test("jjxy skips its category placeholder link and keeps attachment items", () => {
  const html = `<div class="article_list"><ul>
    <li><span class="date">发布时间：2026-11-19</span><a href="./ " target="_blank">[通知公告]</a>
      <a href="./202611/t20261119_534480.html" target="_blank">关于做好毕业工作的通知 <span class="newimg"></span></a></li>
    <li><span class="date">发布时间：2026-08-27</span><a href="./ " target="_blank">[通知公告]</a>
      <a href="./202608/P020261027386264312140.jpg" target="_blank">2026年成人高等教育招生简章 <span class="newimg"></span></a></li>
  </ul></div>`;
  const items = parse("jjxy", html);
  assert.equal(items.length, 2);
  assert.equal(items[0]!.title, "关于做好毕业工作的通知");
  assert.equal(items[0]!.date, "2026-11-19");
  assert.equal(items[1]!.title, "2026年成人高等教育招生简章");
  assert.equal(items[1]!.attachment, true);
});

test("jyxy takes date from .day/.month rather than the stale URL year", () => {
  const html = `<div class="news-list"><ul><li><div class="news-item">
    <div class="news-date"><span class="day">08</span><span class="month">2026-03</span></div>
    <div class="news-content"><h3><a href="./202310/t20231011_193889.html" target="_blank" title="教育学院招聘启事">教育学院招聘启事</a></h3></div>
  </div></li></ul></div>`;
  const items = parse("jyxy", html);
  assert.equal(items.length, 1);
  assert.equal(items[0]!.date, "2026-03-08");
  assert.equal(items[0]!.title, "教育学院招聘启事");
});

test("eco reads split date cells and normalizes line breaks in Chinese titles", () => {
  const html = `<div class="collection"><div class="single_one">
    <div class="date"><p>2026/12/</p><p class="date_day">11</p></div>
    <div class="content"><p><a href="./202612/t20261211_537156.html" target="_blank" title="经济学院 2026 年秋季学期本科生
转专业工作实施细则">经济学院 2026 年秋季学期本科生
转专业工作实施细则</a></p></div>
  </div><div class="cutPage">`;
  const items = parse("eco", html);
  assert.equal(items.length, 1);
  assert.equal(items[0]!.date, "2026-12-11");
  assert.equal(items[0]!.title, "经济学院 2026 年秋季学期本科生转专业工作实施细则");
});

test("design reads the custom headline blocks", () => {
  const html = `<div class="headline-wrap">
    <a class="headline-new" href="./202612/t20261211_537145.html">
      <div class="headline-title">关于2026年秋季学期转专业工作的通知</div>
      <div class="headline-date">12.11</div>
      <div class="headline-year">2026</div>
    </a>
  </div><div align="right" class="fenye">`;
  const items = parse("design", html);
  assert.equal(items.length, 1);
  assert.equal(items[0]!.date, "2026-12-11");
  assert.equal(items[0]!.title, "关于2026年秋季学期转专业工作的通知");
});

test("gxy combines month-day text with the year from the URL directory", () => {
  const html = `<div class="article_list"><ul><li>
    <span class="date">12月08日</span>
    <a href="./202612/t20261208_536895.html" title="2026年秋季学期转专业实施细则">2026年秋季学期转专业实施细则</a>
  </li></ul></div>`;
  const items = parse("gxy", html);
  assert.equal(items.length, 1);
  assert.equal(items[0]!.date, "2026-12-08");
});

test("inc reads title from h4 and split h3/h6 date", () => {
  const html = `<section class="news"><ul class="list20"><li data-aos="fade-up">
    <a href="./202604/t20260408_515008.html" target="_blank" class="a flex">
      <div class="time"><h3>08</h3><h6>2026-04</h6></div>
      <div class="txt"><h4 class="l2 h4s2">湖南农业大学「火山杯」AI 智能体创新设计大赛</h4></div>
    </a></li></ul></section>`;
  const items = parse("inc", html);
  assert.equal(items.length, 1);
  assert.equal(items[0]!.date, "2026-04-08");
  assert.equal(items[0]!.title, "湖南农业大学「火山杯」AI 智能体创新设计大赛");
});

test("bwc reads table rows with nested category anchors", () => {
  const html = `<div style="width:786px; height:auto; float:left;">
    <table><tr>
      <td><a href="./202611/t20261116_534259.html" target="_blank"><font color="#999999">[<a href="./" title="通知公告">通知公告</a>]</font> <a href="./202611/t20261116_534259.html">关于消防安全检查的通告</a></a></td>
      <td><font color="#999999">11月16日</font></td>
    </tr></table>
  </div><SCRIPT LANGUAGE="JavaScript">`;
  const items = parse("bwc", html);
  assert.equal(items.length, 1);
  assert.equal(items[0]!.title, "关于消防安全检查的通告");
  assert.equal(items[0]!.date, "2026-11-16");
});

test("dag reads List_Title blocks", () => {
  const html = `<div class="BigMainBody"><div class="List_Title">
    <div class="List_title_text"><img src="x.gif" />&nbsp; <a href="./202606/t20260622_522289.html">关于做好毕业生档案转递工作的通知</a></div>
    <div class="List_title_data">2026/06/22</div>
  </div></div><SCRIPT LANGUAGE="JavaScript">`;
  const items = parse("dag", html);
  assert.equal(items.length, 1);
  assert.equal(items[0]!.date, "2026-06-22");
  assert.equal(items[0]!.title, "关于做好毕业生档案转递工作的通知");
});

test("zs reads table.line rows and the 发布时间 text", () => {
  const html = `<table width="97%" height="29" class="line"><tbody><tr>
    <td><a style="font-size:12px;" href="./202607/t20260723_524948.html" target="_blank" title="湖南农业大学2026年本科录取进展（持续更新）">
      湖南农业大学2026年本科录取进展（持续更新）
    </a><font> 发布时间：2026/07/23</font></td>
  </tr></tbody></table>`;
  const items = parse("zs", html);
  assert.equal(items.length, 1);
  assert.equal(items[0]!.date, "2026-07-23");
  assert.equal(items[0]!.title, "湖南农业大学2026年本科录取进展（持续更新）");
});

test("yyyl uses URL dates, including PDF attachments", () => {
  const html = `<ul class="bit-list02 list2ColumnMobile2 ul-inline">
    <li><a href="./202612/t20261211_537159.html">园艺学院转专业工作实施方案</a></li>
    <li><a href="./202505/P020250514369637818648.pdf">园艺学学位授权点建设年度报告</a></li>
  </ul>`;
  const items = parse("yyyl", html);
  assert.equal(items.length, 2);
  assert.equal(items[0]!.date, "2026-12-11");
  assert.equal(items[1]!.date, "2025-05-14");
  assert.equal(items[1]!.attachment, true);
});

test("tpd keeps the page date even when the URL was bulk re-saved", () => {
  const html = `<div class="bd_a80 right_list"><ul><li>
    <span>2026-12-02</span>
    <a href="./202612/t20261216_537508.html" target="_blank" title="关于采购验收流程的紧急通知">关于采购验收流程的紧急通知</a>
  </li></ul></div>`;
  const items = parse("tpd", html);
  assert.equal(items.length, 1);
  assert.equal(items[0]!.date, "2026-12-02");
});

test("escaped HTML inside title attributes is decoded and stripped", () => {
  const html = `<div class="article_list"><ul><li>
    <span>2026.08.15</span>
    <a href="./202608/t20260818_525734.html" target="_blank" title="&lt;p&gt;关于推荐参加挑战杯项目的公示&lt;/p&gt;">关于推荐参加挑战杯项目的公示</a>
  </li></ul></div>`;
  const items = parse("xnqn", html);
  assert.equal(items.length, 1);
  assert.equal(items[0]!.title, "关于推荐参加挑战杯项目的公示");
});

test("external links are rejected", () => {
  const html = `<div class="bd_new bd_a80 right_list"><ul><li>
    <span>2025-03-20</span>
    <a href="https://mp.weixin.qq.com/s/abc" target="_blank"/>外部推文标题</a>
  </li></ul></div>`;
  assert.equal(parse("buc", html).length, 0);
});

test("pagination uses the site's declared dialect", () => {
  const tiyi = SOURCE_BY_SLUG.get("tiyi")!;
  assert.deepEqual(
    paginationForSource(tiyi, 'wcmUtil.createPageHTML5("8", "0", "index", "html");'),
    { totalPages: 8, stem: "index" },
  );
  const jjy = SOURCE_BY_SLUG.get("jjxy")!;
  assert.deepEqual(paginationForSource(jjy, "var countPage = 24;//共多少页"), {
    totalPages: 24,
    stem: "index",
  });
  const eco = SOURCE_BY_SLUG.get("eco")!;
  assert.deepEqual(
    paginationForSource(eco, '<div class="div_cutPage" _pageCount = "15" _pageName = "index">'),
    { totalPages: 15, stem: "index" },
  );
  const tpd = SOURCE_BY_SLUG.get("tpd")!;
  assert.equal(
    paginationForSource(tpd, '<div _pageCount = "1" _pageName = "index">var countPage = 9;'),
    null,
  );
});

test("library rule drives payload field mapping", () => {
  const source = SOURCE_BY_SLUG.get("lib")!;
  const rule = SITE_RULES.lib;
  assert.equal(rule?.kind, "lib");
  const items = parseSource(
    source,
    { data: { datas: { datas: [{ id: 42, 1: { value: "图书馆开放时间调整" }, 6: { value: "2026-12-07 16:24" } }] } } },
    NOW,
  );
  assert.equal(items.length, 1);
  assert.equal(items[0]!.title, "图书馆开放时间调整");
  assert.equal(items[0]!.date, "2026-12-07");
  assert.match(items[0]!.url, /\/engine2\/general\/42\/detail\?engineInstanceId=153820&pageType=1&typeId=2137301$/);
});
