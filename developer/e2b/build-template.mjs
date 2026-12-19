import { appendFileSync } from "node:fs";
import { Template } from "e2b";

if (!process.env.E2B_API_KEY) {
  throw new Error("E2B_API_KEY is required. Configure it as a GitHub Actions secret or local environment variable.");
}

const template = Template()
  .fromNodeImage("22")
  .setWorkdir("/workspace")
  .runCmd(
    "apt-get update && apt-get install -y --no-install-recommends git python3 make g++ && rm -rf /var/lib/apt/lists/*",
  )
  .runCmd("mkdir -p /workspace");

const name = process.env.E2B_TEMPLATE_NAME?.trim() || "building-blocks-node22";
const result = await Template.build(template, name);

process.stdout.write(`E2B template built: ${name}\nTemplate ID: ${result.templateId}\n`);

if (process.env.GITHUB_OUTPUT) {
  appendFileSync(process.env.GITHUB_OUTPUT, `template_id=${result.templateId}\n`);
}
