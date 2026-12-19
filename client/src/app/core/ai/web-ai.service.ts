import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import type { WebWorkerMLCEngine } from '@mlc-ai/web-llm';
import {
  ChatMessage,
  SimilarityResult,
  WEB_AI_MODELS,
  WebAiModelId,
  WebAiProgress,
} from './web-ai.models';

@Injectable({
  providedIn: 'root',
})
export class WebAiService {
  private engine: WebWorkerMLCEngine | null = null;
  private embeddingsWorker: Worker | null = null;
  private textGenWorker: Worker | null = null;
  private nextRequestId = 1;
  private pendingComparisons = new Map<
    number,
    { resolve: (res: SimilarityResult) => void; reject: (err: Error) => void }
  >();
  private pendingSearches = new Map<
    number,
    {
      resolve: (res: { matches: { text: string; score: number }[]; device: 'webgpu' | 'wasm' }) => void;
      reject: (err: Error) => void;
    }
  >();
  private pendingGenerations = new Map<
    number,
    { resolve: (answer: string) => void; reject: (err: Error) => void }
  >();

  private readonly progressSubject = new BehaviorSubject<WebAiProgress>({
    status: 'idle',
    progress: 0,
    text: 'Idle',
    modelId: null,
  });

  readonly progress$ = this.progressSubject.asObservable();

  /** Checks if WebGPU is available in the current browser. */
  isWebGpuSupported(): boolean {
    return typeof navigator !== 'undefined' && 'gpu' in navigator;
  }

  private isMobileDevice(): boolean {
    if (typeof navigator === 'undefined') return false;
    const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    const smallViewport = typeof window !== 'undefined' && window.innerWidth <= 900;
    const smallScreen = typeof window !== 'undefined' && window.screen?.width <= 900;
    const result = uaMobile || smallViewport || smallScreen;
    console.log('[WebAI] isMobileDevice:', { result, uaMobile, innerWidth: window?.innerWidth, screenWidth: window?.screen?.width });
    return result;
  }

  /**
   * Selects the primary model (Qwen 2B) when GPU memory permits,
   * otherwise falls back to the lightweight model.
   */
  async detectPreferredModel(): Promise<WebAiModelId> {
    if (!this.isWebGpuSupported()) {
      return WEB_AI_MODELS.fallback.id;
    }

    const deviceMemory = (navigator as any).deviceMemory as number | undefined;
    if (this.isMobileDevice() || (deviceMemory !== undefined && deviceMemory <= 4)) {
      return WEB_AI_MODELS.fallback.id;
    }

    try {
      const adapter = await (navigator as any).gpu.requestAdapter();
      const maxBufferSize = adapter?.limits?.maxBufferSize as number | undefined;
      // Require at least ~1.5 GB maxBufferSize for the 2B model
      if (maxBufferSize && maxBufferSize < 1.5 * 1024 * 1024 * 1024) {
        return WEB_AI_MODELS.fallback.id;
      }
      return WEB_AI_MODELS.primary.id;
    } catch {
      return WEB_AI_MODELS.fallback.id;
    }
  }

  /** Lazily initializes the WebLLM engine inside a dedicated Web Worker. */
  async initEngine(modelId?: WebAiModelId): Promise<void> {
    if (this.engine && (!modelId || this.progressSubject.value.modelId === modelId)) {
      return;
    }

    if (!this.isWebGpuSupported()) {
      this.progressSubject.next({
        status: 'unsupported',
        progress: 0,
        text: 'WebGPU is not supported in this browser.',
        modelId: null,
      });
      throw new Error('WebGPU is not supported in this browser.');
    }

    const selectedModel = modelId ?? (await this.detectPreferredModel());
    console.log(`[WebAI] Initializing WebLLM model: ${selectedModel}`);

    this.progressSubject.next({
      status: 'loading',
      progress: 0,
      text: `Loading ${selectedModel}...`,
      modelId: selectedModel,
    });

    try {
      const { CreateWebWorkerMLCEngine } = await import('@mlc-ai/web-llm');
      const worker = new Worker(new URL('./webllm.worker', import.meta.url), {
        type: 'module',
      });

      this.engine = await CreateWebWorkerMLCEngine(worker, selectedModel, {
        initProgressCallback: (report) => {
          console.log(`[WebAI] ${Math.round((report.progress ?? 0) * 100)}% - ${report.text}`);
          this.progressSubject.next({
            status: 'loading',
            progress: report.progress ?? 0,
            text: report.text ?? `Loading ${selectedModel}...`,
            modelId: selectedModel,
          });
        },
      });

      console.log(`[WebAI] Model ready: ${selectedModel}`);

      this.progressSubject.next({
        status: 'ready',
        progress: 1,
        text: `${selectedModel} ready`,
        modelId: selectedModel,
      });
    } catch (err: any) {
      // If primary model fails (e.g. out of GPU memory), automatically retry with fallback
      if (selectedModel !== WEB_AI_MODELS.fallback.id) {
        console.warn(`[WebAI] Failed to load ${selectedModel}, falling back to ${WEB_AI_MODELS.fallback.id}`, err);
        return this.initEngine(WEB_AI_MODELS.fallback.id);
      }

      console.error(`[WebAI] Failed to initialize ${selectedModel}:`, err);

      this.progressSubject.next({
        status: 'error',
        progress: 0,
        text: err?.message ?? 'Failed to initialize WebLLM engine.',
        modelId: selectedModel,
      });
      throw err;
    }
  }

  /**
   * Streams a chat completion with the current topic/subject context injected
   * as the system prompt.
   */
  async *chatStream(
    history: ChatMessage[],
    userMessage: string,
    context?: string
  ): AsyncGenerator<string, void, unknown> {
    const isMobile = this.isMobileDevice();

    const activeContext = context?.trim() ?? '';

    // On mobile phones, use fast in-browser Transformers.js semantic search (all-MiniLM-L6-v2)
    // for instant, lag-free, crash-free answers across every subject and chapter.
    if (isMobile) {
      if (!activeContext) {
        yield 'Open a lesson/chapter first so I can search its content for your answer.';
        return;
      }

      const result = await this.searchChapterContext(userMessage, activeContext, 1);
      console.log(`[WebAI] Mobile semantic search (${result.device}):`, result.matches);

      const bestMatch = result.matches[0];
      if (!bestMatch || bestMatch.score < 0.35) {
        yield 'This question appears to be outside this section. Please ask something related to the current chapter.';
        return;
      }

      yield bestMatch.text;
      return;
    }

    if (!this.engine) {
      await this.initEngine();
    }

    const messages: ChatMessage[] = [];
    if (activeContext) {
      messages.push({
        role: 'system',
        content: `You are a helpful tutor. Give a clear, complete, well-structured answer covering all relevant points from the following chapter content. Do not invent facts outside the chapter.\n\n${activeContext}`,
      });
    }

    messages.push(...history, { role: 'user', content: userMessage });

    const stream = await this.engine!.chat.completions.create({
      messages,
      stream: true,
      max_tokens: isMobile ? 180 : 256,
      temperature: 0.3,
      extra_body: { enable_thinking: false },
    });

    for await (const chunk of stream) {
      const delta = chunk.choices?.[0]?.delta?.content;
      if (delta) {
        yield delta;
      }
    }
  }

  private ensureEmbeddingsWorker(): Worker {
    if (!this.embeddingsWorker) {
      this.embeddingsWorker = new Worker(
        new URL('./embeddings.worker', import.meta.url),
        { type: 'module' }
      );
      this.embeddingsWorker.onmessage = (
        event: MessageEvent<{
          id: number;
          similarity?: number;
          matches?: { text: string; score: number }[];
          device?: 'webgpu' | 'wasm';
          error?: string;
        }>
      ) => {
        const { id, similarity, matches, device, error } = event.data;

        const pendingCompare = this.pendingComparisons.get(id);
        if (pendingCompare) {
          this.pendingComparisons.delete(id);
          if (error) {
            pendingCompare.reject(new Error(error));
          } else {
            pendingCompare.resolve({ similarity: similarity ?? 0, device: device ?? 'wasm' });
          }
          return;
        }

        const pendingSearch = this.pendingSearches.get(id);
        if (pendingSearch) {
          this.pendingSearches.delete(id);
          if (error) {
            pendingSearch.reject(new Error(error));
          } else {
            pendingSearch.resolve({ matches: matches ?? [], device: device ?? 'wasm' });
          }
        }
      };
    }
    return this.embeddingsWorker;
  }

  /**
   * Splits chapter text into clean passages and returns the top semantic matches
   * using Transformers.js embeddings in-browser (~23 MB, near-zero lag on mobile).
   */
  searchChapterContext(
    query: string,
    context: string,
    topK = 2
  ): Promise<{ matches: { text: string; score: number }[]; device: 'webgpu' | 'wasm' }> {
    const worker = this.ensureEmbeddingsWorker();
    const paragraphs = context
      .split(/\n+/)
      .map((p) => p.replace(/\s+/g, ' ').trim())
      .filter((p) => p.length >= 15);

    // Group short lines (e.g. a heading or question) with the following paragraph so answers aren't orphaned
    const chunks: string[] = [];
    let buffer = '';
    for (const p of paragraphs) {
      if (buffer.length > 0 && (buffer.length < 100 || buffer.endsWith('?') || buffer.endsWith(':'))) {
        buffer = `${buffer}\n${p}`;
      } else {
        if (buffer) chunks.push(buffer);
        buffer = p;
      }
      if (buffer.length >= 500) {
        chunks.push(buffer);
        buffer = '';
      }
    }
    if (buffer) chunks.push(buffer);
    const limitedChunks = chunks.slice(0, 100);
    console.log(`[WebAI] Search split context into ${limitedChunks.length} chunks`);

    const id = this.nextRequestId++;
    return new Promise((resolve, reject) => {
      this.pendingSearches.set(id, { resolve, reject });
      worker.postMessage({ id, type: 'search', query, chunks: limitedChunks, topK });
    });
  }

  private generateOnMobileWasm(query: string, context: string): Promise<string> {
    if (!this.textGenWorker) {
      this.textGenWorker = new Worker(new URL('./textgen.worker', import.meta.url), {
        type: 'module',
      });
      this.textGenWorker.onmessage = (
        event: MessageEvent<{ id?: number; type?: string; text?: string; answer?: string; error?: string }>
      ) => {
        if (event.data.type === 'status') {
          console.log(`[WebAI] ${event.data.text}`);
          return;
        }
        const { id, answer, error } = event.data;
        if (id === undefined) return;
        const pending = this.pendingGenerations.get(id);
        if (!pending) return;
        this.pendingGenerations.delete(id);

        if (error) {
          pending.reject(new Error(error));
        } else {
          pending.resolve(answer ?? '');
        }
      };
    }

    const id = this.nextRequestId++;
    return new Promise<string>((resolve, reject) => {
      this.pendingGenerations.set(id, { resolve, reject });
      this.textGenWorker!.postMessage({ id, query, context, maxNewTokens: 120 });
    });
  }

  /**
   * Compares an expected answer against a user's answer in-browser using
   * Transformers.js embeddings (Xenova/all-MiniLM-L6-v2), replacing server /ai/compare.
   */
  compareAnswers(answer: string, userAnswer: string): Promise<SimilarityResult> {
    const worker = this.ensureEmbeddingsWorker();
    const id = this.nextRequestId++;
    return new Promise<SimilarityResult>((resolve, reject) => {
      this.pendingComparisons.set(id, { resolve, reject });
      worker.postMessage({ id, type: 'compare', text1: answer, text2: userAnswer });
    });
  }
}
