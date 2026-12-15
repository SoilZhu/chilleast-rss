// Secrets are set with `wrangler secret put ADMIN_TOKEN` and therefore do not
// appear in wrangler.jsonc / generated types. Augment the generated Env here.
interface Env {
  ADMIN_TOKEN?: string;
}
