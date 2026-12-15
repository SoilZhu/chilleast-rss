import type { FeedItem } from "./types";
import { idHash, stripTags } from "./utils";

export const fulltextCacheKey = (item: FeedItem): string => idHash(item.url);

interface ContentMatch { start: number; end: number }

/** Find a balanced <div> starting at or just before the match. */
function balancedDiv(html: string, matchStart: number): ContentMatch | null {
  const prefix = html.slice(Math.max(0, matchStart - 600), matchStart);
  const open = prefix.lastIndexOf("<div");
  if (open < 0) return null;
  const start = Math.max(0, matchStart - 600) + open;
  const tag = html.slice(start).match(/^<div\b[^>]*>/i);
  if (!tag) return null;
  const bodyStart = start + tag[0].length;
  const re = /<\/?div\b/gi;
  re.lastIndex = bodyStart;
  let depth = 1;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    if (m[0][1] === "/") depth--;
    else depth++;
    if (depth === 0) return { start: bodyStart, end: m.index };
  }
  return { start: bodyStart, end: Math.min(html.length, bodyStart + 200_000) };
}

export function findContent(html: string): string {
  // The library site renders its article from an embedded Vue data object;
  // the visible .noteContent div is empty in static HTML.
  const embedded = html.match(/"content"\s*:\s*("(?:\\.|[^"\\])*")/);
  if (embedded) {
    try {
      const decoded = JSON.parse(embedded[1] ?? "") as string;
      if (decoded.length > 80) return decoded;
    } catch {
      // fall through to the DOM-based extractors
    }
  }
  const classRe =
    /class=["'][^"']*(?:trs_editor_view|TRS_Editor|v_news_content|article[-_ ]?content|article_con|noteContent|content_detail|conTxt|news_con|article_body|detail_content|zoom)[^"']*["']/i;
  const idRe = /id=["'][^"']*(?:content|article|zoom|vsb_content)[^"']*["']/i;
  for (const re of [classRe, idRe]) {
    const m = re.exec(html);
    if (!m) continue;
    const box = balancedDiv(html, m.index);
    if (box && box.end - box.start > 80) return html.slice(box.start, box.end);
  }
  const paragraphs = [...html.matchAll(/<p\b[^>]*>[\s\S]*?<\/p>/gi)].map((m) => m[0]);
  if (paragraphs.length) return paragraphs.join("\n");
  return html;
}

export function sanitize(fragment: string, articleUrl: string): string {
  return fragment
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|noscript|iframe|object|embed|form|button)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<\/?(?:html|head|body)\b[^>]*>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\b(src|href)=("|')([^"']+)\2/gi, (whole, attr: string, quote: string, value: string) => {
      if (/^(?:#|javascript:|data:|mailto:|tel:)/i.test(value.trim())) return whole;
      try {
        return `${attr}=${quote}${new URL(value.trim(), articleUrl).toString()}${quote}`;
      } catch {
        return whole;
      }
    })
    .replace(/\{\{[^}]*\}\}/g, "")
    .replace(/&nbsp;|&#160;|&#xA0;/gi, " ")
    .replace(/<p[^>]*>\s*(?:\s)*<\/p>/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

const NOISE_RE =
  /【\s*(?:作者|信息来源|稿件来源|来源|编辑|责任编辑|点击|点击次数|字体|时间|发布时间|发布日期|浏览次数)[^】]*】|字体\s*[:：]\s*[大中小\s]|打印本页|关闭窗口|返回顶部|上一篇|下一篇/i;
const NOISE_MARKERS =
  "作者|信息来源|稿件来源|来源|编辑|责任编辑|点击|点击次数|字体|时间|发布时间|发布日期|浏览次数";

/** Remove whole metadata blocks (作者/时间/字体/上一篇 …), not just the words. */
export function stripNoiseBlocks(fragment: string): string {
  for (const tag of ["span", "font", "p", "li", "td", "div", "section"]) {
    const re = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?</${tag}>`, "gi");
    fragment = fragment.replace(re, (whole) => {
      const text = stripTags(whole);
      return text.length <= 200 && NOISE_RE.test(text) ? "" : whole;
    });
  }
  return fragment;
}

export function stripNoiseInline(fragment: string): string {
  const bracketed = new RegExp(`【\\s*(?:${NOISE_MARKERS})[^】]*】[^<\\r\\n]*`, "gi");
  // Require a block boundary so a sentence like "会议时间：…" survives.
  const unbracketed = new RegExp(`(?:^|>|\\s)(?:${NOISE_MARKERS})\\s*[:：]\\s*[^<\\r\\n]{0,60}`, "gi");
  return fragment
    .replace(bracketed, "")
    .replace(unbracketed, "")
    .replace(/字体\s*[:：]\s*[大中小\s]+/g, "")
    .replace(/(?:打印本页|关闭窗口|返回顶部)/g, "")
    .replace(/\b(?:上一篇|下一篇)[：:][^<\r\n]*/g, "");
}

/** The page often repeats the title as the first paragraph of the body. */
export function dropLeadingTitle(body: string, title: string): string {
  const first = body.match(/^\s*<(p|div|h[1-6]|span)\b[^>]*>[\s\S]*?<\/\1>/i);
  if (!first) return body;
  const text = stripTags(first[0]).trim();
  const wanted = stripTags(title).trim();
  if (text === wanted || (text.includes(wanted) && text.length <= wanted.length + 20)) {
    return body.slice(first[0].length).trim();
  }
  return body;
}

export function wrapFulltext(item: FeedItem, body: string): string {
  const title = stripTags(item.title);
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</title>
<style>
body{margin:0;padding:24px 16px;font:16px/1.75 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#222;background:#fff;max-width:860px;margin:0 auto}
h1{font-size:22px;line-height:1.4}
.meta{color:#666;font-size:13px;border-bottom:1px solid #eee;padding-bottom:12px}
.body img{max-width:100%;height:auto}
.body table{max-width:100%;border-collapse:collapse}
.body td,.body th{border:1px solid #ddd;padding:4px 8px}
a{color:#0969da}
</style>
</head>
<body>
<h1>${title.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</h1>
<p class="meta">${item.date} · ${item.siteName} · <a href="${item.url.replace(/"/g, "&quot;")}">原文链接</a></p>
<article class="body">${body}</article>
</body>
</html>`;
}

/** Fetched lazily: only when a reader requests /full/<id>. */
export async function fetchArticle(item: FeedItem): Promise<string> {
  const response = await fetch(item.url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; HunauRSS/1.0; +RSS reader)",
      Accept: "text/html,application/xhtml+xml",
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`HTTP ${response.status} fetching article`);
  }
  const length = Number(response.headers.get("content-length") ?? 0);
  if (length > 5_000_000) {
    await response.body?.cancel();
    throw new Error("Article response too large");
  }
  const buffer = await response.arrayBuffer();
  let html: string;
  const declared = response.headers.get("content-type") ?? "";
  const isGbk = /gb[2312k]|gbk/i.test(declared);
  if (isGbk) {
    try {
      html = new TextDecoder("gbk").decode(buffer);
    } catch {
      html = new TextDecoder("utf-8").decode(buffer);
    }
  } else {
    html = new TextDecoder("utf-8").decode(buffer);
  }
  let body = sanitize(findContent(html), item.url);
  body = dropLeadingTitle(stripNoiseInline(stripNoiseBlocks(body)), item.title);
  // Some notices are image-only posters; keep them instead of failing.
  if (stripTags(body).length < 30 && !/<img\b/i.test(body)) {
    throw new Error("Could not extract article body");
  }
  return wrapFulltext(item, body);
}
