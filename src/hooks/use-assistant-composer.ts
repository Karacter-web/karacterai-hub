import { useRef, useState } from "react";

export type AssistantAttachment = {
  id: string;
  name: string;
  text: string;
};

const MAX_FILE_SIZE = 128 * 1024;
const MAX_ATTACHMENTS = 5;
const MAX_PROMPT_LENGTH = 8000;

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

export function useAssistantComposer() {
  const [attachments, setAttachments] = useState<AssistantAttachment[]>([]);
  const [attachmentError, setAttachmentError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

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

  return {
    attachments,
    attachmentError,
    fileInputRef,
    addFiles,
    removeAttachment,
    clearAttachments,
  };
}
