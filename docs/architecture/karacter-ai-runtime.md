# Karacter AI runtime and provider tool boundaries

## Current assistant construction

Karacter Chat is the authenticated end-user assistant. Its text runtime is implemented in:

- `src/routes/api/chat.$threadId.ts`: authenticates the user, validates the request, checks conversation ownership, loads that user's profile language and conversation history, enforces rate limits, persists the user message, and streams the generated reply.
- `src/lib/assistant-prompt.server.ts`: builds a compact system instruction from the selected language and task. The current prompt library has task-specific instructions for chat, summarization, translation, writing and OCR.
- `src/lib/karacter-gemini.server.ts`: calls the Google Gemini Developer API directly using the server-only `GEMINI_API_KEY`, then parses the provider's server-sent event stream and yields text deltas. `src/lib/karacter-ai-models.ts` selects `gemini-3.8-flash` for this chat path; Google currently documents this model ID for Gemini API use. The same file declares transcription and speech model constants, but the current live voice component uses the ElevenLabs agent path rather than those Gemini audio constants.
- Supabase Auth and the user's RLS-protected `conversations`, `messages` and `profiles` records provide identity, ownership and persistence.
- `src/lib/ai-rate-limit.server.ts` enforces text-generation limits. A successful streamed reply is saved against the same user's conversation.

The current chat generation path does not use Vercel AI SDK as its model orchestration runtime. The `ai` and `@ai-sdk/react` packages are present for UI/types and other AI-related components, but the primary text-generation server path is a direct Gemini REST/SSE call.

Live voice is a separate, opt-in flow. `src/routes/api/voice/session.ts` verifies consent, conversation ownership, rate limits and an active-session lease, then obtains a short-lived ElevenLabs conversation token using server-side credentials. `src/components/karacter/voice-conversation.tsx` connects the browser directly to the configured ElevenLabs Conversational AI agent after explicit consent and microphone permission. The agent's underlying language model and prompt are configured in the ElevenLabs account; this repository does not verify which model backs that agent or demonstrate a call from the voice path into the direct Gemini chat endpoint. The server records consent events and a `voice_sessions` row, but the current code does not persist the voice transcript as rows in the `messages` table.

## Is the assistant running?

The source code contains an implemented Gemini streaming path and an ElevenLabs live-voice path with server-side configuration checks. The repository alone cannot prove that the deployed environment has valid `GEMINI_API_KEY`, `ELEVENLABS_API_KEY` or `ELEVENLABS_SPEECH_ENGINE_ID` values, that provider billing is active, or that live production requests succeed. Runtime readiness therefore remains environment-dependent and must be tested on the target deployment.

## Current limitations

- The text prompt builder is deliberately small and task-oriented. It is not yet a structured prompt library with separate read/write policy layers, typed tool registry, explicit action confirmation policy, model budget policy or tool execution lifecycle.
- The current chat endpoint does not expose external provider tools to Gemini. Provider integrations are separate from model inference.
- No provider credential is passed into the browser or model prompt.
- Vercel AI SDK is not a substitute for provider authorization. It can provide model/tool/streaming abstractions in a later phase, but any external action must still pass through the Karacter Hub server-side permission gateway.

## Provider connection and permission boundary

The user-owned provider integration architecture separates three layers:

1. **Provider credential permissions** — the scopes and key restrictions enforced by the external provider. Karacter Hub cannot grant permissions the external credential does not possess.
2. **Karacter Hub resource grants** — the user selects specific resources and capabilities for a provider connection. These grants can only narrow provider access.
3. **Execution authorization** — every tool action is authenticated for the current user and checked against the selected resource and capability immediately before the provider API call.

The shared provider adapter contract is in `src/lib/integrations/provider-adapters.server.ts`. Adapters expose credential validation, account discovery, resource listing, capability declarations and execution. User credentials are stored in Supabase Vault through server-only RPC wrappers in `src/lib/integrations/providers.server.ts`.

The permission gateway in `src/lib/integrations/provider-gateway.server.ts` loads resources from the provider, persists user-selected grants through service-role-only database functions, and checks the exact user/provider/resource/capability tuple before execution. Action audit records contain request identifiers, user IDs, provider, resource, capability, status and an error code; they do not contain API keys or action request bodies.

High-impact actions require an additional confirmation signal. Resend email sending is confirmation-gated. The current adapter set intentionally exposes read-only Clerk capabilities and does not add credential-management or destructive Clerk operations.

## Provider adapter scope

| Provider | Credential validation | Resources | Current capabilities |
| --- | --- | --- | --- |
| Apify | `GET /v2/users/me` | User-owned Actors | Actor read and run |
| Firecrawl | `GET /v2/team/credit-usage` | Team account | Scrape, crawl, search, map |
| Clerk | `GET /v1/instance` | Clerk instance | Instance, users and organizations read |
| Resend | `GET /domains` | Sending domains | Domain read and confirmation-gated email send |

Provider key permissions vary. For example, Resend domain discovery requires a key that can read domains; a send-only key cannot be used for that validation/resource-discovery flow. Clerk secret keys are instance credentials rather than a user-consent OAuth grant. Users should use restricted keys where the provider supports them and only grant the minimum Karacter Hub capabilities required.

## Next security and product work

- Complete unit tests for each provider adapter, API error mapping, resource grant validation and cross-user isolation.
- Add a durable, typed action audit viewer only if the product needs it; the database currently records audit events server-side.
- Add rate limits, per-provider quotas, response-size limits and idempotency for external writes.
- Add resource-specific provider capability discovery where provider APIs expose it.
- Consider a Vercel AI SDK tool runtime only after tool schemas, authorization and confirmation UX are independently tested. Keep the Gemini inference key server-only and never make the model the authority for access control.
