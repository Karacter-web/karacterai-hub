export type AssistantTaskIntent =
  | { kind: "chat" }
  | { kind: "task"; category: "schedule" | "file" | "task-list" | "email" | "automation"; label: string };

const taskPatterns: Array<{ category: Exclude<AssistantTaskIntent, { kind: "chat" }>["category"]; label: string; pattern: RegExp }> = [
  { category: "schedule", label: "a reminder, appointment, or calendar action", pattern: /\b(remind me|set (?:a )?reminder|schedule (?:a|an|the)|book (?:an? )?appointment|add (?:this|it) to (?:my )?calendar)\b/i },
  { category: "file", label: "a file export or save action", pattern: /\b(save (?:this|it|as)|export (?:this|it)|download (?:this|it)|create (?:a )?(?:pdf|markdown file)|generate (?:a )?(?:pdf|\.md file)|write (?:this|it) to (?:a )?file)\b/i },
  { category: "task-list", label: "a saved to-do or task-management action", pattern: /\b(add (?:this|it) to (?:my )?(?:to.?do|task) list|create (?:a )?task|document my to.?dos|track (?:this|it) as a task|add (?:a )?to.?do)\b/i },
  { category: "email", label: "an email-sending action", pattern: /\b(send|schedule) (?:an? )?email\b/i },
  { category: "automation", label: "an external provider or automation action", pattern: /\b(run (?:this )?actor|scrape (?:this |the )?(?:site|website|url)|crawl (?:this |the )?(?:site|website)|search the web with firecrawl)\b/i },
];

/**
 * Conservative, deterministic intent routing. Ordinary conversation and
 * writing requests stay in chat; explicit external actions are marked for a
 * capability check without spending a model call on classification.
 */
export function detectAssistantTaskIntent(text: string): AssistantTaskIntent {
  for (const task of taskPatterns) {
    if (task.pattern.test(text)) {
      return { kind: "task", category: task.category, label: task.label };
    }
  }
  return { kind: "chat" };
}
