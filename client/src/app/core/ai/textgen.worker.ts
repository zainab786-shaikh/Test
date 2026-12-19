/// <reference lib="webworker" />

import { pipeline, env } from '@huggingface/transformers';

env.allowLocalModels = false;

let generator: any = null;

async function getGenerator() {
  if (generator) return generator;

  self.postMessage({ type: 'status', text: 'Loading mobile AI model (Qwen2.5-0.5B q4 WASM)...' });
  generator = await pipeline('text-generation', 'onnx-community/Qwen2.5-0.5B-Instruct', {
    dtype: 'q4',
    device: 'wasm',
  });
  self.postMessage({ type: 'status', text: 'Mobile AI model ready' });
  return generator;
}

self.onmessage = async (
  event: MessageEvent<{ id: number; query: string; context: string; maxNewTokens?: number }>
) => {
  const { id, query, context, maxNewTokens = 120 } = event.data;
  try {
    const model = await getGenerator();
    const messages = [
      {
        role: 'system',
        content:
          'You are a helpful tutor. Answer clearly and briefly using the provided chapter excerpt. If the excerpt does not contain the answer, say it is outside this section.',
      },
      {
        role: 'user',
        content: `Excerpt:\n${context}\n\nQuestion: ${query}`,
      },
    ];

    const output = await model(messages, {
      max_new_tokens: maxNewTokens,
      do_sample: false,
    });

    const generated = output?.[0]?.generated_text;
    let answer = '';
    if (Array.isArray(generated)) {
      const last = generated[generated.length - 1];
      answer = typeof last === 'string' ? last : last?.content ?? '';
    } else if (typeof generated === 'string') {
      answer = generated;
    }

    self.postMessage({ id, answer: answer.trim() });
  } catch (err: any) {
    self.postMessage({ id, error: err?.message ?? 'Mobile text generation failed' });
  }
};
