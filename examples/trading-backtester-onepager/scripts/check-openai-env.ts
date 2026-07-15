import { readFileSync } from "node:fs";

const envPath =
  process.env.NOTEBOOKKIT_OPENAI_ENV_PATH ?? "/Users/pkeddie/Projects/writecompass/backend/.env";

const raw = readFileSync(envPath, "utf8");
const keyLine = raw
  .split(/\r?\n/)
  .map((line) => line.trim())
  .find((line) => line.startsWith("OPENAI_API_KEY="));

if (!keyLine) {
  throw new Error(`OPENAI_API_KEY was not found in ${envPath}`);
}

const value = keyLine.slice("OPENAI_API_KEY=".length).replace(/^['\"]|['\"]$/g, "").trim();
if (!value.length) {
  throw new Error("OPENAI_API_KEY is empty");
}

const fingerprint = value.slice(-4);
console.log(`OPENAI key loaded from ${envPath}. Fingerprint: ****${fingerprint}`);
