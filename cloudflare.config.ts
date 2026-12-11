import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "mathzippy-bot",
    entrypoint,
    compatibilityDate: "2026-12-01",
    observability: { enabled: true },
    env: {
      DB: bindings.d1({ name: "mathzippy-bot", id: "aebf65bf-7698-4f8d-908f-74422fb058c7" }),
      BOT_USERNAME: bindings.text("MATHzippyBOT"),
      WEBHOOK_SECRET: bindings.secret(),
    },
  },
});
