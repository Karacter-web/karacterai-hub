import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { ThemePreferenceProvider, ThemeToggle } from "@/components/karacter/theme-preference";
import {
  formatMessageWithAttachments,
  type AssistantAttachment,
} from "@/hooks/use-assistant-composer";

describe("assistant composer", () => {
  it("adds readable file contents to the submitted prompt", () => {
    const attachments: AssistantAttachment[] = [
      { id: "file-1", name: "notes.txt", text: "Remember the launch date." },
    ];

    expect(formatMessageWithAttachments("Summarize these notes", attachments)).toBe(
      "Summarize these notes\n\n[Attached file: notes.txt]\nRemember the launch date.",
    );
  });

  it("rejects prompts that exceed the existing message limit", () => {
    expect(() => formatMessageWithAttachments("x".repeat(8001), [])).toThrow(
      "Your message and attached text must be 8,000 characters or fewer.",
    );
  });
});

describe("theme preference", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove("dark");
  });

  it("toggles and persists the shared theme preference", async () => {
    render(
      <ThemePreferenceProvider>
        <ThemeToggle />
      </ThemePreferenceProvider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Switch to dark mode" }));

    expect(screen.getByRole("button", { name: "Switch to light mode" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(window.localStorage.getItem("karacter-theme")).toBe("dark");
    expect(document.documentElement).toHaveClass("dark");
  });

  it("restores the saved theme when the workspace shell is mounted", async () => {
    window.localStorage.setItem("karacter-theme", "dark");

    render(
      <ThemePreferenceProvider>
        <ThemeToggle />
      </ThemePreferenceProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Switch to light mode" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    });
    expect(document.documentElement).toHaveClass("dark");
  });
});
