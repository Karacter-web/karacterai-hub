import { useCallback, useEffect, useRef, useState } from "react";
import { ConversationProvider, useConversation } from "@elevenlabs/react";
import { Mic, MicOff, PhoneOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

type VoiceConversationProps = {
  conversationId: string;
  onConversationUpdate?: () => void;
};

type VoiceSessionResponse = {
  token?: string;
  sessionId?: string;
  error?: string;
};

async function voiceRequest<T>(body: Record<string, string>): Promise<T> {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) {
    throw new Error("Your sign-in has expired. Sign in again to use voice.");
  }

  const response = await fetch("/api/voice/session", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${data.session.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });

  const payload = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response.ok) {
    throw new Error(payload?.error ?? "The voice request could not be completed.");
  }
  if (!payload) throw new Error("The voice service returned an invalid response.");
  return payload;
}

function VoiceConversationControls({
  conversationId,
  onConversationUpdate,
}: VoiceConversationProps) {
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const setVoiceBusy = useCallback((value: boolean) => {
    busyRef.current = value;
    setBusy(value);
  }, []);
  const [voiceError, setVoiceError] = useState("");
  const sessionIdRef = useRef<string | null>(null);
  const finishInProgress = useRef(false);
  const manualStopRef = useRef(false);
  const hasStartedRef = useRef(false);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startAgainRef = useRef<(() => void) | null>(null);

  const finishSession = useCallback(async () => {
    const sessionId = sessionIdRef.current;
    if (!sessionId || finishInProgress.current) return;
    finishInProgress.current = true;
    sessionIdRef.current = null;
    try {
      await voiceRequest({ action: "end", sessionId });
    } catch (error) {
      console.warn("[voice] Session close could not be saved.", error);
    } finally {
      finishInProgress.current = false;
      onConversationUpdate?.();
    }
  }, [onConversationUpdate]);

  const conversation = useConversation({
    onMessage: () => onConversationUpdate?.(),
    onDisconnect: () => {
      const shouldReconnect = hasStartedRef.current && !manualStopRef.current;
      hasStartedRef.current = false;
      void finishSession().finally(() => {
        if (!shouldReconnect || manualStopRef.current) return;
        setVoiceBusy(true);
        reconnectTimerRef.current = setTimeout(() => {
          reconnectTimerRef.current = null;
          setVoiceBusy(false);
          startAgainRef.current?.();
        }, 1200);
      });
    },
    onError: (message) => {
      manualStopRef.current = true;
      hasStartedRef.current = false;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
      setVoiceBusy(false);
      setVoiceError(typeof message === "string" ? message : "The voice connection failed.");
      void finishSession();
    },
  });

  const endSessionRef = useRef(conversation.endSession);
  endSessionRef.current = conversation.endSession;
  const finishSessionRef = useRef(finishSession);
  finishSessionRef.current = finishSession;

  useEffect(() => {
    let active = true;
    void voiceRequest<{ accepted: boolean }>({ action: "status" })
      .then((result) => {
        if (active) setConsentAccepted(result.accepted);
      })
      .catch((error) => {
        if (active) setVoiceError(error instanceof Error ? error.message : "Voice privacy settings could not be checked.");
      });
    return () => {
      active = false;
    };
  }, []);

  const startConversation = useCallback(async (acceptConsent: boolean, forceReconnect = false) => {
    if (busyRef.current || (!forceReconnect && conversation.status !== "disconnected")) return;
    setVoiceBusy(true);
    manualStopRef.current = false;
    hasStartedRef.current = false;
    setVoiceError("");

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("This browser cannot access a microphone. Use a supported browser over HTTPS.");
      }

      if (acceptConsent) {
        await voiceRequest({ action: "accept" });
        setConsentAccepted(true);
      }

      // Ask the browser for microphone permission only after the user accepts
      // the Karacter privacy notice, and before requesting a provider token.
      const microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
      microphone.getTracks().forEach((track) => track.stop());

      const session = await voiceRequest<VoiceSessionResponse>({
        action: "start",
        conversationId,
      });
      if (!session.token || !session.sessionId) {
        throw new Error("The voice provider did not return a valid session.");
      }
      sessionIdRef.current = session.sessionId;

      await conversation.startSession({
        conversationToken: session.token,
      });
      hasStartedRef.current = true;
      setConsentOpen(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : "The voice session could not start.";
      setVoiceError(
        message.includes("Permission") || message.includes("NotAllowedError")
          ? "Microphone access was denied. Allow microphone access in your browser settings and try again."
          : message,
      );
      await finishSession();
    } finally {
      setVoiceBusy(false);
    }
  }, [conversation, conversation.status, conversationId, finishSession, setVoiceBusy]);

  startAgainRef.current = () => {
    void startConversation(false, true);
  };

  async function stopConversation() {
    manualStopRef.current = true;
    hasStartedRef.current = false;
    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    reconnectTimerRef.current = null;
    setVoiceBusy(true);
    try {
      await conversation.endSession();
    } finally {
      await finishSession();
      setVoiceBusy(false);
    }
  }

  async function revokeConsent() {
    manualStopRef.current = true;
    hasStartedRef.current = false;
    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    reconnectTimerRef.current = null;
    setVoiceBusy(true);
    try {
      if (conversation.status !== "disconnected") await conversation.endSession();
      await voiceRequest({ action: "revoke" });
      setConsentAccepted(false);
      setConsentOpen(false);
      setVoiceError("");
      await finishSession();
    } catch (error) {
      setVoiceError(error instanceof Error ? error.message : "Voice consent could not be revoked.");
    } finally {
      setVoiceBusy(false);
    }
  }

  useEffect(() => () => {
    manualStopRef.current = true;
    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    reconnectTimerRef.current = null;
    endSessionRef.current();
    void finishSessionRef.current();
  }, []);

  const connected = conversation.status === "connected";
  const connecting = conversation.status === "connecting";

  return (
    <div className="voice-conversation">
      {connected ? (
        <div className="voice-conversation__active">
          <span
            className={`voice-conversation__orb ${conversation.isSpeaking ? "voice-conversation__orb--speaking" : "voice-conversation__orb--listening"}`}
            aria-hidden="true"
          />
          <div className="voice-conversation__status" aria-live="polite">
            <strong>{conversation.isSpeaking ? "Karacter is speaking" : "Listening to you"}</strong>
            <span>{conversation.isSpeaking ? "You can interrupt at any time." : "Speak naturally. Pauses finish turns; the connection refreshes automatically when needed."}</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={conversation.isMuted ? "Unmute microphone" : "Mute microphone"}
            onClick={() => conversation.setMuted(!conversation.isMuted)}
            disabled={busy}
          >
            {conversation.isMuted ? <MicOff aria-hidden="true" /> : <Mic aria-hidden="true" />}
          </Button>
          <Button type="button" variant="destructive" size="icon" aria-label="End voice conversation" onClick={() => void stopConversation()} disabled={busy}>
            <PhoneOff aria-hidden="true" />
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            if (consentAccepted) void startConversation(false);
            else setConsentOpen(true);
          }}
          disabled={busy || connecting}
          aria-label="Start live voice conversation"
        >
          <Mic aria-hidden="true" />
          {connecting || busy ? "Connecting…" : "Talk to Karacter"}
        </Button>
      )}

      {consentAccepted && !connected && (
        <Button type="button" variant="ghost" size="sm" onClick={() => void revokeConsent()} disabled={busy}>
          Revoke voice consent
        </Button>
      )}

      {voiceError && <p className="assistant-composer-tools__error" role="alert">{voiceError}</p>}

      {consentOpen && (
        <div className="voice-consent-backdrop" role="presentation">
          <section className="voice-consent-dialog" role="dialog" aria-modal="true" aria-labelledby="voice-consent-title">
            <h2 id="voice-consent-title">Enable live voice</h2>
            <p>Karacter Hub needs microphone access to support a two-way voice conversation.</p>
            <ul>
              <li>ElevenLabs processes live audio for speech recognition and spoken playback.</li>
              <li>Gemini processes the transcript to generate Karacter AI's replies.</li>
              <li>Conversation transcripts and session details are saved to your Karacter Hub account and linked to this conversation.</li>
              <li>Karacter Hub does not store microphone audio recordings. ElevenLabs handles live audio processing under the provider's privacy and retention settings.</li>
            </ul>
            <p>You can end a session or revoke voice consent at any time.</p>
            <div className="voice-consent-dialog__actions">
              <Button type="button" variant="ghost" onClick={() => setConsentOpen(false)} disabled={busy}>Not now</Button>
              <Button type="button" onClick={() => void startConversation(true)} disabled={busy}>
                {busy ? "Preparing…" : "Agree and continue"}
              </Button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export function VoiceConversation(props: VoiceConversationProps) {
  return (
    <ConversationProvider serverLocation="global">
      <VoiceConversationControls {...props} />
    </ConversationProvider>
  );
}
