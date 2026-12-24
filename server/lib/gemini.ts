import { env, optEnv } from './env.ts';

export type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

export const textModel = () => optEnv('GEMINI_MODEL', 'gemini-3.5-flash-lite');
export const visionModel = () => optEnv('GEMINI_VISION_MODEL', 'gemini-3.8-flash');

/** Calls Gemini with a JSON response schema and returns the parsed object. */
export async function gemini<T>(opts: {
  model?: string;
  system: string;
  parts: Part[];
  schema: Record<string, unknown>;
  temperature?: number;
  /** "low" keeps answers fast; people should not wait more than about 26 seconds. */
  thinking?: 'low' | 'high';
  timeoutMs?: number;
}): Promise<T> {
  const model = opts.model ?? textModel();
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    signal: AbortSignal.timeout(opts.timeoutMs ?? 20000),
    headers: { 'content-type': 'application/json', 'x-goog-api-key': env('GEMINI_API_KEY') },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: opts.system }] },
      contents: [{ role: 'user', parts: opts.parts }],
      generationConfig: {
        temperature: opts.temperature ?? 0.2,
        responseMimeType: 'application/json',
        responseSchema: opts.schema,
        ...(opts.thinking ? { thinkingConfig: { thinkingLevel: opts.thinking } } : {}),
      },
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Gemini ${model} returned ${res.status}: ${detail.slice(0, 300)}`);
  }
  const data = await res.json();
  const text: string = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? '';
  if (!text) throw new Error(`Gemini ${model} returned no content (${data?.promptFeedback?.blockReason ?? data?.candidates?.[0]?.finishReason ?? 'unknown'})`);
  return JSON.parse(text) as T;
}

// Schema helpers (Gemini OpenAPI subset)
export const S = {
  str: (description?: string, extra: Record<string, unknown> = {}) => ({ type: 'STRING', nullable: true, ...(description ? { description } : {}), ...extra }),
  int: (description?: string) => ({ type: 'INTEGER', nullable: true, ...(description ? { description } : {}) }),
  bool: (description?: string) => ({ type: 'BOOLEAN', nullable: true, ...(description ? { description } : {}) }),
  arr: (items: Record<string, unknown>, description?: string) => ({ type: 'ARRAY', items, nullable: true, ...(description ? { description } : {}) }),
  obj: (properties: Record<string, unknown>, required: string[] = []) => ({ type: 'OBJECT', properties, required, propertyOrdering: Object.keys(properties) }),
  enum: (values: string[], description?: string) => ({ type: 'STRING', enum: values, ...(description ? { description } : {}) }),
};
