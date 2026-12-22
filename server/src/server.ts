import express from "express";

import cors from "cors";

import { createServer } from "node:http";

import path from "node:path";

import { fileURLToPath } from "node:url";

import { initializeWebSocket } from "./services/websocket.service.js";


// ==========================================
// CONFIGURATION
// ==========================================

const app = express();

const PORT = Number(process.env.PORT) || 3000;

const HOST = process.env.HOST || "0.0.0.0";


// ==========================================
// DIRECTORY
// ==========================================

const __filename = fileURLToPath(import.meta.url);

const __dirname = path.dirname(__filename);


// ==========================================
// MIDDLEWARE
// ==========================================

app.use(cors({

    origin: [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5000", // vite port (app/vite.config.ts)
        "http://127.0.0.1:5000"
    ],

    credentials: true

}));

app.use(express.json());

app.use(express.urlencoded({
    extended: true
}));


// ==========================================
// STATIC AUDIO
// ==========================================

const audioDirectory = path.resolve(
    process.cwd(),
    "public/audio"
);

app.use(
    "/audio",
    express.static(audioDirectory, {
        setHeaders: (res) => {

            res.setHeader(
                "Cache-Control",
                "no-store, no-cache, must-revalidate"
            );

            res.setHeader(
                "Content-Type",
                "audio/mpeg"
            );

        }
    })
);


// ==========================================
// HEALTH CHECK
// ==========================================

app.get("/health", (_req, res) => {

    res.status(200).json({

        status: "ok",

        message: "Assistant server is running."

    });

});


// ==========================================
// HTTP SERVER
// ==========================================

const server = createServer(app);


// ==========================================
// WEBSOCKET SERVER
// ==========================================

initializeWebSocket(server);


// ==========================================
// START SERVER
// ==========================================

server.listen(PORT, HOST, () => {

    console.log(
        `Server running at http://localhost:${PORT}`
    );

    console.log(
        `WebSocket: ws://localhost:${PORT}/ws/assistant`
    );

});