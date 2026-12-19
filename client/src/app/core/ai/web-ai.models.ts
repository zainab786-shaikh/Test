export type WebAiModelId = string;

export interface WebAiModelOption {
  id: WebAiModelId;
  label: string;
  tier: 'high-memory' | 'low-memory';
  estimatedVramMb: number;
  description: string;
}

/**
 * Preferred model for devices with sufficient WebGPU memory,
 * and lightweight fallback for mobile / low-memory devices.
 */
export const WEB_AI_MODELS: Record<'primary' | 'fallback', WebAiModelOption> = {
  primary: {
    id: 'Qwen3.5-2B-q4f16_1-MLC',
    label: 'Qwen3.5 2B',
    tier: 'high-memory',
    estimatedVramMb: 2048,
    description: 'Best reasoning & tutoring quality when available GPU memory permits.',
  },
  fallback: {
    id: 'Qwen2.5-0.5B-Instruct-q4f32_1-MLC',
    label: 'Qwen2.5 0.5B Instruct (f32)',
    tier: 'low-memory',
    estimatedVramMb: 1060,
    description: 'Uses f32 shaders for ARM mobile WebGPU stability with RAG context.',
  },
};

export type WebAiStatus = 'idle' | 'loading' | 'ready' | 'error' | 'unsupported';

export interface WebAiProgress {
  status: WebAiStatus;
  progress: number; // 0 to 1
  text: string;
  modelId: WebAiModelId | null;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface SimilarityResult {
  similarity: number; // 0 to 1
  device: 'webgpu' | 'wasm';
}
