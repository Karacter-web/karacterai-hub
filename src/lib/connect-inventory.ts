export type ConnectStatus =
  | "configured"
  | "missing"
  | "managed_externally"
  | "available"
  | "implemented"
  | "not_detected";

export type ConnectIntegration = {
  id: string;
  name: string;
  category: "platform" | "authentication" | "security" | "ai" | "automation" | "developer";
  connectionType: string;
  status: ConnectStatus;
  summary: string;
  configurationSource: string;
  detail: string;
  credentialStatus?: ConnectStatus;
  credentialLabel?: string;
  manageUrl?: string;
};

export type ConnectInventory = {
  supabaseTarget: string | null;
  environment: "production" | "preview" | "development" | "unknown";
  source: "server_runtime";
  integrations: ConnectIntegration[];
};

type RuntimeEnvironment = Record<string, string | undefined>;

function isPresent(env: RuntimeEnvironment, name: string): boolean {
  return typeof env[name] === "string" && env[name]!.trim().length > 0;
}

/**
 * Returns configuration metadata only. Secret values are never included.
 * This inventory combines runtime environment presence with known, reviewed
 * integrations in the repository and live Supabase project.
 */
export function buildConnectInventory(env: RuntimeEnvironment): ConnectInventory {
  const supabaseReady = isPresent(env, "SUPABASE_URL") && isPresent(env, "SUPABASE_PUBLISHABLE_KEY");
  const captchaSiteKeyPresent = isPresent(env, "VITE_HCAPTCHA_SITE_KEY");
  const geminiKeyPresent = isPresent(env, "GEMINI_API_KEY");
  const n8nConfigured = isPresent(env, "N8N_BASE_URL") && isPresent(env, "N8N_API_KEY");
  const vercelEnvironment = env["VERCEL_ENV"];
  const environment: ConnectInventory["environment"] =
    vercelEnvironment === "production"
      ? "production"
      : vercelEnvironment === "preview"
        ? "preview"
        : env["NODE_ENV"] === "development"
          ? "development"
          : "unknown";

  let supabaseTarget: string | null = null;
  try {
    supabaseTarget = env["SUPABASE_URL"] ? new URL(env["SUPABASE_URL"]!).hostname : null;
  } catch {
    supabaseTarget = null;
  }

  return {
    supabaseTarget,
    environment,
    source: "server_runtime",
    integrations: [
      {
        id: "supabase-database",
        name: "Supabase Database",
        category: "platform",
        connectionType: "Project environment configuration",
        status: supabaseReady ? "configured" : "missing",
        summary: "External Supabase project used by Karacter Hub.",
        configurationSource: "Server runtime environment",
        detail: "The inventory checks only whether the server URL and publishable key are present. It does not disclose either value or inspect Vercel's environment dashboard.",
      },
      {
        id: "supabase-service-role",
        name: "Supabase privileged server key",
        category: "security",
        connectionType: "Server-only secret",
        status: isPresent(env, "SUPABASE_SERVICE_ROLE_KEY") ? "configured" : "missing",
        summary: "Privileged key status for trusted server operations.",
        configurationSource: "Server runtime environment",
        detail: "Presence only. The key is never returned. It bypasses RLS and must remain server-side; its presence does not mean the app actively uses it.",
        credentialStatus: isPresent(env, "SUPABASE_SERVICE_ROLE_KEY") ? "configured" : "missing",
        credentialLabel: "Server-only key",
      },
      {
        id: "supabase-auth",
        name: "Supabase Auth",
        category: "authentication",
        connectionType: "Supabase-managed authentication",
        status: supabaseReady ? "managed_externally" : "missing",
        summary: "Email/password authentication and OAuth redirect flows.",
        configurationSource: "External Supabase Auth settings",
        detail: "The app uses Supabase Auth. Provider enablement and provider credentials are managed in the connected Supabase project's Auth settings and are not readable through this runtime inventory.",
        manageUrl: "https://supabase.com/dashboard/project/rhcxjcklfbiyqtvkxmjt/auth/providers",
      },
      {
        id: "google-oauth",
        name: "Google OAuth",
        category: "authentication",
        connectionType: "OAuth redirect",
        status: "implemented",
        summary: "Google sign-in is implemented through Supabase Auth.",
        configurationSource: "Supabase Auth provider configuration",
        detail: "OAuth does not require an API key to be pasted into this dashboard. This inventory confirms the application flow exists, not whether Google provider credentials are currently enabled in Supabase.",
        manageUrl: "https://supabase.com/dashboard/project/rhcxjcklfbiyqtvkxmjt/auth/providers",
      },
      {
        id: "github-oauth",
        name: "GitHub OAuth",
        category: "authentication",
        connectionType: "OAuth redirect",
        status: "implemented",
        summary: "GitHub sign-in is implemented through Supabase Auth.",
        configurationSource: "Supabase Auth provider configuration",
        detail: "OAuth does not require an API key to be pasted into this dashboard. This inventory confirms the application flow exists, not whether GitHub provider credentials are currently enabled in Supabase.",
        manageUrl: "https://supabase.com/dashboard/project/rhcxjcklfbiyqtvkxmjt/auth/providers",
      },
      {
        id: "hcaptcha",
        name: "hCaptcha",
        category: "security",
        connectionType: "CAPTCHA sitekey + Supabase Auth secret",
        status: captchaSiteKeyPresent ? "configured" : "missing",
        summary: "Auth CAPTCHA sitekey availability in the current server environment.",
        configurationSource: "Frontend build configuration and Supabase Auth",
        detail: "Only sitekey presence is checked. The hCaptcha secret is configured in Supabase Auth and cannot be verified or retrieved from this app runtime. Your recent manual test confirmed the challenge is working on the deployed login page.",
        credentialStatus: "managed_externally",
        credentialLabel: "Secret managed in Supabase Auth",
      },
      {
        id: "karacter-gemini-api",
        name: "Google Gemini API",
        category: "ai",
        connectionType: "Server-side API key",
        status: geminiKeyPresent ? "configured" : "missing",
        summary: "Direct Gemini inference for the global Karacter AI assistant.",
        configurationSource: "Server runtime environment",
        detail: "Presence only. GEMINI_API_KEY is never returned or exposed to browser code. This check does not perform a live model request.",
        credentialStatus: geminiKeyPresent ? "configured" : "missing",
        credentialLabel: "Server-only Gemini API key",
      },
      {
        id: "supabase-vault",
        name: "Supabase Vault",
        category: "security",
        connectionType: "Supabase-managed encrypted secret store",
        status: "available",
        summary: "Vault extension is installed in the connected Supabase project.",
        configurationSource: "Supabase database extension",
        detail: "Vault is available at the database level. The application Vault API uses reviewed server-only RPC wrappers; their deployment and grants must be verified against the tracked migration history before this capability is considered operational. This page does not read decrypted Vault secrets.",
        manageUrl: "https://supabase.com/dashboard/project/rhcxjcklfbiyqtvkxmjt/integrations/vault",
      },
      {
        id: "mcp",
        name: "MCP servers",
        category: "developer",
        connectionType: "MCP client / server authorization",
        status: "not_detected",
        summary: "No application-level MCP server registry or runtime was found.",
        configurationSource: "Repository source audit",
        detail: "MCP connection management and tool execution are not implemented in the current app. OAuth-capable MCP servers should use their authorization flow rather than assuming an API-key form.",
      },
      {
        id: "n8n",
        name: "n8n Automation",
        category: "automation",
        connectionType: "OAuth, webhook, or service credential depending on workflow",
        status: n8nConfigured ? "configured" : "not_detected",
        summary: n8nConfigured
          ? "n8n server settings are present; use live verification to confirm connectivity."
          : "No n8n server configuration was detected in this runtime.",
        configurationSource: "Server runtime environment",
        detail: "Only N8N_BASE_URL and N8N_API_KEY presence is checked here. The live verification action sends a bounded authenticated request to the n8n workflow API; the key and response body are never returned.",
      },
      {
        id: "1password",
        name: "1Password",
        category: "security",
        connectionType: "OAuth or service-account authorization",
        status: "not_detected",
        summary: "No 1Password integration adapter was found in the repository.",
        configurationSource: "Repository source audit",
        detail: "A future integration should use a supported authorization flow or service account with least-privilege vault access. No 1Password token is requested or stored here.",
      },
    ],
  };
}
