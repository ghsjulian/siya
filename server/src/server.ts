import path from "node:path"; // folder er path banate
import { createServer } from "node:http"; // HTTP server (WebSocket er upor boshe)
import express from "express"; // web framework
import env from "./configs/config.js"; // .env file er value gulo
import createChatSocket from "./ws/chat-socket.js"; // amader WebSocket

const app = express(); // express app
app.disable("x-powered-by"); // server er porichoy lukano

app.use("/audio", express.static(path.resolve(process.cwd(), "public/audio"))); // audio file serve

app.get("/health", (_req, res) => { // server cholche kina check
    res.json({ ok: true }); // uttor
});

const server = createServer(app); // express ke HTTP server e dilam
createChatSocket(server); // ei server er sathe WebSocket jora dilam

server.listen(Number(env.PORT), env.HOST, () => { // server chalu
    console.log(`Server running at http://localhost:${env.PORT}`); // terminal e dekhabe
});
