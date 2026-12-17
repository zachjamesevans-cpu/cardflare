import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

/**
 * Over-the-air updates (mobile/UPDATES.md).
 *
 * A build that ships without these settings can never receive an OTA
 * update: the URL, runtime version and channel are baked into the binary
 * at build time. So the config is checked here rather than discovered
 * after the next App Store review.
 */
const PROJECT_ID = "db32fc46-52f1-443f-9960-c9b17a2f7f4e";

const app = JSON.parse(readFileSync("mobile/app.json", "utf8")) as {
  expo: {
    version: string;
    runtimeVersion?: unknown;
    updates?: {
      url?: string;
      enabled?: boolean;
      checkAutomatically?: string;
      fallbackToCacheTimeout?: number;
    };
    extra: { eas: { projectId: string } };
  };
};
const eas = JSON.parse(readFileSync("mobile/eas.json", "utf8")) as {
  build: Record<string, { channel?: string }>;
};
const pkg = JSON.parse(readFileSync("mobile/package.json", "utf8")) as {
  dependencies: Record<string, string>;
};
const ota = readFileSync("mobile/src/ota.ts", "utf8");
const appTsx = readFileSync("mobile/App.tsx", "utf8");

/* The module's code, comments removed, so prose about reloadAsync does
   not count as a call to it. */
const otaCode = ota.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

describe("EAS Update config", () => {
  it("loads expo-updates lazily, so a binary without it answers off instead of crashing", () => {
    expect(ota).not.toMatch(/^import .* from "expo-updates";/m);
    expect(ota).toContain('require("expo-updates")');
    expect(ota).toContain("} catch {\n      updates = null;");
  });

  it("depends on expo-updates", () => {
    expect(pkg.dependencies["expo-updates"]).toBeTruthy();
  });

  it("points at this project's EAS Update URL", () => {
    expect(app.expo.extra.eas.projectId).toBe(PROJECT_ID);
    expect(app.expo.updates?.url).toBe(`https://u.expo.dev/${PROJECT_ID}`);
    expect(app.expo.updates?.enabled).not.toBe(false);
  });

  it("never blocks launch waiting on the network", () => {
    expect(app.expo.updates?.fallbackToCacheTimeout ?? 0).toBe(0);
  });

  it("ties the runtime version to the app version", () => {
    /* A native change means a new app version, so an update can never
       land on a binary whose native code it does not match. */
    expect(app.expo.runtimeVersion).toEqual({ policy: "appVersion" });
  });

  it("gives each build profile its channel", () => {
    expect(eas.build.production?.channel).toBe("production");
    expect(eas.build.preview?.channel).toBe("preview");
  });
});

describe("mobile/src/ota.ts", () => {
  it("does nothing in development or when updates are disabled", () => {
    expect(otaCode).toMatch(/if \(__DEV__\) return false;/);
    expect(otaCode).toMatch(/Boolean\(Updates\?\.isEnabled\)/);
    expect(otaCode).toMatch(/if \(!otaEnabled\(\)\) return;/);
    expect(otaCode).toMatch(/if \(!otaEnabled\(\) \|\| started\) return;/);
  });

  it("checks, then downloads, and applies on the next launch - never reloads", () => {
    expect(otaCode).toContain("Updates.checkForUpdateAsync()");
    expect(otaCode).toContain("Updates.fetchUpdateAsync()");
    expect(otaCode).not.toMatch(/reloadAsync\s*\(/);
  });

  it("checks again when the app returns to the foreground", () => {
    expect(otaCode).toMatch(/AppState\.addEventListener\("change"/);
    expect(otaCode).toMatch(/next === "active"/);
  });

  it("is started from App.tsx", () => {
    expect(appTsx).toContain('import { startOtaUpdates } from "./src/ota";');
    expect(appTsx).toMatch(/startOtaUpdates\(\);/);
    expect(appTsx).not.toMatch(/reloadAsync\s*\(/);
  });
});
