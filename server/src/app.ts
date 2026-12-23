// Express এবং request/response type import করি।
import express from "express";
// CORS browser এবং Electron request allow করে।
import cors from "cors";

// Express application তৈরি করি।
const app = express();
// Server information header বন্ধ করি।
app.disable("x-powered-by");
// Browser এবং Electron app থেকে request allow করি।
app.use(cors({ origin: true }));
// Audio upload WebSocket দিয়ে হবে; JSON route দরকার নেই।
app.use(express.json({ limit: "20mb" }));
// Generated MP3 file frontend-এ পাঠানোর জন্য static folder চালু করি।
app.use("/audio", express.static("public/audio"));

// Server health check route।
app.get("/health", (_request, response) => {
  response.json({ ok: true });
});

// অন্য সব HTTP URL-এর জন্য 404 পাঠাই।
app.use((_request, response) => {
  response.status(404).json({ error: "Not found. Use the /ws WebSocket connection." });
});

// Express application export করি।
export default app;
