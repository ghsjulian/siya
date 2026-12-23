import { Router } from "express";
import env from "../configs/config.js";
import { generateVisualPlan } from "../services/visual.service.js";

// Screenshot-based task planning-এর API route।
const router = Router();

// Token যাচাই করে Gemini-কে screenshot পাঠাই।
router.post("/plan", async (request, response) => {
  try {
    if (request.header("x-assistant-token") !== env.ASSISTANT_TOKEN) {
      response.status(401).json({ error: "Unauthorized visual request." });
      return;
    }

    const { task, screenshot, history } = request.body ?? {};
    if (typeof task !== "string" || !task.trim() || task.length > 2000) {
      response.status(400).json({ error: "Task is required and must be under 2000 characters." });
      return;
    }
    if (typeof screenshot !== "string" || screenshot.length > 8 * 1024 * 1024 ||
        !/^[A-Za-z0-9+/=]+$/.test(screenshot)) {
      response.status(400).json({ error: "A valid Base64 screenshot under 8 MB is required." });
      return;
    }

    const safeHistory = Array.isArray(history)
      ? history.filter((item: unknown): item is string => typeof item === "string").slice(-8)
      : [];
    const plan = await generateVisualPlan(task.trim(), screenshot, safeHistory);
    response.json(plan);
  } catch (error) {
    console.error("[Visual task error]", error);
    response.status(500).json({ error: "Could not plan the next desktop action." });
  }
});

export default router;
