// HTTP server তৈরি করার function import করি।
import { createServer } from "node:http";
// Environment settings import করি।
import env from "./configs/config.js";
// Express application import করি।
import app from "./app.js";
// WebSocket server setup function import করি।
import { setupWebSocket } from "./services/websocket.service.js";

// Express application দিয়ে HTTP server তৈরি করি।
const server = createServer(app);
// একই server-এ /ws WebSocket চালু করি।
setupWebSocket(server);

// HTTP এবং WebSocket server চালু করি।
server.listen(Number(env.PORT), env.HOST, () => {
  console.log(`Siya server running at http://${env.HOST}:${env.PORT}`);
  console.log(`Siya WebSocket ready at ws://${env.HOST}:${env.PORT}/ws`);
});
