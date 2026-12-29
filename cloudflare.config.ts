import { bindings, defineConfig, exports } from "cf/config";

// Uses the owner's existing domain and free Workers/SQLite services.
// Production APP_ORIGIN must match the deployed hostname.
export default defineConfig((context) => ({
  worker: {
    name: "home-improvement-depot",
    entrypoint: "./cloudflare/worker.ts",
    compatibilityDate: "2026-12-17",
    compatibilityFlags: ["nodejs_compat"],
    workersDev: false,
    domains: context.mode === "development" ? [] : ["thehomeimprovementdepot.com", "www.thehomeimprovementdepot.com"],
    previewUrls: false,
    assets: { notFoundHandling: "none", runWorkerFirst: ["/api/*", "/admin*", "/pay/*"] },
    exports: { Store: exports.durableObject({ storage: "sqlite" }) },
    env: {
      ASSETS: bindings.assets(),
      NODE_ENV: bindings.text(context.mode === "development" ? "development" : "production"),
      APP_ORIGIN: context.mode === "development" ? bindings.text("http://127.0.0.1:5173") : bindings.secret(),
      SITE_URL: bindings.secret(),
      // Customers fill a cart and ask for a quote. Remove this line to go back to the simple saved list.
      SHOP_MODE: bindings.text("quotes"),
      // Shows the Español switch. Hans asked for it on 2026-12-29; a Spanish speaker at the store has not read the wording yet.
      SITE_SPANISH: bindings.text("true"),
      DOMAIN_VERIFIED: bindings.secret(),
      INDEX_SITE: bindings.secret(),
      GA_MEASUREMENT_ID: bindings.secret(),
      DATA_ENCRYPTION_KEY: bindings.secret(),
      BOOTSTRAP_OWNER: bindings.secret(),
      // Last way back in for a locked-out owner: see docs/OWNER-HANDOVER.md. Empty in ordinary publishes.
      OWNER_RECOVERY: bindings.text(process.env.OWNER_RECOVERY || ""),
      ADMIN_EMAIL: bindings.secret(),
      ADMIN_PASSWORD_BASE64: bindings.secret(),
      TRUST_PROXY: bindings.text("true"),
      TRUSTED_IP_HEADER: bindings.text("cf-connecting-ip"),
      PAYMENTS_ENABLED: bindings.secret(),
      STRIPE_MODE: bindings.secret(),
      PAYMENTS_LIVE_APPROVED: bindings.secret(),
      STRIPE_SECRET_KEY: bindings.secret(),
      STRIPE_WEBHOOK_SECRET: bindings.secret(),
      RESEND_API_KEY: bindings.secret(),
      EMAIL: bindings.sendEmail(),
      NOTIFICATION_PROVIDER: bindings.secret(),
      NOTIFICATION_FROM: bindings.secret(),
      NOTIFICATION_EMAIL: bindings.secret(),
      // Set to "true" only after the Cloudflare paid plan is on; the free plan cannot email customers.
      CUSTOMER_EMAILS: bindings.text("false"),
      // Customer accounts stay hidden until this is "true", CUSTOMER_EMAILS is "true" and both Turnstile keys exist.
      // Steps: docs/CLOUDFLARE-LAUNCH.md. Then also add TURNSTILE_SECRET_KEY: bindings.secret() here.
      CUSTOMER_ACCOUNTS: bindings.text("false"),
      TURNSTILE_SITE_KEY: bindings.text(""),
      CUSTOMER_EMAIL_ADDRESS: bindings.text("hello@thehomeimprovementdepot.com"),
    },
  },
}));
