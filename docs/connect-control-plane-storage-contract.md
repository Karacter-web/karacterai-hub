# Connect control-plane storage contract

This document defines the storage contract for the independent Karacter Hub Connect capability. The user's external Supabase project is authoritative. Schema and function changes must be represented by reviewed migrations in this repository and applied only after explicit approval; Lovable.dev is not the database deployment authority.

## Why durable storage is required

The current external Supabase project has application tables for profiles, conversations, messages, user roles, and admin audit logs. It does not currently have an integration connection registry or tool-permission registry. OAuth tokens, API keys, refresh tokens, and webhook secrets must not be placed in those user-facing tables or in browser storage.

## Required server-side data model

Create an admin-managed connection registry with these fields:

- Connection ID (UUID primary key)
- Provider identifier from a server-side allowlist
- Connection kind (oauth, api_key, or webhook)
- Display name and non-secret provider metadata
- Connection status and timestamps (connected_at, last_verified_at, revoked_at)
- Vault secret ID only; never the credential itself
- OAuth scopes granted, when applicable
- Creator/updater user IDs and a sanitized last-error code

Create a separate MCP tool-permission registry keyed by connection and tool identifier. Permissions must default to denied; an administrator must explicitly enable each tool. Do not infer permissions from the provider connection being active.

Enable RLS on both tables. Only administrators should be able to view/manage connection metadata. Credential values must be accessed only by trusted server code, not by direct browser table access.

## Current status

The connected Supabase project has application tables for profiles, conversations, messages, user roles and admin audit logs. The complete integration connection registry and tool-permission registry described below have not been verified as deployed. The unused credential-provider adapter that referenced non-existent Vault RPC wrappers has been removed with the legacy Admin AI subsystem. No agent credential-grant lifecycle is currently implemented; do not report one as operational.

This Connect contract is separate from the retired Admin AI / Guardian gateway. Do not introduce a Render service, external agent gateway or Lovable Cloud dependency to implement it.

## Required server-side data model

Create an admin-managed connection registry with these fields:

- Connection ID (UUID primary key)
- Provider identifier from a server-side allowlist
- Connection kind (oauth, api_key, or webhook)
- Display name and non-secret provider metadata
- Connection status and timestamps (connected_at, last_verified_at, revoked_at)
- Vault secret ID only; never the credential itself
- OAuth scopes granted, when applicable
- Creator/updater user IDs and a sanitized last-error code

Create a separate MCP tool-permission registry keyed by connection and tool identifier. Permissions must default to denied; an administrator must explicitly enable each tool. Do not infer permissions from the provider connection being active.

Enable RLS on both tables. Only administrators should be able to view/manage connection metadata. Credential values must be accessed only by trusted server code, not by direct browser table access.

## Vault operations required

The intended server-only adapter contract includes:

- `karacter_vault_create_secret(p_provider, p_connection_id, p_secret)` returns a Vault secret UUID.
- `karacter_vault_update_secret(p_secret_id, p_secret)` returns no secret material.
- `karacter_vault_read_secret(p_secret_id)` returns the decrypted value only to the trusted server caller.
- `karacter_vault_delete_secret(p_secret_id)` revokes/removes the Vault entry.

These functions must have a fixed search path, validate provider/secret inputs, avoid logging secret values, and revoke execution from PUBLIC, anon and authenticated. Grant execution only to the intended trusted server credential. Do not expose a credential-returning RPC to ordinary authenticated browser sessions.

The server must first validate the user's session and admin role using a user-scoped client. Only then may it call a server-only Vault adapter. The service-role key must never be included in client bundles or returned by an API.

## OAuth lifecycle requirements

- Provider-specific authorization URLs, scopes, token exchange and refresh behavior.
- One-time OAuth state with expiry and CSRF protection; PKCE where supported.
- Callback validates state and exact redirect URI before exchanging the code.
- Access and refresh tokens are stored in Vault; only the Vault secret ID and sanitized metadata are persisted.
- Disconnect revokes provider tokens when supported, removes the Vault secret and marks the registry entry revoked.
- Credential replacement is transactional from the application's perspective: test the new credential first, then replace the active secret; retain no plaintext backup.

## MCP and n8n requirements

- MCP registration validates HTTPS endpoints and blocks loopback, private-network and cloud-metadata destinations to prevent SSRF.
- Discover tools without granting them; all tool permissions begin disabled.
- MCP execution is server-side, bounded by timeout/response-size limits, and uses only the selected connection's Vault credential.
- n8n connection verification uses its authenticated API, not environment-variable presence. Workflow selection and execution permissions are separate from the API connection.
- Store workflow IDs and safe labels only; webhook URLs and API keys are sensitive and belong in Vault.

## Audit and operational checks

Use the existing `public.admin_audit_logs` table for Connect, disconnect, verification, credential replacement/rotation, MCP permission changes and n8n workflow selection. Audit metadata must contain provider/connection IDs and result codes only—never tokens, API keys, authorization codes, request headers or secret-bearing response bodies.

Do not apply any schema migration remotely as part of this contract without the user's explicit approval.
