import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import {
  CredentialProviderError,
  SupabaseVaultCredentialProvider,
} from "@/lib/credential-provider.server";

const secretId = "123e4567-e89b-42d3-a456-426614174000";
const connectionId = "123e4567-e89b-42d3-a456-426614174001";

function providerWithRpc(rpc: ReturnType<typeof vi.fn>) {
  return new SupabaseVaultCredentialProvider({ rpc } as unknown as SupabaseClient);
}

describe("Supabase Vault credential provider", () => {
  it("creates a Vault secret and returns only its reference", async () => {
    const secret = "provider-secret-value";
    const rpc = vi.fn().mockResolvedValue({ data: secretId, error: null });
    const provider = providerWithRpc(rpc);

    const result = await provider.createSecret({
      provider: "github",
      connectionId,
      secret,
    });

    expect(result).toBe(secretId);
    expect(rpc).toHaveBeenCalledWith("karacter_vault_create_secret", {
      p_provider: "github",
      p_connection_id: connectionId,
      p_secret: secret,
    });
  });

  it("does not replace an active secret unless the new credential verifies", async () => {
    const rpc = vi.fn();
    const provider = providerWithRpc(rpc);

    await expect(
      provider.replaceSecret({
        secretId,
        secret: "bad-replacement",
        verifyNewSecret: async () => false,
      }),
    ).rejects.toMatchObject<Partial<CredentialProviderError>>({
      code: "verification_failed",
    });

    expect(rpc).not.toHaveBeenCalled();
  });

  it("updates the Vault secret after successful provider verification", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: null });
    const provider = providerWithRpc(rpc);

    await provider.replaceSecret({
      secretId,
      secret: "verified-replacement",
      verifyNewSecret: async () => true,
    });

    expect(rpc).toHaveBeenCalledWith("karacter_vault_update_secret", {
      p_secret_id: secretId,
      p_secret: "verified-replacement",
    });
  });

  it("reads and deletes secrets only through the server RPC adapter", async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: "decrypted-secret", error: null })
      .mockResolvedValueOnce({ data: true, error: null });
    const provider = providerWithRpc(rpc);

    await expect(provider.readSecret(secretId)).resolves.toBe("decrypted-secret");
    await expect(provider.deleteSecret(secretId)).resolves.toBeUndefined();

    expect(rpc).toHaveBeenNthCalledWith(1, "karacter_vault_read_secret", {
      p_secret_id: secretId,
    });
    expect(rpc).toHaveBeenNthCalledWith(2, "karacter_vault_delete_secret", {
      p_secret_id: secretId,
    });
  });

  it("fails closed when the database Vault wrapper is not deployed", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { code: "PGRST202", message: "function not found" },
    });
    const provider = providerWithRpc(rpc);

    await expect(
      provider.createSecret({ provider: "github", connectionId, secret: "secret" }),
    ).rejects.toMatchObject<Partial<CredentialProviderError>>({
      code: "vault_unavailable",
    });
  });
});
