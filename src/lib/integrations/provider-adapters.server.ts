export type ManagedProvider = "apify" | "firecrawl" | "clerk" | "resend";

export type ProviderAccount = {
  id: string;
  displayName: string;
  metadata: Record<string, unknown>;
};

export type ProviderResource = {
  id: string;
  name: string;
  capabilities: string[];
  metadata?: Record<string, unknown>;
};

export type ProviderExecution = {
  provider: ManagedProvider;
  resourceId: string;
  capability: string;
  input: Record<string, unknown>;
  confirmed?: boolean;
};

export interface ProviderAdapter {
  readonly provider: ManagedProvider;
  readonly capabilities: readonly string[];
  validateCredentials(apiKey: string): Promise<ProviderAccount>;
  getAccount(apiKey: string): Promise<ProviderAccount>;
  listResources(apiKey: string): Promise<ProviderResource[]>;
  execute(apiKey: string, request: ProviderExecution): Promise<unknown>;
  revoke(): Promise<boolean>;
}

type JsonObject = Record<string, unknown>;

async function requestJson<T extends JsonObject>(
  url: string,
  apiKey: string,
  init: RequestInit = {},
  provider: ManagedProvider,
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${apiKey}`);
  headers.set("Accept", "application/json");
  if (init.body) headers.set("Content-Type", "application/json");
  headers.set("User-Agent", "KaracterHub/1.0");
  const response = await fetch(url, { ...init, headers, signal: AbortSignal.timeout(20_000) });
  const payload = await response.json().catch(() => ({})) as JsonObject;
  if (!response.ok) {
    if (response.status === 401) throw new Error(`${provider} rejected this credential. Check the key and try again.`);
    if (response.status === 403) throw new Error(`${provider} accepted the request but this credential lacks the required provider permission.`);
    if (response.status === 429) throw new Error(`${provider} rate limit reached. Try again later.`);
    throw new Error(`${provider} API request failed (HTTP ${response.status}).`);
  }
  return payload as T;
}

function objectInput(value: unknown): JsonObject {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("The provider action input must be a JSON object.");
  }
  const encoded = JSON.stringify(value);
  if (encoded.length > 64_000) throw new Error("The provider action input is too large.");
  return value as JsonObject;
}

function stringInput(input: JsonObject, key: string, maxLength = 2000): string {
  const value = input[key];
  if (typeof value !== "string" || !value.trim() || value.length > maxLength) {
    throw new Error(`A valid ${key} value is required.`);
  }
  return value.trim();
}

function accountResource(id: string, name: string, capabilities: readonly string[]): ProviderResource[] {
  return [{ id, name, capabilities: [...capabilities] }];
}

const apify: ProviderAdapter = {
  provider: "apify",
  capabilities: ["actors:read", "actors:run"],
  async validateCredentials(apiKey) {
    const payload = await requestJson<{ data?: JsonObject }>(
      "https://api.apify.com/v2/users/me", apiKey, {}, "apify",
    );
    const data = payload.data ?? {};
    const id = typeof data["id"] === "string" ? data["id"] : "";
    const username = typeof data["username"] === "string" ? data["username"] : "Apify account";
    if (!id) throw new Error("Apify returned an incomplete account profile.");
    return { id, displayName: username, metadata: { email: data["email"] ?? null } };
  },
  async getAccount(apiKey) { return this.validateCredentials(apiKey); },
  async listResources(apiKey) {
    const payload = await requestJson<{ data?: { items?: JsonObject[] } }>(
      "https://api.apify.com/v2/acts?my=1&limit=100", apiKey, {}, "apify",
    );
    return (payload.data?.items ?? []).flatMap((actor) => {
      const id = typeof actor["id"] === "string" ? actor["id"] : "";
      if (!id) return [];
      const name = typeof actor["name"] === "string" ? actor["name"] : id;
      const username = typeof actor["username"] === "string" ? actor["username"] : "";
      return [{
        id,
        name: username ? `${username}/${name}` : name,
        capabilities: [...this.capabilities],
      }];
    });
  },
  async execute(apiKey, request) {
    const actorUrl = `https://api.apify.com/v2/acts/${encodeURIComponent(request.resourceId)}`;
    if (request.capability === "actors:read") {
      return requestJson(actorUrl, apiKey, {}, "apify");
    }
    if (request.capability !== "actors:run") throw new Error("This Apify capability is not executable.");
    const input = objectInput(request.input);
    return requestJson(
      `${actorUrl}/runs`,
      apiKey,
      { method: "POST", body: JSON.stringify(input) },
      "apify",
    );
  },
  async revoke() { return false; },
};

const firecrawl: ProviderAdapter = {
  provider: "firecrawl",
  capabilities: ["scrape:run", "crawl:run", "search:run", "map:run"],
  async validateCredentials(apiKey) {
    const payload = await requestJson<{ success?: boolean; data?: JsonObject }>(
      "https://api.firecrawl.dev/v2/team/credit-usage", apiKey, {}, "firecrawl",
    );
    const data = payload.data ?? {};
    return {
      id: "team",
      displayName: "Firecrawl team",
      metadata: {
        remainingCredits: data["remainingCredits"] ?? null,
        planCredits: data["planCredits"] ?? null,
        billingPeriodEnd: data["billingPeriodEnd"] ?? null,
      },
    };
  },
  async getAccount(apiKey) { return this.validateCredentials(apiKey); },
  async listResources(apiKey) {
    const account = await this.getAccount(apiKey);
    return accountResource("team", account.displayName, this.capabilities);
  },
  async execute(apiKey, request) {
    const input = objectInput(request.input);
    if (request.resourceId !== "team") throw new Error("Unknown Firecrawl team resource.");
    const endpoints: Record<string, string> = {
      "scrape:run": "/v2/scrape",
      "crawl:run": "/v2/crawl",
      "search:run": "/v2/search",
      "map:run": "/v2/map",
    };
    const endpoint = endpoints[request.capability];
    if (!endpoint) throw new Error("This Firecrawl capability is not executable.");
    if (request.capability === "scrape:run" || request.capability === "crawl:run" || request.capability === "map:run") {
      const target = stringInput(input, "url", 2048);
      if (!/^https?:\/\//i.test(target)) throw new Error("Only HTTP and HTTPS URLs are supported.");
    }
    if (request.capability === "search:run") stringInput(input, "query", 1000);
    return requestJson(`https://api.firecrawl.dev${endpoint}`, apiKey, {
      method: "POST", body: JSON.stringify(input),
    }, "firecrawl");
  },
  async revoke() { return false; },
};

const clerk: ProviderAdapter = {
  provider: "clerk",
  capabilities: ["instance:read", "users:read", "organizations:read"],
  async validateCredentials(apiKey) {
    const payload = await requestJson<JsonObject>("https://api.clerk.com/v1/instance", apiKey, {}, "clerk");
    const id = typeof payload["id"] === "string" ? payload["id"] : "clerk-instance";
    const name = typeof payload["name"] === "string" ? payload["name"] : "Clerk instance";
    return { id, displayName: name, metadata: { environmentType: payload["environment_type"] ?? null } };
  },
  async getAccount(apiKey) { return this.validateCredentials(apiKey); },
  async listResources(apiKey) {
    const account = await this.getAccount(apiKey);
    return accountResource(account.id, account.displayName, this.capabilities);
  },
  async execute(apiKey, request) {
    if (request.resourceId !== "clerk-instance") {
      const account = await this.getAccount(apiKey);
      if (request.resourceId !== account.id) throw new Error("Unknown Clerk instance resource.");
    }
    if (request.capability === "instance:read") {
      return requestJson("https://api.clerk.com/v1/instance", apiKey, {}, "clerk");
    }
    if (request.capability === "users:read") {
      const input = objectInput(request.input);
      const limit = typeof input["limit"] === "number" ? Math.min(50, Math.max(1, Math.floor(input["limit"]))) : 10;
      return requestJson(`https://api.clerk.com/v1/users?limit=${limit}`, apiKey, {}, "clerk");
    }
    if (request.capability === "organizations:read") {
      const input = objectInput(request.input);
      const limit = typeof input["limit"] === "number" ? Math.min(50, Math.max(1, Math.floor(input["limit"]))) : 10;
      return requestJson(`https://api.clerk.com/v1/organizations?limit=${limit}`, apiKey, {}, "clerk");
    }
    throw new Error("This Clerk capability is not executable.");
  },
  async revoke() { return false; },
};

const resend: ProviderAdapter = {
  provider: "resend",
  capabilities: ["domains:read", "emails:send"],
  async validateCredentials(apiKey) {
    const payload = await requestJson<{ data?: JsonObject[] }>(
      "https://api.resend.com/domains?limit=1", apiKey, {}, "resend",
    );
    return {
      id: "resend-account",
      displayName: "Resend account",
      metadata: { domainCountPreview: payload.data?.length ?? 0, permissionMode: "full_access" },
    };
  },
  async getAccount(apiKey) { return this.validateCredentials(apiKey); },
  async listResources(apiKey) {
    const payload = await requestJson<{ data?: JsonObject[] }>(
      "https://api.resend.com/domains?limit=100", apiKey, {}, "resend",
    );
    const domains = payload.data ?? [];
    return domains.flatMap((domain) => {
      const id = typeof domain["id"] === "string" ? domain["id"] : "";
      const name = typeof domain["name"] === "string" ? domain["name"] : id;
      if (!id || !name) return [];
      const verified = domain["status"] === "verified";
      return [{
        id,
        name,
        capabilities: verified ? [...this.capabilities] : ["domains:read"],
        metadata: { status: domain["status"] ?? null },
      }];
    });
  },
  async execute(apiKey, request) {
    if (request.capability === "domains:read") {
      return requestJson(`https://api.resend.com/domains/${encodeURIComponent(request.resourceId)}`, apiKey, {}, "resend");
    }
    if (request.capability === "emails:send") {
      if (request.confirmed !== true) throw new Error("Sending email requires explicit user confirmation.");
      const input = objectInput(request.input);
      const from = stringInput(input, "from", 320);
      const subject = stringInput(input, "subject", 998);
      const recipients = Array.isArray(input["to"]) ? input["to"] : [input["to"]];
      if (recipients.length < 1 || recipients.length > 50 || recipients.some((item) => typeof item !== "string" || item.length > 320)) {
        throw new Error("Provide between 1 and 50 valid recipient email addresses.");
      }
      const body: JsonObject = { from, to: recipients, subject };
      if (typeof input["html"] === "string") body["html"] = input["html"];
      if (typeof input["text"] === "string") body["text"] = input["text"];
      if (!body["html"] && !body["text"]) throw new Error("Provide an html or text email body.");
      const domain = await requestJson<JsonObject>(`https://api.resend.com/domains/${encodeURIComponent(request.resourceId)}`, apiKey, {}, "resend");
      const domainName = typeof domain["name"] === "string" ? domain["name"] : "";
      if (domain["status"] !== "verified" || !domainName || !from.toLowerCase().endsWith("@" + domainName.toLowerCase())) {
        throw new Error("The sender address must belong to the selected verified Resend domain.");
      }
      return requestJson("https://api.resend.com/emails", apiKey, {
        method: "POST", body: JSON.stringify(body),
      }, "resend");
    }
    throw new Error("This Resend capability is not executable.");
  },
  async revoke() { return false; },
};

const adapters: Record<ManagedProvider, ProviderAdapter> = { apify, firecrawl, clerk, resend };

export function getProviderAdapter(provider: ManagedProvider): ProviderAdapter {
  return adapters[provider];
}

export function isManagedProvider(provider: string): provider is ManagedProvider {
  return provider === "apify" || provider === "firecrawl" || provider === "clerk" || provider === "resend";
}
