import { bindings, defineConfig, exports, triggers } from "cf/config";

// A small separate program that checks the website every five minutes. Deploying it never touches the website.
export default defineConfig(() => ({
  worker: {
    name: "home-improvement-depot-monitor",
    entrypoint: "./worker.ts",
    compatibilityDate: "2026-12-17",
    workersDev: true,
    previewUrls: false,
    triggers: [triggers.scheduled({ schedule: "*/5 * * * *" })],
    exports: { Watch: exports.durableObject({ storage: "sqlite" }) },
    env: {
      SITE: bindings.text(process.env.MONITOR_SITE || "https://thehomeimprovementdepot.com"),
      // Set only while rehearsing an outage, so nobody mistakes the email for a real one.
      SUBJECT_PREFIX: bindings.text(process.env.MONITOR_SUBJECT_PREFIX || ""),
      EMAIL: bindings.sendEmail(),
      ALERT_FROM: bindings.secret(),
      ALERT_TO: bindings.secret(),
      BACKUP_REPORT_TOKEN: bindings.secret(),
    },
  },
}));
