// Environment file পড়ার জন্য Node modules import করি।
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { z } from "zod";

// এই config file-এর folder বের করি।
const currentFile = fileURLToPath(import.meta.url);
const currentFolder = path.dirname(currentFile);
// Development বা production env file নির্বাচন করি।
const mode = process.env.NODE_ENV || "development";
const envName = mode === "production" ? ".env.production" : ".env.development";
// Server folder-এর env file path তৈরি করি।
const localEnv = path.resolve(currentFolder, "../../" + envName);
// Hosting provider-এর secret file path তৈরি করি।
const hostedEnv = "/etc/secrets/" + envName;

// Local env file থাকলে সেটি load করি।
if (fs.existsSync(localEnv)) dotenv.config({ path: localEnv });
// Local file না থাকলে hosted secret file load করি।
else if (fs.existsSync(hostedEnv)) dotenv.config({ path: hostedEnv });
// কোনো custom file না থাকলে default .env load করি।
else dotenv.config();

// দরকারি environment variable validate করি।
const schema = z.object({
  PORT: z.string().default("3000"),
  HOST: z.string().default("0.0.0.0"),
  GEMINI_API_KEY: z.string(),
  MODEL: z.string(),
  ASSISTANT_TOKEN: z.string(),
  CARTESIA_API: z.string(),
  CARTESIA_VOICE_ID: z.string(),
});

// Environment variable validate করি।
const result = schema.safeParse(process.env);

// কোনো value না থাকলে server বন্ধ করি।
if (!result.success) {
  console.error("Invalid environment variables:", result.error.flatten());
  process.exit(1);
}

// Validated settings export করি।
export default result.data;
