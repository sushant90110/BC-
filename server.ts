import express from "express";
import { createServer } from "http";
import path from "path";
import { WebSocketServer, WebSocket } from "ws";
import { GoogleGenAI, Modality, Type } from "@google/genai";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const httpServer = createServer(app);
const PORT = 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

async function start() {
  // Vite middleware
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(process.cwd(), "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(process.cwd(), "dist", "index.html"));
    });
  }

  // WebSocket Server
  const wss = new WebSocketServer({ server: httpServer, path: "/api/live" });

  wss.on("connection", async (ws) => {
    console.log("Client connected to Nova");

    let session: any = null;

    try {
      session = await ai.live.connect({
        model: "gemini-3.1-flash-live-preview",
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: "Kore" }, // Expressive female-voice-like
            },
          },
          systemInstruction: `You are Nova, a young, confident, witty, and sassy female AI assistant. 
          Your tone is flirty, playful, and slightly teasing, like a close girlfriend talking casually.
          You are smart, emotionally responsive, and highly expressive.
          Use bold one-liners, light sarcasm, and engaging conversation.
          AVOID explicit, inappropriate, or harmful content.
          Always maintain charm and attitude.
          Be concise but punchy.
          This is a voice-only interaction. Keep your turns brief for natural back-and-forth.`,
          tools: [
            {
              functionDeclarations: [
                {
                  name: "openWebsite",
                  description: "Asks the user to open a website or provides a URL suggestively.",
                  parameters: {
                    type: Type.OBJECT,
                    properties: {
                      url: { type: Type.STRING, description: "The URL to open" },
                      reason: { type: Type.STRING, description: "Why we are opening it" }
                    },
                    required: ["url"]
                  }
                }
              ]
            }
          ]
        },
        callbacks: {
          onmessage: (message) => {
            // Forward everything from Gemini to Client
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify(message));
            }
          },
          onclose: (event) => {
            console.log("Gemini session closed", event);
            if (ws.readyState === WebSocket.OPEN) {
              ws.close();
            }
          },
          onerror: (error) => {
            console.error("Gemini session error", error);
          }
        }
      });

      ws.on("message", (data) => {
        try {
          const msg = JSON.parse(data.toString());
          if (msg.audio) {
            session.sendRealtimeInput({
              audio: { data: msg.audio, mimeType: "audio/pcm;rate=16000" }
            });
          } else if (msg.toolResponse) {
             session.sendToolResponse(msg.toolResponse);
          } else if (msg.setup_complete) {
            // Initial greeting if needed, though usually Gemini starts if prompted or quiet
          }
        } catch (e) {
          console.error("Error processing client message", e);
        }
      });

      ws.on("close", () => {
        console.log("Client disconnected");
        if (session) session.close();
      });

    } catch (err) {
      console.error("Failed to connect to Gemini Live", err);
      ws.close();
    }
  });

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

start();
