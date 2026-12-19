import { Template } from "e2b";

const template = Template()
  .fromNodeImage("22")
  .setWorkdir("/workspace")
  .runCmd(
    "apt-get update && apt-get install -y --no-install-recommends git python3 make g++ && rm -rf /var/lib/apt/lists/*",
  )
  .runCmd("mkdir -p /workspace");

const name = process.env.E2B_TEMPLATE_NAME?.trim() || "building-blocks-node22";
await Template.build(template, name);
process.stdout.write(`E2B template built: ${name}\n`);
