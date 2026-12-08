import type { SupabaseClient } from "@supabase/supabase-js";

export type CredentialProvider = {
  createSecret(input: {
    provider: string;
    connectionId: string;
    secret: string;
  }): Promise<string>;
  replaceSecret(input: {
    secretId: string;
    secret: string;
    verifyNewSecret: (secret: string) => Promise<boolean>;
  }): Promise<void>;
  readSecret(secretId: string): Promise<string>;
  deleteSecret(secretId: string): Promise<void>;
};

type VaultRpcError = {
  code?: string;
  message?: string;
};

type VaultRpcClient = {
  rpc: (
    functionName: string,
    args?: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: VaultRpcError | null }>;
};

export type CredentialProviderErrorCode =
  | "invalid_input"
  | "verification_failed"
  | "vault_unavailable"
  | "vault_operation_failed";

export class CredentialProviderError extends Error {
  constructor(
    public readonly code: CredentialProviderErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "CredentialProviderError";
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PROVIDER_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const MAX_SECRET_LENGTH = 64 * 1024;

function validateSecret(secret: string): void {
  if (typeof secret !== "string" || secret.trim().length === 0 || secret.length > MAX_SECRET_LENGTH) {
    throw new CredentialProviderError(
      "invalid_input",
      "Credential must be non-empty and no larger than 64 KiB.",
    );
  }
}

function validateSecretId(secretId: string): void {
  if (!UUID_PATTERN.test(secretId)) {
    throw new CredentialProviderError("invalid_input", "Invalid Vault secret identifier.");
  }
}

function unwrapVaultError(error: VaultRpcError | null): never {
  if (error) {
    // Missing wrapper functions mean the external Supabase database contract has
    // not been deployed yet. Keep the raw PostgREST error out of the response.
    if (error.code === "PGRST202" || error.code === "PGRST205" || error.code === "42883") {
      throw new CredentialProviderError(
        "vault_unavailable",
        "The server-side Supabase Vault adapter is not deployed in the connected database yet.",
      );
    }
    throw new CredentialProviderError(
      "vault_operation_failed",
      "Supabase Vault could not complete the credential operation.",
    );
  }
  throw new CredentialProviderError("vault_operation_failed", "Supabase Vault returned an invalid response.");
}

/**
 * Server-only adapter for the external Supabase, service-role-only Vault RPC
 * contract. The browser must never instantiate this provider.
 */
export class SupabaseVaultCredentialProvider implements CredentialProvider {
  private readonly rpcClient: VaultRpcClient;

  constructor(client: SupabaseClient | VaultRpcClient) {
    this.rpcClient = client as unknown as VaultRpcClient;
  }

  async createSecret(input: {
    provider: string;
    connectionId: string;
    secret: string;
  }): Promise<string> {
    if (!PROVIDER_PATTERN.test(input.provider) || !UUID_PATTERN.test(input.connectionId)) {
      throw new CredentialProviderError("invalid_input", "Invalid provider or connection identifier.");
    }
    validateSecret(input.secret);

    const { data, error } = await this.rpcClient.rpc("karacter_vault_create_secret", {
      p_provider: input.provider,
      p_connection_id: input.connectionId,
      p_secret: input.secret,
    });
    if (error) unwrapVaultError(error);
    if (typeof data !== "string" || !UUID_PATTERN.test(data)) {
      return unwrapVaultError(null);
    }
    return data;
  }

  async replaceSecret(input: {
    secretId: string;
    secret: string;
    verifyNewSecret: (secret: string) => Promise<boolean>;
  }): Promise<void> {
    validateSecretId(input.secretId);
    validateSecret(input.secret);

    let verified = false;
    try {
      verified = await input.verifyNewSecret(input.secret);
    } catch {
      verified = false;
    }
    if (!verified) {
      throw new CredentialProviderError(
        "verification_failed",
        "The replacement credential failed provider verification; the active credential was not changed.",
      );
    }

    const { error } = await this.rpcClient.rpc("karacter_vault_update_secret", {
      p_secret_id: input.secretId,
      p_secret: input.secret,
    });
    if (error) unwrapVaultError(error);
  }

  async readSecret(secretId: string): Promise<string> {
    validateSecretId(secretId);
    const { data, error } = await this.rpcClient.rpc("karacter_vault_read_secret", {
      p_secret_id: secretId,
    });
    if (error) unwrapVaultError(error);
    if (typeof data !== "string" || data.length === 0) {
      return unwrapVaultError(null);
    }
    return data;
  }

  async deleteSecret(secretId: string): Promise<void> {
    validateSecretId(secretId);
    const { error } = await this.rpcClient.rpc("karacter_vault_delete_secret", {
      p_secret_id: secretId,
    });
    if (error) unwrapVaultError(error);
  }
}


/** Lazily loads the generated server-only service-role client. */
export async function getSupabaseVaultCredentialProvider(): Promise<SupabaseVaultCredentialProvider> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return new SupabaseVaultCredentialProvider(supabaseAdmin);
}
