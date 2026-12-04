// Secrets are not in wrangler.jsonc, so `wrangler types` cannot see them without a .dev.vars file.
interface CloudflareEnv {
  ACCESS_SERVICE_CLIENT_SECRET?: string
}
