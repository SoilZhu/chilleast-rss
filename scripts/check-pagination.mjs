// Diagnose which sources advertise pagination and in which TRS dialect.
// Usage: node scripts/check-pagination.mjs
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = process.cwd();
const tmp = await mkdtemp(join(tmpdir(), "hunau-pagination-"));
const outfile = join(tmp, "sources.mjs");
let SOURCES;
try {
  await build({
    entryPoints: [join(root, "src/sources.ts")],
    outfile,
    bundle: true,
    platform: "node",
    format: "esm",
    logLevel: "silent",
  });
  ({ SOURCES } = await import(outfile));
} finally {
  await rm(tmp, { recursive: true, force: true });
}

function classify(html) {
  const m = html.match(/countPage\s*=\s*(\d+)(?![\d.])/);
  if (m) return { kind: "countPage", pages: Number(m[1]) };

  const call = html.match(/createPageHTML\d*\s*\(\s*["'](\d+)["']\s*,\s*["']\d+["']\s*,\s*["']([^"']+)["']\s*,\s*["']([^"']+)["']/i);
  if (call) return { kind: "createPageHTML", pages: Number(call[1]), stem: call[2] };

  const attr = html.match(/_pageCount\s*=\s*["'](\d+)["']/i);
  if (attr) return { kind: "_pageCount", pages: Number(attr[1]) };

  if (/下一页|下一页|next\s*page|pageNum\s*=|currentPage\s*=/i.test(html)) {
    return { kind: "OTHER", pages: 0 };
  }
  return { kind: "none", pages: 0 };
}

const results = [];
let cursor = 0;
const CONCURRENCY = 4;

async function worker() {
  while (cursor < SOURCES.length) {
    const source = SOURCES[cursor++];
    if (source.mode === "lib") {
      results.push({ slug: source.slug, kind: "lib-api", pages: 0, ok: true });
      continue;
    }
    try {
      const res = await fetch(source.url, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; HunauRSS/1.0)" },
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) {
        results.push({ slug: source.slug, kind: `HTTP ${res.status}`, pages: 0, ok: false });
        await res.body?.cancel();
        continue;
      }
      const html = await res.text();
      const info = classify(html);
      results.push({ slug: source.slug, ...info, ok: true });
    } catch (error) {
      results.push({ slug: source.slug, kind: `ERR ${String(error).slice(0, 40)}`, pages: 0, ok: false });
    }
  }
}

await Promise.all(Array.from({ length: CONCURRENCY }, worker));

const supported = ["countPage", "createPageHTML", "_pageCount"];
results.sort((a, b) => {
  const sa = supported.includes(a.kind) ? 0 : a.kind === "none" ? 1 : 2;
  const sb = supported.includes(b.kind) ? 0 : b.kind === "none" ? 1 : 2;
  return sa - sb || a.slug.localeCompare(b.slug);
});

console.log("slug".padEnd(18), "kind".padEnd(18), "pages", "stem");
console.log("-".repeat(60));
for (const r of results) {
  console.log(
    r.slug.padEnd(18),
    r.kind.padEnd(18),
    String(r.pages).padEnd(5),
    r.stem ?? "",
  );
}
const counts = {};
for (const r of results) counts[r.kind] = (counts[r.kind] ?? 0) + 1;
console.log("-".repeat(60));
console.log("SUMMARY", JSON.stringify(counts));
