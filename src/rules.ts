export type DatePart = "y" | "m" | "d";

export type PagerKind = "countPage" | "createPageHTML5" | "pageAttr" | "none";

export interface HtmlDateRule {
  /** Date is only present in the article URL (e.g. yyyl). */
  from: "url";
}

export interface PatternDateRule {
  /** Regex over one list item; capture groups supply the date parts in `order`. */
  pattern: string;
  /** Capture-group order, e.g. ["y","m","d"] or ["m","d"] (year comes from URL). */
  order: DatePart[];
}

export type SiteDateRule = HtmlDateRule | PatternDateRule;

export interface HtmlSiteRule {
  kind: "html";
  /** Optional slice of the page, so sidebar "latest news" blocks are not scanned. */
  region?: { start: string; end?: string };
  /** Regex matching one list item (is applied globally). */
  item: string;
  /** Regex inside an item; capture group 1 is the article href. */
  link: string;
  /** Regex inside an item; capture group 1 is the title (HTML is stripped). */
  title: string;
  /** How to read the publication date. */
  date: SiteDateRule;
  /** Which pagination script dialect the site uses. */
  pager: PagerKind;
  /** Optional regex on the resolved URL to skip. */
  exclude?: string;
}

export interface LibSiteRule {
  kind: "lib";
  /** JSON list endpoint, with {appId} placeholder. */
  apiPath: string;
  /** Payload field for the title, e.g. "1". */
  titleField: string;
  /** Payload field for the date/time, e.g. "6". */
  dateField: string;
  /** Article URL template. */
  urlTemplate: string;
}

export type SiteRule = HtmlSiteRule | LibSiteRule;

/**
 * Per-site extraction rules for the 47 notice/announcement list pages.
 * Each rule was written after reading that site's own list markup, and records
 * the exact item wrapper, link pattern, title source, date format and pager
 * dialect used by that site.
 */
export const SITE_RULES: Record<string, SiteRule> = {
  // 继续教育学院：li > span.date(发布时间：YYYY-MM-DD) + 一个分类占位 <a href="./ "> + 正文链接
  jjxy: {
    kind: "html",
    region: { start: String.raw`<div class="article_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="(\.\/20\d{4}\/(?:t20\d{6}_\d+\.html|P\d+\.(?:pdf|jpe?g|png|docx?|xlsx?)))"`,
    title: String.raw`href="\.\/20\d{4}\/(?:t20\d{6}_\d+\.html|P\d+\.(?:pdf|jpe?g|png|docx?|xlsx?))"[^>]*>([\s\S]*?)<\/a>`,
    date: { pattern: String.raw`发布时间：(\d{4})-(\d{1,2})-(\d{1,2})`, order: ["y", "m", "d"] },
    pager: "countPage",
  },

  // 国际交流与合作处：.article_list 中 span.date(YYYY年MM月DD日) + 正文链接
  ied: {
    kind: "html",
    region: { start: String.raw`<div class="article_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="(\.\/20\d{4}\/t20\d{6}_\d+\.html)"`,
    title: String.raw`href="\.\/20\d{4}\/t20\d{6}_\d+\.html"[^>]*>([\s\S]*?)<\/a>`,
    date: { pattern: String.raw`(\d{4})年(\d{1,2})月(\d{1,2})日`, order: ["y", "m", "d"] },
    pager: "countPage",
  },

  // 体育学院：.right_list 中 li > span(YYYY-MM-DD) + 带 title 属性的链接
  tiyi: {
    kind: "html",
    region: { start: String.raw`<div class="right_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="(\.\/20\d{4}\/t20\d{6}_\d+\.html)"`,
    title: String.raw`title="([^"]*)"`,
    date: { pattern: String.raw`<span>(\d{4})-(\d{1,2})-(\d{1,2})</span>`, order: ["y", "m", "d"] },
    pager: "createPageHTML5",
  },

  // 教育学院：.news-list 卡片；日期拆成 .day + .month(YYYY-MM)；有旧文章沿用旧链接年份
  jyxy: {
    kind: "html",
    region: { start: String.raw`<div class="news-list"`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="(\.\/20\d{4}\/t20\d{6}_\d+\.html)"`,
    title: String.raw`title="([^"]*)"`,
    date: {
      pattern: String.raw`<span class="day">(\d{1,2})</span>\s*<span class="month">(\d{4})-(\d{1,2})</span>`,
      order: ["d", "y", "m"],
    },
    pager: "createPageHTML5",
  },

  // 商学院：.bd_new.right_list；锚点为自闭合写法 <a .../>标题</a>；含外链微信需排除
  buc: {
    kind: "html",
    region: { start: String.raw`<div class="bd_new bd_a80 right_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`<a\b[^>]*>([\s\S]*?)<\/a>`,
    date: { pattern: String.raw`<span>(\d{4})-(\d{1,2})-(\d{1,2})</span>`, order: ["y", "m", "d"] },
    pager: "createPageHTML5",
    exclude: String.raw`mp\.weixin\.qq\.com`,
  },

  // 公共管理与法学学院：.bd_new.right_list；日期列与文章 URL 年份可能不一致，以页面日期为准
  gfxy: {
    kind: "html",
    region: { start: String.raw`<div class="bd_new bd_a80 right_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="(\.\/20\d{4}\/t20\d{6}_\d+\.html)"`,
    title: String.raw`href="[^"]+"[^>]*>([\s\S]*?)<\/a>`,
    date: { pattern: String.raw`<span>(\d{4})-(\d{1,2})-(\d{1,2})</span>`, order: ["y", "m", "d"] },
    pager: "createPageHTML5",
  },

  // 经济学院：.collection > .single_one；日期在 .date 两行(YYYY/MM/ + date_day)
  eco: {
    kind: "html",
    region: { start: String.raw`<div class="collection">`, end: String.raw`<div class="cutPage"` },
    item: String.raw`<div class="single_one">[\s\S]*?<div class="date">[\s\S]*?<div class="content">[\s\S]*?<\/div>\s*<\/div>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`title="([^"]*)"`,
    date: {
      pattern: String.raw`<p>(\d{4})\/(\d{1,2})\/<\/p>\s*<p class="date_day">(\d{1,2})<\/p>`,
      order: ["y", "m", "d"],
    },
    pager: "pageAttr",
  },

  // 马克思主义学院：.bd_new.right_list；日期 span 后有重复的 </span>
  mksxy: {
    kind: "html",
    region: { start: String.raw`<div class="bd_new bd_a80 right_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="(\.\/20\d{4}\/t20\d{6}_\d+\.html)"`,
    title: String.raw`title="([^"]*)"`,
    date: { pattern: String.raw`<span>(\d{4})-(\d{1,2})-(\d{1,2})</span>`, order: ["y", "m", "d"] },
    pager: "createPageHTML5",
  },

  // 湘江卓越工程学院：.right_list 中 li 含 .date(YYYY/MM/ + date_day) 与 .content
  zygcs: {
    kind: "html",
    region: { start: String.raw`<div class="right_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`<a\b[^>]*>([\s\S]*?)<\/a>`,
    date: {
      pattern: String.raw`(\d{4})\/(\d{1,2})\/\s*<span class="date_day">(\d{1,2})<\/span>`,
      order: ["y", "m", "d"],
    },
    pager: "pageAttr",
  },

  // 风景园林与艺术设计学院：.headline-wrap 中 a.headline-new 内含标题/月日/年三个 div
  design: {
    kind: "html",
    region: { start: String.raw`<div class="headline-wrap">`, end: String.raw`<div align="right" class="fenye"` },
    item: String.raw`<a class="headline-new"[\s\S]*?<\/a>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`<div class="headline-title">([\s\S]*?)<\/div>`,
    date: {
      pattern: String.raw`<div class="headline-date">(\d{1,2})\.(\d{1,2})<\/div>\s*<div class="headline-year">(\d{4})<\/div>`,
      order: ["m", "d", "y"],
    },
    pager: "countPage",
  },

  // 水利与土木工程学院：.bd_new.right_list；span 日期 + 带 title 的链接
  sltm: {
    kind: "html",
    region: { start: String.raw`<div class="bd_new bd_a80 right_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="(\.\/20\d{4}\/t20\d{6}_\d+\.html)"`,
    title: String.raw`title="([^"]*)"`,
    date: { pattern: String.raw`<span>(\d{4})-(\d{1,2})-(\d{1,2})</span>`, order: ["y", "m", "d"] },
    pager: "createPageHTML5",
  },

  // 化学与材料科学学院：.news-list 卡片；日期为 .day + .month(YYYY-MM)
  sci: {
    kind: "html",
    region: { start: String.raw`<div class="news-list"`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="(\.\/20\d{4}\/t20\d{6}_\d+\.html)"`,
    title: String.raw`title="([^"]*)"`,
    date: {
      pattern: String.raw`<span class="day">(\d{1,2})</span>\s*<span class="month">(\d{4})-(\d{1,2})</span>`,
      order: ["d", "y", "m"],
    },
    pager: "createPageHTML5",
  },

  // 信息与智能科学技术学院：.right_list 中链接在前、日期 span 在后；含 PDF 附件
  xky: {
    kind: "html",
    region: { start: String.raw`<div class="right_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`title="([^"]*)"`,
    date: { pattern: String.raw`<span>(\d{4})-(\d{1,2})-(\d{1,2})</span>`, order: ["y", "m", "d"] },
    pager: "createPageHTML5",
  },

  // 机电工程学院：.article_list 中 span.date 只有 月日，年份取自文章 URL；需避开顶部 hero 图
  gxy: {
    kind: "html",
    region: { start: String.raw`<div class="article_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`title="([^"]*)"`,
    date: { pattern: String.raw`(\d{1,2})月(\d{1,2})日`, order: ["m", "d"] },
    pager: "countPage",
  },

  // 食品科技学院：.right_list；span 日期 + 带 title 的链接；含 PDF 附件和带转义的标题
  spkj: {
    kind: "html",
    region: { start: String.raw`<div class="right_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`title="([^"]*)"`,
    date: { pattern: String.raw`<span>(\d{4})-(\d{1,2})-(\d{1,2})</span>`, order: ["y", "m", "d"] },
    pager: "createPageHTML5",
  },

  // 水产学院：.right_list；span 日期 + 无 title 属性的链接
  scxy: {
    kind: "html",
    region: { start: String.raw`<div class="right_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`href="[^"]+"[^>]*>([\s\S]*?)<\/a>`,
    date: { pattern: String.raw`<span>(\d{4})-(\d{1,2})-(\d{1,2})</span>`, order: ["y", "m", "d"] },
    pager: "createPageHTML5",
  },

  // 动物医学院：.article_list 中 span.date(MM月DD日) + 链接文本；左侧“最新文章”在同页需避开
  dwyxy: {
    kind: "html",
    region: { start: String.raw`<div class="article_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="(\.\/20\d{4}\/t20\d{6}_\d+\.html)"`,
    title: String.raw`href="[^"]+"[^>]*>([\s\S]*?)<\/a>`,
    date: { pattern: String.raw`(\d{1,2})月(\d{1,2})日`, order: ["m", "d"] },
    pager: "countPage",
  },

  // 动物科学技术学院：.article_list 中 span.date(MM月DD日) + 链接文本；含 doc/docx 附件
  ansci: {
    kind: "html",
    region: { start: String.raw`<div class="article_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`href="[^"]+"[^>]*>([\s\S]*?)<\/a>`,
    date: { pattern: String.raw`(\d{1,2})月(\d{1,2})日`, order: ["m", "d"] },
    pager: "countPage",
  },

  // 环境与生态学院：.article_list 中 span.date(MM月DD日) + 链接文本
  hjst: {
    kind: "html",
    region: { start: String.raw`<div class="article_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`href="[^"]+"[^>]*>([\s\S]*?)<\/a>`,
    date: { pattern: String.raw`(\d{1,2})月(\d{1,2})日`, order: ["m", "d"] },
    pager: "countPage",
  },

  // 资源学院：.right_list 中链接在前(含跨栏目链接)、日期 span 在后
  zyxy: {
    kind: "html",
    region: { start: String.raw`<div class="right_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`title="([^"]*)"`,
    date: { pattern: String.raw`<span>(\d{4})-(\d{1,2})-(\d{1,2})</span>`, order: ["y", "m", "d"] },
    pager: "countPage",
  },

  // 生物科学技术学院：.news-list 卡片；日期为 .day + .month(YYYY-MM)
  sky: {
    kind: "html",
    region: { start: String.raw`<div class="news-list"`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="(\.\/20\d{4}\/t20\d{6}_\d+\.html)"`,
    title: String.raw`title="([^"]*)"`,
    date: {
      pattern: String.raw`<span class="day">(\d{1,2})</span>\s*<span class="month">(\d{4})-(\d{1,2})</span>`,
      order: ["d", "y", "m"],
    },
    pager: "createPageHTML5",
  },

  // 植物保护学院：.right_list；span 日期 + 带 title 的链接
  zbxy: {
    kind: "html",
    region: { start: String.raw`<div class="right_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="(\.\/20\d{4}\/t20\d{6}_\d+\.html)"`,
    title: String.raw`title="([^"]*)"`,
    date: { pattern: String.raw`<span>(\d{4})-(\d{1,2})-(\d{1,2})</span>`, order: ["y", "m", "d"] },
    pager: "createPageHTML5",
  },

  // 园艺学院：ul.bit-list02 中只有链接没有日期列，日期只能从文章 URL 解析
  yyyl: {
    kind: "html",
    region: { start: String.raw`<ul class="bit-list02`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`href="[^"]+"[^>]*>([\s\S]*?)<\/a>`,
    date: { from: "url" },
    pager: "countPage",
  },

  // 农学院：.collection > .single_one；日期在 .date 两行；链接带 title 属性
  nxy: {
    kind: "html",
    region: { start: String.raw`<div class="collection">`, end: String.raw`<div class="listpages">` },
    item: String.raw`<div class="single_one">[\s\S]*?<div class="date">[\s\S]*?<div class="content">[\s\S]*?<\/div>\s*(?:<!--[\s\S]*?-->\s*)*<\/div>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`title="([^"]*)"`,
    date: {
      pattern: String.raw`<p>(\d{4})\/(\d{1,2})\/<\/p>\s*<p class="date_day">(\d{1,2})<\/p>`,
      order: ["y", "m", "d"],
    },
    pager: "countPage",
  },

  // 信息中心：section.news > ul.list20；.time 中 h3(日)+h6(YYYY-MM)，标题在 h4 中
  inc: {
    kind: "html",
    region: { start: String.raw`<section class="news">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`<h4[^>]*>([\s\S]*?)<\/h4>`,
    date: { pattern: String.raw`<h3>(\d{1,2})</h3>\s*<h6>(\d{4})-(\d{1,2})</h6>`, order: ["d", "y", "m"] },
    pager: "pageAttr",
  },

  // 通识教育中心：.right_list；span 日期 + 带 title 的链接
  gec: {
    kind: "html",
    region: { start: String.raw`<div class="right_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="(\.\/20\d{4}\/t20\d{6}_\d+\.html)"`,
    title: String.raw`title="([^"]*)"`,
    date: { pattern: String.raw`<span>(\d{4})-(\d{1,2})-(\d{1,2})</span>`, order: ["y", "m", "d"] },
    pager: "createPageHTML5",
  },

  // 后勤保障中心：.bd_new.right_list；自闭合锚点；含微信外链与绝对站内链接
  houqin: {
    kind: "html",
    region: { start: String.raw`<div class="bd_new bd_a80 right_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`<a\b[^>]*>([\s\S]*?)<\/a>`,
    date: { pattern: String.raw`<span>(\d{4})-(\d{1,2})-(\d{1,2})</span>`, order: ["y", "m", "d"] },
    pager: "createPageHTML5",
    exclude: String.raw`mp\.weixin\.qq\.com`,
  },

  // 团委：.article_list；span 日期为 YYYY.MM.DD；同一行多个 li；标题属性含转义 HTML
  xnqn: {
    kind: "html",
    region: { start: String.raw`<div class="article_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="(\.\/20\d{4}\/t20\d{6}_\d+\.html)"`,
    title: String.raw`title="([^"]*)"`,
    date: { pattern: String.raw`<span>(\d{4})\.(\d{1,2})\.(\d{1,2})</span>`, order: ["y", "m", "d"] },
    pager: "pageAttr",
  },

  // 工会：.right_list；链接在前(带 title)、span 日期在后；页面日期与 URL 可能差较多
  gh: {
    kind: "html",
    region: { start: String.raw`<div class="right_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="(\.\/20\d{4}\/t20\d{6}_\d+\.html)"`,
    title: String.raw`title="([^"]*)"`,
    date: { pattern: String.raw`<span>(\d{4})-(\d{1,2})-(\d{1,2})</span>`, order: ["y", "m", "d"] },
    pager: "countPage",
  },

  // 离退休管理处：.bd_new.right_list；span 日期 + 带 title 的链接；旧文 URL 与日期列不一致
  ltxc: {
    kind: "html",
    region: { start: String.raw`<div class="bd_new bd_a80 right_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="(\.\/20\d{4}\/t20\d{6}_\d+\.html)"`,
    title: String.raw`title="([^"]*)"`,
    date: { pattern: String.raw`<span>(\d{4})-(\d{1,2})-(\d{1,2})</span>`, order: ["y", "m", "d"] },
    pager: "pageAttr",
  },

  // 学工站点：.article_list；span 日期 YYYY.MM.DD + 链接文本；含微信外链需排除
  xy: {
    kind: "html",
    region: { start: String.raw`<div class="article_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`href="[^"]+"[^>]*>([\s\S]*?)<\/a>`,
    date: { pattern: String.raw`<span>(\d{4})\.(\d{1,2})\.(\d{1,2})</span>`, order: ["y", "m", "d"] },
    pager: "pageAttr",
    exclude: String.raw`mp\.weixin\.qq\.com`,
  },

  // 审计处：.article_list；span.date(MM月DD日) + 带 title 的链接
  sjc: {
    kind: "html",
    region: { start: String.raw`<div class="article_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="(\.\/20\d{4}\/t20\d{6}_\d+\.html)"`,
    title: String.raw`title="([^"]*)"`,
    date: { pattern: String.raw`(\d{1,2})月(\d{1,2})日`, order: ["m", "d"] },
    pager: "countPage",
  },

  // 计划财务处：.article_list；span.date(MM月DD日) + 锚点内先有 newimg 图标再是标题；含 PDF
  jcc: {
    kind: "html",
    region: { start: String.raw`<div class="article_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`href="[^"]+"[^>]*>([\s\S]*?)<\/a>`,
    date: { pattern: String.raw`(\d{1,2})月(\d{1,2})日`, order: ["m", "d"] },
    pager: "countPage",
  },

  // 创新创业学院：.right_list；span 日期 + 带 title 的链接；含 PDF 附件，日期列与 URL 可差数月
  jc: {
    kind: "html",
    region: { start: String.raw`<div class="right_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`title="([^"]*)"`,
    date: { pattern: String.raw`<span>(\d{4})-(\d{1,2})-(\d{1,2})</span>`, order: ["y", "m", "d"] },
    pager: "createPageHTML5",
  },

  // 乡村振兴中心：.article_list；span.date(MM月DD日) + 带 title 的链接
  xczx: {
    kind: "html",
    region: { start: String.raw`<div class="article_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`title="([^"]*)"`,
    date: { pattern: String.raw`(\d{1,2})月(\d{1,2})日`, order: ["m", "d"] },
    pager: "countPage",
  },

  // 社会科学处：.article_list；span.date(MM月DD日) + 无 title 的链接文本
  skc: {
    kind: "html",
    region: { start: String.raw`<div class="article_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="(\.\/20\d{4}\/t20\d{6}_\d+\.html)"`,
    title: String.raw`href="[^"]+"[^>]*>([\s\S]*?)<\/a>`,
    date: { pattern: String.raw`(\d{1,2})月(\d{1,2})日`, order: ["m", "d"] },
    pager: "countPage",
  },

  // 科学技术处：.article_list；span.date 是完整 YYYY年MM月DD日 + 无 title 的链接文本
  kjc: {
    kind: "html",
    region: { start: String.raw`<div class="article_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="(\.\/20\d{4}\/t20\d{6}_\d+\.html)"`,
    title: String.raw`href="[^"]+"[^>]*>([\s\S]*?)<\/a>`,
    date: { pattern: String.raw`(\d{4})年(\d{1,2})月(\d{1,2})日`, order: ["y", "m", "d"] },
    pager: "countPage",
  },

  // 研究生院：.article_list；span.date(MM月DD日) + 无 title 的链接文本
  yjsy: {
    kind: "html",
    region: { start: String.raw`<div class="article_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`href="[^"]+"[^>]*>([\s\S]*?)<\/a>`,
    date: { pattern: String.raw`(\d{1,2})月(\d{1,2})日`, order: ["m", "d"] },
    pager: "countPage",
  },

  // 人事处：.article_list；span.date(MM月DD日) + 绝对 URL 链接文本，标题前带【通知公告】前缀
  dhr: {
    kind: "html",
    region: { start: String.raw`<div class="article_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`href="[^"]+"[^>]*>([\s\S]*?)<\/a>`,
    date: { pattern: String.raw`(\d{1,2})月(\d{1,2})日`, order: ["m", "d"] },
    pager: "countPage",
  },

  // 保卫处：表格逐行排列；标题锚点嵌套一个分类锚点，日期在第三个 td 的 font 中(MM月DD日)
  bwc: {
    kind: "html",
    region: {
      start: String.raw`<div style="width:786px; height:auto; float:left;">`,
      end: String.raw`<SCRIPT LANGUAGE="JavaScript">`,
    },
    item: String.raw`<table[\s\S]*?<\/table>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`<\/font>\s*<a[^>]*>([\s\S]*?)<\/a>`,
    date: { pattern: String.raw`(\d{1,2})月(\d{1,2})日`, order: ["m", "d"] },
    pager: "countPage",
  },

  // 档案馆：.List_Title 块；标题在 .List_title_text 内，日期在 .List_title_data(YYYY/MM/DD)
  dag: {
    kind: "html",
    region: { start: String.raw`<div class="BigMainBody">`, end: String.raw`<SCRIPT LANGUAGE="JavaScript">` },
    item: String.raw`<div class="List_Title">[\s\S]*?<div class="List_title_data">[^<]*<\/div>\s*<\/div>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`<a href="[^"]+">([\s\S]*?)<\/a>`,
    date: {
      pattern: String.raw`<div class="List_title_data">(\d{4})\/(\d{1,2})\/(\d{1,2})<\/div>`,
      order: ["y", "m", "d"],
    },
    pager: "countPage",
  },

  // 教务处：.collection > .single_one；日期在 .date 两行；链接带 title 属性
  jwc: {
    kind: "html",
    region: { start: String.raw`<div class="collection">`, end: String.raw`<div class="cutPage"` },
    item: String.raw`<div class="single_one">[\s\S]*?<div class="date">[\s\S]*?<div class="content">[\s\S]*?<\/div>\s*<\/div>`,
    link: String.raw`href="([^"]+)"`,
    title: String.raw`title="([^"]*)"`,
    date: {
      pattern: String.raw`<p>(\d{4})\/(\d{1,2})\/<\/p>\s*<p class="date_day">(\d{1,2})<\/p>`,
      order: ["y", "m", "d"],
    },
    pager: "pageAttr",
  },

  // 图书馆：engine2 列表接口；标题取字段 1，时间取字段 6
  lib: {
    kind: "lib",
    apiPath: "/engine2/general/{appId}/type/more-datas",
    titleField: "1",
    dateField: "6",
    urlTemplate:
      "/engine2/general/{id}/detail?engineInstanceId={engineInstanceId}&pageType=1&typeId={typeId}",
  },

  // 学校主页：.noticeCon 中 li > 带 title 的链接 + span(<em>MM.DD</em>YYYY)
  www: {
    kind: "html",
    region: { start: String.raw`<div class="noticeCon">`, end: String.raw`<div class="page">` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="(\.\/20\d{4}\/t20\d{6}_\d+\.html)"`,
    title: String.raw`title="([^"]*)"`,
    date: { pattern: String.raw`<em>(\d{1,2})\.(\d{1,2})<\/em>(\d{4})`, order: ["m", "d", "y"] },
    pager: "countPage",
  },

  // 学生工作部：.bd_new.right_list；span 日期 + 带 title 的链接；需避开顶部轮播图
  swol: {
    kind: "html",
    region: { start: String.raw`<div class="bd_new bd_a80 right_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="(\.\/20\d{4}\/t20\d{6}_\d+\.html)"`,
    title: String.raw`title="([^"]*)"`,
    date: { pattern: String.raw`<span>(\d{4})-(\d{1,2})-(\d{1,2})</span>`, order: ["y", "m", "d"] },
    pager: "pageAttr",
  },

  // 采购与招标中心：.bd_a80.right_list；span 日期 + 带 title 的链接；页面日期与批量重存后的 URL 日期不一致
  tpd: {
    kind: "html",
    region: { start: String.raw`<div class="bd_a80 right_list">`, end: String.raw`</ul>` },
    item: String.raw`<li\b[^>]*>[\s\S]*?</li>`,
    link: String.raw`href="(\.\/20\d{4}\/t20\d{6}_\d+\.html)"`,
    title: String.raw`title="([^"]*)"`,
    date: { pattern: String.raw`<span>(\d{4})-(\d{1,2})-(\d{1,2})</span>`, order: ["y", "m", "d"] },
    pager: "pageAttr",
  },

  // 招生网：table.line 逐条排列；链接带 title 属性，日期在 font 中“发布时间：YYYY/MM/DD”
  zs: {
    kind: "html",
    item: String.raw`<table[^>]*class="line"[^>]*>[\s\S]*?<\/table>`,
    link: String.raw`href="(\.\/20\d{4}\/t20\d{6}_\d+\.html)"`,
    title: String.raw`title="([^"]*)"`,
    date: { pattern: String.raw`发布时间：(\d{4})\/(\d{1,2})\/(\d{1,2})`, order: ["y", "m", "d"] },
    pager: "countPage",
  },
};
