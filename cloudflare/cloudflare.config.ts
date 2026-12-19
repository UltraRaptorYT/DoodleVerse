import { bindings, defineConfig, exports as workerExports } from "cf/config";

import * as entrypoint from "./worker.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "doodleverse-api",
    entrypoint,
    compatibilityDate: "2026-12-19",
    workersDev: true,
    previewUrls: false,
    observability: { enabled: true, redactQueryString: true, traces: { enabled: true, headSamplingRate: 0.1 } },
    env: {
      DB: bindings.d1({ id: "dce03757-f169-42c7-b324-20c5fc5b3b18", name: "doodleverse" }),
      ARTWORK: bindings.r2({ name: "doodleverse-artwork" }),
      BACKEND_TOKEN: bindings.secret(),
      ADMIN_SETUP_KEY: bindings.secret(),
      SOCLAAS_API_KEY: bindings.secret(),
      SOCLAAS_BASE_URL: bindings.text("https://soclaas-api.comp.nus.edu.sg/v1"),
      SOCLAAS_VISION_MODEL: bindings.text("qwen4:35b"),
    },
    exports: { TownRoom: workerExports.durableObject({ storage: "sqlite" }) },
  },
});
