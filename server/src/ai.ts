import { aiProvider, env } from './env';

export type AiTool =
  | 'grammar'
  | 'translate_te_en'
  | 'translate_en_te'
  | 'rewrite'
  | 'summarize'
  | 'script'
  | 'simplify';

interface ToolDefinition {
  label: string;
  description: string;
  system: string;
  instruction: string;
  maxInput: number;
}

export const AI_TOOLS: Record<AiTool, ToolDefinition> = {
  grammar: {
    label: 'Grammar correction',
    description: 'Fix grammar, spelling and punctuation without changing the meaning.',
    system:
      'You are a careful bilingual editor for Telugu and English. Fix grammar, spelling, punctuation and spacing. Never translate. Never drop information. Return only the corrected text.',
    instruction: 'Correct the grammar and punctuation of this text:',
    maxInput: 6000,
  },
  translate_te_en: {
    label: 'Telugu → English',
    description: 'Translate Telugu text into natural English.',
    system:
      'You translate Telugu into natural, accurate English. Preserve names, numbers and technical terms. Return only the translation.',
    instruction: 'Translate this Telugu text into English:',
    maxInput: 6000,
  },
  translate_en_te: {
    label: 'English → Telugu',
    description: 'Translate English text into natural Telugu.',
    system:
      'You translate English into natural, accurate Telugu. Keep names and technical terms recognisable. Return only the translation.',
    instruction: 'Translate this English text into Telugu:',
    maxInput: 6000,
  },
  rewrite: {
    label: 'Rewrite',
    description: 'Rewrite for clarity while keeping every fact.',
    system:
      'You rewrite text to be clearer and smoother while keeping all facts, names and numbers. Preserve the original language mix. Return only the rewritten text.',
    instruction: 'Rewrite this text for clarity:',
    maxInput: 6000,
  },
  summarize: {
    label: 'Summarize',
    description: 'Condense long text into key points.',
    system:
      'You summarize text into short, spoken-friendly key points. Keep the original language of the input. Return only the summary.',
    instruction: 'Summarize this text:',
    maxInput: 12000,
  },
  script: {
    label: 'Script preparation',
    description: 'Turn notes into a narration script with pauses.',
    system:
      'You turn notes into a narration script for a voice artist. Use short sentences, natural spoken rhythm and insert [[pause:400]] markers where a breath or beat helps. Return only the script.',
    instruction: 'Prepare this as a spoken narration script:',
    maxInput: 8000,
  },
  simplify: {
    label: 'Simplify sentences',
    description: 'Shorten sentences for easy listening.',
    system:
      'You split long sentences into short, easy-to-understand sentences suitable for text-to-speech. Keep all information and the original language. Return only the result.',
    instruction: 'Simplify these sentences for listening:',
    maxInput: 8000,
  },
};

export function aiConfigured(): boolean {
  return Boolean(aiProvider);
}

export function aiModel(): string {
  if (aiProvider === 'gemini') return process.env.AI_MODEL?.trim() || 'gemini-2.5-flash';
  if (aiProvider === 'openai') return process.env.AI_MODEL?.trim() || 'gpt-4o-mini';
  return 'none';
}

async function callGemini(system: string, prompt: string): Promise<string> {
  const model = aiModel();
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.25, maxOutputTokens: 4096 },
      }),
      signal: AbortSignal.timeout(60_000),
    },
  );

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Gemini request failed (${response.status}): ${detail.slice(0, 300)}`);
  }

  const payload = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? '';
  if (!text.trim()) throw new Error('The AI model returned an empty response');
  return text.trim();
}

async function callOpenAi(system: string, prompt: string): Promise<string> {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.openaiApiKey}`,
    },
    body: JSON.stringify({
      model: aiModel(),
      temperature: 0.25,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt },
      ],
    }),
    signal: AbortSignal.timeout(60_000),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`OpenAI request failed (${response.status}): ${detail.slice(0, 300)}`);
  }

  const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const text = payload.choices?.[0]?.message?.content ?? '';
  if (!text.trim()) throw new Error('The AI model returned an empty response');
  return text.trim();
}

export async function runAiTool(tool: AiTool, text: string): Promise<{ result: string; provider: string; model: string }> {
  const definition = AI_TOOLS[tool];
  if (!definition) throw new Error('Unknown AI tool');
  if (!aiConfigured()) {
    throw new Error(
      'AI text tools are not configured. Add GEMINI_API_KEY (or OPENAI_API_KEY) in Settings → Environment variables to enable them.',
    );
  }
  if (text.length > definition.maxInput) {
    throw new Error(`This tool accepts up to ${definition.maxInput.toLocaleString()} characters per request.`);
  }

  const prompt = `${definition.instruction}\n\n---\n${text}\n---`;
  const result = aiProvider === 'gemini' ? await callGemini(definition.system, prompt) : await callOpenAi(definition.system, prompt);
  return { result, provider: aiProvider ?? 'none', model: aiModel() };
}
