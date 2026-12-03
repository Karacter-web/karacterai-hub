import { useEffect, useRef, useState } from "react";

export type AssistantAttachment = {
  id: string;
  name: string;
  text: string;
};

const MAX_FILE_SIZE = 128 * 1024;
const MAX_ATTACHMENTS = 5;
const MAX_PROMPT_LENGTH = 8000;

type SpeechResultEvent = {
  resultIndex: number;
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
};

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

type SpeechWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

export function formatMessageWithAttachments(message: string, attachments: AssistantAttachment[]) {
  const content = attachments
    .map((attachment) => `\n\n[Attached file: ${attachment.name}]\n${attachment.text}`)
    .join("");
  const result = `${message.trim()}${content}`;

  if (result.length > MAX_PROMPT_LENGTH) {
    throw new Error("Your message and attached text must be 8,000 characters or fewer.");
  }

  return result;
}

export function useAssistantComposer(onInsertText: (text: string) => void) {
  const [attachments, setAttachments] = useState<AssistantAttachment[]>([]);
  const [attachmentError, setAttachmentError] = useState("");
  const [voiceError, setVoiceError] = useState("");
  const [isListening, setIsListening] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(
    () => () => {
      const recognition = recognitionRef.current;
      if (!recognition) return;
      recognition.onend = null;
      recognition.onerror = null;
      recognition.stop();
      recognitionRef.current = null;
    },
    [],
  );

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;

    const selectedFiles = Array.from(files);
    const remainingSlots = MAX_ATTACHMENTS - attachments.length;
    if (selectedFiles.length > remainingSlots) {
      setAttachmentError(`You can attach up to ${MAX_ATTACHMENTS} text files.`);
      return;
    }

    setAttachmentError("");
    const nextAttachments: AssistantAttachment[] = [];

    for (const file of selectedFiles) {
      if (!/\.(txt|md|csv|json|log)$/i.test(file.name)) {
        setAttachmentError(`${file.name} is not a supported text file.`);
        continue;
      }
      if (file.size > MAX_FILE_SIZE) {
        setAttachmentError(`${file.name} is larger than the 128 KB limit.`);
        continue;
      }

      try {
        nextAttachments.push({
          id: crypto.randomUUID(),
          name: file.name,
          text: await file.text(),
        });
      } catch {
        setAttachmentError(`${file.name} could not be read.`);
      }
    }

    setAttachments((current) => [...current, ...nextAttachments]);
  }

  function removeAttachment(id: string) {
    setAttachments((current) => current.filter((attachment) => attachment.id !== id));
  }

  function clearAttachments() {
    setAttachments([]);
    setAttachmentError("");
  }

  function toggleVoiceInput() {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
      setIsListening(false);
      return;
    }

    const SpeechRecognition =
      (window as SpeechWindow).SpeechRecognition ??
      (window as SpeechWindow).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceError("Voice input is not supported by this browser.");
      return;
    }

    setVoiceError("");
    const recognition = new SpeechRecognition();
    recognition.lang = navigator.language || "en-US";
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .slice(event.resultIndex)
        .filter((result) => result.isFinal)
        .map((result) => result[0]?.transcript ?? "")
        .join(" ")
        .trim();

      if (transcript) onInsertText(transcript);
    };
    recognition.onerror = (event) => {
      setVoiceError(
        event.error === "not-allowed"
          ? "Microphone access was denied. Allow microphone access and try again."
          : "Voice input stopped unexpectedly. Please try again.",
      );
      recognitionRef.current = null;
      setIsListening(false);
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      setIsListening(false);
    };

    try {
      recognition.start();
      recognitionRef.current = recognition;
      setIsListening(true);
    } catch {
      setVoiceError("Voice input could not be started. Please try again.");
      recognitionRef.current = null;
      setIsListening(false);
    }
  }

  return {
    attachments,
    attachmentError,
    voiceError,
    isListening,
    fileInputRef,
    addFiles,
    removeAttachment,
    clearAttachments,
    toggleVoiceInput,
  };
}
