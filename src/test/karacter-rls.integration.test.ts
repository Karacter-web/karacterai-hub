import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const supabaseUrl = process.env["SUPABASE_URL"];
const publishableKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
const accountAEmail = process.env["SUPABASE_TEST_USER_A_EMAIL"];
const accountAPassword = process.env["SUPABASE_TEST_USER_A_PASSWORD"];
const accountBEmail = process.env["SUPABASE_TEST_USER_B_EMAIL"];
const accountBPassword = process.env["SUPABASE_TEST_USER_B_PASSWORD"];

const configured = Boolean(
  supabaseUrl &&
  publishableKey &&
  accountAEmail &&
  accountAPassword &&
  accountBEmail &&
  accountBPassword,
);

const rlsSuite = configured ? describe : describe.skip;

rlsSuite("Supabase account isolation (integration)", () => {
  const accountA = createClient(
    supabaseUrl ?? "http://127.0.0.1:54321",
    publishableKey ?? "test-key",
    {
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
  const accountB = createClient(
    supabaseUrl ?? "http://127.0.0.1:54321",
    publishableKey ?? "test-key",
    {
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
  let accountAUserId = "";
  let accountBUserId = "";
  let conversationId = "";

  beforeAll(async () => {
    const [signInA, signInB] = await Promise.all([
      accountA.auth.signInWithPassword({
        email: accountAEmail!,
        password: accountAPassword!,
      }),
      accountB.auth.signInWithPassword({
        email: accountBEmail!,
        password: accountBPassword!,
      }),
    ]);

    if (signInA.error) throw signInA.error;
    if (signInB.error) throw signInB.error;
    if (!signInA.data.user || !signInB.data.user) {
      throw new Error("Both dedicated Supabase test accounts must be confirmed.");
    }

    accountAUserId = signInA.data.user.id;
    accountBUserId = signInB.data.user.id;
    if (accountAUserId === accountBUserId) {
      throw new Error("The RLS integration test requires two different user accounts.");
    }

    const { data, error } = await accountA
      .from("conversations")
      .insert({ title: "Temporary RLS integration test" })
      .select("id")
      .single();

    if (error) throw error;
    conversationId = data.id;

    const messageId = crypto.randomUUID();
    const { error: messageError } = await accountA.from("messages").insert({
      conversation_id: conversationId,
      user_id: accountAUserId,
      ui_message_id: messageId,
      role: "user",
      payload: {
        id: messageId,
        role: "user",
        parts: [{ type: "text", text: "Temporary RLS integration test" }],
      },
    });
    if (messageError) throw messageError;
  });

  afterAll(async () => {
    if (conversationId) {
      const { error } = await accountA.from("conversations").delete().eq("id", conversationId);
      if (error) throw error;
    }
    await Promise.all([accountA.auth.signOut(), accountB.auth.signOut()]);
  });

  it("hides another account's profile and conversation", async () => {
    const [ownProfile, profile, ownConversation, conversation] = await Promise.all([
      accountA.from("profiles").select("user_id").eq("user_id", accountAUserId),
      accountB.from("profiles").select("user_id").eq("user_id", accountAUserId),
      accountA.from("conversations").select("id").eq("id", conversationId),
      accountB.from("conversations").select("id").eq("id", conversationId),
    ]);

    expect(ownProfile.error).toBeNull();
    expect(ownProfile.data).toHaveLength(1);
    expect(profile.error).toBeNull();
    expect(profile.data).toEqual([]);
    expect(ownConversation.error).toBeNull();
    expect(ownConversation.data).toHaveLength(1);
    expect(conversation.error).toBeNull();
    expect(conversation.data).toEqual([]);
  });

  it("hides another account's messages and rejects cross-account message writes", async () => {
    const [ownMessages, visibleMessages] = await Promise.all([
      accountA.from("messages").select("id").eq("conversation_id", conversationId),
      accountB.from("messages").select("id").eq("conversation_id", conversationId),
    ]);

    expect(ownMessages.error).toBeNull();
    expect(ownMessages.data).toHaveLength(1);
    expect(visibleMessages.error).toBeNull();
    expect(visibleMessages.data).toEqual([]);

    const messageId = crypto.randomUUID();
    const { error } = await accountB.from("messages").insert({
      conversation_id: conversationId,
      user_id: accountBUserId,
      ui_message_id: messageId,
      role: "user",
      payload: {
        id: messageId,
        role: "user",
        parts: [{ type: "text", text: "Must be rejected by RLS" }],
      },
    });

    expect(error).not.toBeNull();
  });
});
