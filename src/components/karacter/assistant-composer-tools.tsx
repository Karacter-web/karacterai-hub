import { FileText, Mic, MicOff, Paperclip, Plus, Sparkles, X } from "lucide-react";
import type { ChangeEvent, RefObject } from "react";

import type { AssistantAttachment } from "@/hooks/use-assistant-composer";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type AssistantComposerToolsProps = {
  attachments: AssistantAttachment[];
  attachmentError: string;
  voiceError: string;
  isListening: boolean;
  disabled: boolean;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onFilesSelected: (files: FileList | null) => void;
  onRemoveAttachment: (id: string) => void;
  onToggleVoice: () => void;
};

export function AssistantComposerTools({
  attachments,
  attachmentError,
  voiceError,
  isListening,
  disabled,
  fileInputRef,
  onFilesSelected,
  onRemoveAttachment,
  onToggleVoice,
}: AssistantComposerToolsProps) {
  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    onFilesSelected(event.currentTarget.files);
    event.currentTarget.value = "";
  }

  return (
    <div className="assistant-composer-tools">
      <input
        ref={fileInputRef}
        className="hidden"
        type="file"
        accept=".txt,.md,.csv,.json,.log,text/plain,text/markdown,text/csv,application/json"
        multiple
        onChange={handleFileChange}
        disabled={disabled}
        aria-label="Choose text files to attach"
      />
      <div className="assistant-composer-tools__actions">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Attach text files"
          title="Attach text files"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled}
        >
          <Paperclip aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant={isListening ? "secondary" : "ghost"}
          size="icon-sm"
          aria-label={isListening ? "Stop voice input" : "Start voice input"}
          aria-pressed={isListening}
          title={isListening ? "Stop voice input" : "Start voice input"}
          onClick={onToggleVoice}
          disabled={disabled}
        >
          {isListening ? <MicOff aria-hidden="true" /> : <Mic aria-hidden="true" />}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="More message options"
              title="More message options"
              disabled={disabled}
            >
              <Plus aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onSelect={() => fileInputRef.current?.click()}>
              <FileText aria-hidden="true" />
              Attach text file
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onToggleVoice}>
              <Mic aria-hidden="true" />
              Voice input
            </DropdownMenuItem>
            <DropdownMenuItem disabled>
              <Sparkles aria-hidden="true" />
              More tools coming soon
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {attachments.length > 0 && (
        <ul className="assistant-composer-tools__attachments" aria-label="Attached text files">
          {attachments.map((attachment) => (
            <li key={attachment.id}>
              <FileText aria-hidden="true" />
              <span>{attachment.name}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove ${attachment.name}`}
                onClick={() => onRemoveAttachment(attachment.id)}
                disabled={disabled}
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {attachmentError && (
        <p className="assistant-composer-tools__error" role="alert">
          {attachmentError}
        </p>
      )}
      {voiceError && (
        <p className="assistant-composer-tools__error" role="alert">
          {voiceError}
        </p>
      )}
    </div>
  );
}
