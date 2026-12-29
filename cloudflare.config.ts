import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "business-template",
    entrypoint,
    compatibilityDate: "2026-12-29",
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*"],
    },
    env: {
      DB: bindings.d1({
        name: "business-template-db",
        id: "f0a7c283-7313-46c4-bbb0-aecf3abc318e",
      }),
    },
  },
});
