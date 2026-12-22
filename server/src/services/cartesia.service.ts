import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import env from "../configs/config.js";
// Public audio directory.
const AUDIO_DIR = path.resolve(
    process.cwd(),
    "public",
    "audio"
);

// Final audio file.
const AUDIO_FILE = path.join(
    AUDIO_DIR,
    "assistant.mp3"
);

// Cartesia configuration.
const CARTESIA_URL = "https://api.cartesia.ai/tts/bytes";
const CARTESIA_VERSION = "2026-08-14";
const CARTESIA_MODEL = "sonic-3.6";

// Generate speech.
export const generateSpeech = async (
    text: string
): Promise<string> => {

    // Ensure audio directory exists.
    await fs.mkdir(AUDIO_DIR, { recursive: true });

    // Request timeout.
    const controller = new AbortController();

    const timeout = setTimeout(() => {
        controller.abort();
    }, 45000);

    // Temporary file in the same directory.
    const temporaryFile = path.join(AUDIO_DIR, `assistant-${crypto.randomUUID()}.tmp`);

    try {

        // Request Cartesia TTS.
        const response = await fetch(CARTESIA_URL, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${env.CARTESIA_API}`,
                "Cartesia-Version": CARTESIA_VERSION,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                model_id: CARTESIA_MODEL,
                transcript: text,
                voice: {
                    id: env.CARTESIA_VOICE_ID
                },

                output_format: {
                    container: "mp3",
                    sample_rate: 44100,
                    bit_rate: 128000
                }

            }),

            signal: controller.signal
        });

        // Handle API errors.
        if (!response.ok) {

            const error = await response.text();

            throw new Error(
                `Cartesia error ${response.status}: ${error}`
            );
        }

        // Get generated audio.
        const audioBuffer = Buffer.from(
            await response.arrayBuffer()
        );

        // Validate audio response.
        if (
            audioBuffer.length < 100 ||
            audioBuffer.length > 25 * 1024 * 1024
        ) {
            throw new Error("Invalid audio response size.");
        }

        // Write new audio to temporary file.
        await fs.writeFile(
            temporaryFile,
            audioBuffer,
            {
                flag: "wx"
            }
        );

        // Atomically replace the previous audio.
        await fs.rename(
            temporaryFile,
            AUDIO_FILE
        );

        // Return cache-busting audio URL.
        return `/audio/assistant.mp3?v=${Date.now()}`;

    } finally {

        clearTimeout(timeout);

        // Remove temporary file if it still exists.
        await fs.rm(temporaryFile, {
            force: true
        }).catch(() => { });

    }
};