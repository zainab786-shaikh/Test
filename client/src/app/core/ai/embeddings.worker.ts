/// <reference lib="webworker" />

import { pipeline, env } from '@huggingface/transformers';

// Disable local model lookup in browser environments
env.allowLocalModels = false;

let extractor: any = null;
let activeDevice: 'webgpu' | 'wasm' = 'wasm';

async function getExtractor() {
  if (extractor) return extractor;

  const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator;
  try {
    activeDevice = hasWebGpu ? 'webgpu' : 'wasm';
    extractor = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', {
      device: activeDevice,
    });
  } catch {
    activeDevice = 'wasm';
    extractor = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', {
      device: 'wasm',
    });
  }

  return extractor;
}

function cosineSimilarity(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

self.onmessage = async (
  event: MessageEvent<{
    id: number;
    type?: 'compare' | 'search';
    text1?: string;
    text2?: string;
    query?: string;
    chunks?: string[];
    topK?: number;
  }>
) => {
  const { id, type = 'compare' } = event.data;
  try {
    const model = await getExtractor();

    if (type === 'search') {
      const query = event.data.query ?? '';
      const chunks = event.data.chunks ?? [];
      const topK = event.data.topK ?? 2;

      if (!chunks.length) {
        self.postMessage({ id, matches: [], device: activeDevice });
        return;
      }

      const stopWords = new Set(['what', 'is', 'an', 'a', 'the', 'of', 'are', 'in', 'to', 'for', 'and', 'or', 'how', 'why']);
      const rawKeywords = query
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, '')
        .split(/\s+/)
        .filter((w) => w.length >= 2 && !stopWords.has(w));

      // Automatically ignore words that appear in more than half of the chapter's chunks
      // (works for any subject: OS, Data Structures, Physics, etc.)
      const lowerChunks = chunks.map((c) => c.toLowerCase());
      const queryKeywords = rawKeywords.filter((kw) => {
        const docFreq = lowerChunks.filter((c) => c.includes(kw)).length;
        return docFreq <= chunks.length * 0.5;
      });

      const queryEmb = await model(query, { pooling: 'mean', normalize: true });
      const scored: { text: string; score: number }[] = [];

      for (let i = 0; i < chunks.length; i++) {
        const chunkEmb = await model(chunks[i], { pooling: 'mean', normalize: true });
        const semanticScore = cosineSimilarity(queryEmb.data, chunkEmb.data);

        // Boost chunks that contain specific query keywords (e.g. "types", "functions", "stack", "tree")
        const keywordHits = queryKeywords.filter((kw) => lowerChunks[i].includes(kw)).length;
        const keywordBoost = queryKeywords.length > 0 ? (keywordHits / queryKeywords.length) * 0.45 : 0;

        scored.push({
          text: chunks[i],
          score: semanticScore + keywordBoost,
        });
      }

      scored.sort((a, b) => b.score - a.score);
      self.postMessage({
        id,
        matches: scored.slice(0, topK),
        device: activeDevice,
      });
      return;
    }

    const [emb1, emb2] = await Promise.all([
      model(event.data.text1 ?? '', { pooling: 'mean', normalize: true }),
      model(event.data.text2 ?? '', { pooling: 'mean', normalize: true }),
    ]);

    const similarity = cosineSimilarity(emb1.data, emb2.data);
    self.postMessage({ id, similarity, device: activeDevice });
  } catch (err: any) {
    self.postMessage({ id, error: err?.message ?? 'Embedding operation failed' });
  }
};
