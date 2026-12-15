import assert from "node:assert/strict";
import test from "node:test";
import worker from "../src/index";
import { CORS_HEADERS, withCors } from "../src/utils";

const dummyEnv = { RSS: {} as R2Bucket } as Env;

function assertCorsHeaders(response: Response): void {
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    assert.equal(response.headers.get(key), value);
  }
}

test("withCors attaches CORS headers to responses including redirects", () => {
  const redirect = withCors(Response.redirect("https://example.com/file.pdf", 302));
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get("Location"), "https://example.com/file.pdf");
  assertCorsHeaders(redirect);
});

test("OPTIONS preflight returns 204 with CORS headers", async () => {
  const res = await worker.fetch(
    new Request("https://rss.chilleast.soilzhu.su/notify/json", { method: "OPTIONS" }),
    dummyEnv,
  );
  assert.equal(res.status, 204);
  assertCorsHeaders(res);
});

test("GET /sources and 404 responses include CORS headers", async () => {
  const ok = await worker.fetch(
    new Request("https://rss.chilleast.soilzhu.su/sources"),
    dummyEnv,
  );
  assert.equal(ok.status, 200);
  assertCorsHeaders(ok);

  const notFound = await worker.fetch(
    new Request("https://rss.chilleast.soilzhu.su/nonexistent"),
    dummyEnv,
  );
  assert.equal(notFound.status, 404);
  assertCorsHeaders(notFound);
});
