// Express এবং request/response type import করি।
import express from "express";
// CORS browser এবং Electron request allow করে।
import cors from "cors";
// Gemini visual automation-এর API route import করি।
import visualRouter from "./routes/visual.routes.js";

// Express application তৈরি করি।
const app = express();
app.disable("x-powered-by");
app.use(cors({ origin: true }));
// Screenshot upload-এর জন্য JSON body limit রাখি।
app.use(express.json({ limit: "10mb" }));
app.use("/audio", express.static("public/audio"));
// Screenshot ও task Gemini-তে পাঠানোর route।
app.use("/visual", visualRouter);

app.get("/health", (_request, response) => {
  response.json({ ok: true });
});

app.use((_request, response) => {
  response.status(404).json({ error: "Not found. Use the /ws WebSocket connection." });
});

export default app;
