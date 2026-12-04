import { Router } from 'express';
import { LANGUAGES, LANGUAGE_ORDER } from '../../../shared/language';
import { db } from '../db';
import { aiConfigured, aiModel } from '../ai';
import { attachUser, type AuthedRequest } from '../auth';
import { quotaFor } from '../quota';
import { activeProvider, listVoices, providerStatuses, voicePreview } from '../speech';
import { STYLE_PRESETS } from '../speech/types';
import { env } from '../env';

const router = Router();

router.get('/', attachUser, async (req: AuthedRequest, res) => {
  const provider = activeProvider();
  const statuses = providerStatuses();
  try {
    const voices = await listVoices();
    res.json({
      provider: {
        id: provider.id,
        label: provider.label,
        description: provider.description,
        qualityNote: provider.qualityNote,
        maxCharsPerRequest: provider.maxCharsPerRequest,
        capabilities: provider.capabilities,
      },
      providers: statuses,
      voices,
      languages: LANGUAGE_ORDER.filter((code) => db.settings.enabledLanguages.includes(code)).map((code) => LANGUAGES[code]),
      styles: Object.entries(STYLE_PRESETS).map(([id, preset]) => ({ id, ...preset })),
      ai: { configured: aiConfigured(), model: aiConfigured() ? aiModel() : null },
      payments: { enabled: false, note: 'Payment processing is disabled until provider credentials are configured.' },
      quota: req.user ? quotaFor(req.user) : null,
    });
  } catch (error) {
    res.status(502).json({
      error: `Could not load voices from ${provider.label}: ${(error as Error).message}`,
      provider: { id: provider.id, label: provider.label },
      providers: statuses,
    });
  }
});

router.get('/:voiceId/preview', async (req, res) => {
  try {
    const voices = await listVoices();
    const voice = voices.find((item) => item.id === req.params.voiceId);
    if (!voice) {
      res.status(404).json({ error: 'Voice not found for the active provider.' });
      return;
    }
    const preview = await voicePreview(voice);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(preview.filePath);
  } catch (error) {
    res.status(502).json({ error: `Voice preview failed: ${(error as Error).message}` });
  }
});

router.get('/providers/status', (_req, res) => {
  res.json({
    active: activeProvider().id,
    providers: providerStatuses(),
    ffmpegPath: env.ffmpegPath,
  });
});

export default router;
