import { Router } from 'express';
import { AI_TOOLS, aiConfigured, aiModel, runAiTool, type AiTool } from '../ai';
import { requireAuth, type AuthedRequest } from '../auth';
import { db, newId, persist } from '../db';

const router = Router();

router.get('/tools', (_req, res) => {
  res.json({
    configured: aiConfigured(),
    model: aiConfigured() ? aiModel() : null,
    note: aiConfigured()
      ? 'AI tools are optional helpers. They never change your text unless you apply the result.'
      : 'AI text tools are optional. Add GEMINI_API_KEY (or OPENAI_API_KEY) in Settings → Environment variables to enable them.',
    tools: Object.entries(AI_TOOLS).map(([id, tool]) => ({
      id,
      label: tool.label,
      description: tool.description,
      maxInput: tool.maxInput,
    })),
  });
});

router.post('/tools/:tool', requireAuth, async (req: AuthedRequest, res) => {
  const tool = req.params.tool as AiTool;
  if (!AI_TOOLS[tool]) {
    res.status(404).json({ error: 'Unknown AI tool.' });
    return;
  }
  const text = typeof req.body?.text === 'string' ? req.body.text : '';
  if (!text.trim()) {
    res.status(400).json({ error: 'Enter some text first.' });
    return;
  }
  try {
    const result = await runAiTool(tool, text);
    db.usage.push({
      id: newId('use'),
      userId: req.user!.id,
      kind: 'ai',
      characters: text.length,
      createdAt: new Date().toISOString(),
    });
    persist();
    res.json({ ...result, tool, original: text });
  } catch (error) {
    const message = (error as Error).message;
    res.status(message.startsWith('AI text tools are not configured') ? 503 : 502).json({
      error: message,
      code: message.startsWith('AI text tools are not configured') ? 'ai_not_configured' : 'ai_failed',
    });
  }
});

export default router;
