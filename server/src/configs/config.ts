import fs from "fs";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { z } from "zod";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const nodeEnv = process.env.NODE_ENV || "development";
const envFileName = nodeEnv === "production" ? ".env.production" : ".env.development";

// When it will be host on render we will use render secret file
const localEnvPath = path.resolve(__dirname, `../../${envFileName}`);
const renderSecretPath = `/etc/secrets/${envFileName}`;

if (fs.existsSync(localEnvPath)) {
    dotenv.config({ path: localEnvPath });
} else if (fs.existsSync(renderSecretPath)) {
    dotenv.config({ path: renderSecretPath });
} else {
    dotenv.config();
}

const envSchema = z.object({
    PORT: z.string().default("3000"),
    HOST: z.string().default("127.0.0.1"),
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    ALLOWED_ORIGINS: z.string().default(""), // Browser app origins, comma-separated; Electron file origins are allowed below.
    // CORS_ORIGINS: z.string().transform((val) => val.split(",")?.map((origin) => origin.trim())),
    GEMINI_API_KEY: z.string(),
    MODEL: z.string(),
    ASSISTANT_TOKEN: z.string(),
    CARTESIA_API: z.string(),
    CARTESIA_VOICE_ID: z.string(),
    CARTESIA_VOICE_EN: z.string().default("db6b0ed5-d5d3-463d-ae85-518a07d3c2b4"), // Skylar, American female
    CARTESIA_VOICE_BN: z.string().optional(), // Bangla voice
    CARTESIA_VOICE_HI: z.string().optional() // Hindi voice
});

const _env = envSchema.safeParse(process.env);

if (!_env.success) {
    console.error("❌ Invalid environment variables : ", _env.error.format);
    process.exit(1);
}

const env = _env.data;
export default env