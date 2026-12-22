export interface ClientMessage {
    type?: "chat" | string | null;
    text?: string | null;
}

export type ServerMessage =
    | { type: "ready"; model: string }
    | { type: "chunk"; text: string }
    | { type: "audio"; mimeType: string; data: Buffer | string | null } // use Buffer if sending raw/internal, string (base64) for JSON
    | { type: "done" }
    | { type: "error"; message: string };

export type ServerAudioPayload = Buffer;

export type TTSOptions = {
    voice?: string; // e.g. "af_heart", "af_sky", "af_bella"
    speed?: number; // e.g. 1.0
};