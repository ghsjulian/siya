// Server-er port এবং host settings import করি।
import env from "./configs/config.js";
// Express application import করি।
import app from "./app.js";

// HTTP server চালু করি।
app.listen(Number(env.PORT), env.HOST, () => {
  // Server address terminal-এ দেখাই।
  console.log(`Siya API running at http://${env.HOST}:${env.PORT}`);
});
