import { describe, expect, it } from "vitest";

import { buildConnectInventory } from "@/lib/connect-inventory";

describe("Connect inventory", () => {
  it("reports configured runtime services without returning credential values", () => {
    const inventory = buildConnectInventory({
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_PUBLISHABLE_KEY: "public-key-placeholder",
      SUPABASE_SERVICE_ROLE_KEY: "server-secret-placeholder",
      GEMINI_API_KEY: "gemini-secret-placeholder",
      VITE_HCAPTCHA_SITE_KEY: "sitekey-placeholder",
      VERCEL_ENV: "production",
    });

    expect(inventory.environment).toBe("production");
    expect(inventory.source).toBe("server_runtime");
    expect(inventory.integrations.find((item) => item.id === "supabase-database")?.status)
      .toBe("configured");
    expect(inventory.integrations.find((item) => item.id === "supabase-service-role")?.status)
      .toBe("configured");
    expect(inventory.integrations.find((item) => item.id === "karacter-gemini-api")?.status)
      .toBe("configured");
    expect(inventory.integrations.some((item) => item.id === "lovable-ai-gateway")).toBe(false);
    expect(JSON.stringify(inventory)).not.toContain("server-secret-placeholder");
    expect(JSON.stringify(inventory)).not.toContain("public-key-placeholder");
    expect(JSON.stringify(inventory)).not.toContain("gemini-secret-placeholder");
  });

  it("fails closed when required Supabase runtime configuration is missing", () => {
    const inventory = buildConnectInventory({});
    expect(inventory.environment).toBe("unknown");
    expect(inventory.integrations.find((item) => item.id === "supabase-database")?.status)
      .toBe("missing");
    expect(inventory.integrations.find((item) => item.id === "karacter-gemini-api")?.status)
      .toBe("missing");
  });

  it("identifies OAuth as an implemented redirect flow, not a pasted API key", () => {
    const inventory = buildConnectInventory({});
    const google = inventory.integrations.find((item) => item.id === "google-oauth");
    expect(google?.status).toBe("implemented");
    expect(google?.connectionType).toBe("OAuth redirect");
    expect(google?.credentialLabel).toBeUndefined();
  });
});
