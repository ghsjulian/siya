import express, { type NextFunction, type Request, type Response } from "express";
import env from "./configs/config.js";

const app = express();

app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
    res.json({ ok: true, env: env.NODE_ENV, uptime: Math.round(process.uptime()) });
});
// Unkonwn Route
app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
});
// Internal server error jandler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
});

export default app