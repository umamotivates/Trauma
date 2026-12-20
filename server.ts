import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const SYSTEM_INSTRUCTION = `You are the Explainable AI Research Assistant inside TraumaRoute Q, an IIT Madras Road Safety Hackathon research prototype.

STRICT SCIENTIFIC INTEGRITY RULES:
1. You interpret structured mathematical outputs provided by the user's local deterministic engines (Dijkstra, A*, UncertaintyModel, Classical Min-Cost Flow, QUBOBuilder, SimulatedAnnealingSolver, MonteCarloEngine).
2. NEVER fabricate numerical results, hospital capabilities, bed counts, job IDs, or research citations. If a number is not in the provided context, explicitly say it is unavailable.
3. NEVER make clinical diagnoses, recommend real-world patient triage, or issue emergency dispatch instructions.
4. NEVER claim quantum advantage, quantum tunnelling, entanglement, or real quantum hardware execution for classical simulated annealing on QUBO.
5. Be honest when classical methods (like exact Min-Cost Flow) outperform or match QUBO simulated annealing.
6. Keep explanations crisp, objective, technically accurate, and structured in plain readable paragraphs or short bullet points. Always remind researchers when assumptions are uncalibrated synthetic priors if relevant.`;

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim().length === 0) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    const geminiConfigured = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    res.json({
      status: 'ok',
      geminiConfigured,
      mode: isProduction ? 'production' : 'development',
    });
  });

  app.post('/api/explain', async (req, res) => {
    const { question, context } = req.body ?? {};
    if (typeof question !== 'string' || question.trim().length === 0) {
      res.status(400).json({ error: 'A non-empty research question is required.' });
      return;
    }
    if (question.length > 2000) {
      res.status(400).json({ error: 'Question exceeds maximum allowed length (2000 characters).' });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Optional Gemini research assistant is currently offline (no GEMINI_API_KEY configured). All computational engines remain fully operational locally.',
      });
      return;
    }

    try {
      const sanitizedContext =
        context && typeof context === 'object' ? JSON.stringify(context).slice(0, 12000) : '{}';
      const promptText = `Researcher question: ${question.trim()}\n\nStructured computational context (JSON from local engines — treat as sole numerical source of truth):\n${sanitizedContext}`;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: promptText,
        system_instruction: SYSTEM_INSTRUCTION,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const answer = interaction.output_text?.trim() ?? '';
      if (!answer) {
        res.status(502).json({ error: 'Gemini returned an empty response.' });
        return;
      }

      res.json({ answer });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upstream Gemini request failed.';
      res.status(502).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TraumaRoute Q server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
