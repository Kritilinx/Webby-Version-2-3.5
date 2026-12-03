import {
  AiConfiguration,
  AiConnectionStatus,
  AiProviderErrorCode,
} from '../types';
import {
  AiProvider,
  AiProviderGenerateRequest,
  AiProviderGenerateResponse,
  assertFreeTierModel,
} from './aiProvider';

interface ServerHealthPayload {
  ok?: boolean;
  hasApiKey?: boolean;
  defaultModel?: string;
  endpointBase?: string;
}

interface ServerConnectionPayload {
  connected?: boolean;
  hasApiKey?: boolean;
  latencyMs?: number;
  message?: string;
  code?: string;
}

interface ServerGeneratePayload {
  ok?: boolean;
  text?: string;
  durationMs?: number;
  usage?: {
    promptTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
  code?: string;
  upstreamStatus?: number | null;
  message?: string;
}

function resolveAiUrl(baseUrl: string, endpointPath: string): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  const cleanPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;
  return cleanBase ? `${cleanBase}${cleanPath}` : cleanPath;
}

function toProviderErrorCode(code: unknown, httpStatus?: number): AiProviderErrorCode {
  switch (code) {
    case 'MISSING_API_KEY':
    case 'INVALID_API_KEY':
    case 'RATE_LIMITED':
    case 'QUOTA_EXHAUSTED':
    case 'TIMEOUT':
    case 'MODEL_NOT_FOUND':
    case 'PAID_MODEL_BLOCKED':
    case 'PAUSED':
    case 'NETWORK_ERROR':
      return code;
    default:
      if (httpStatus === 408 || httpStatus === 504) return 'TIMEOUT';
      if (httpStatus === 429) return 'QUOTA_EXHAUSTED';
      if (httpStatus === 401 || httpStatus === 403) return 'INVALID_API_KEY';
      if (httpStatus === 404) return 'MODEL_NOT_FOUND';
      return 'PROVIDER_ERROR';
  }
}

async function parseJsonSafely<T>(res: Response): Promise<
  | { ok: true; data: T }
  | { ok: false; contentType: string; rawPreview: string }
> {
  const contentType = res.headers.get('content-type') ?? 'unknown';
  const rawText = await res.text();
  try {
    const parsed = JSON.parse(rawText) as T;
    return { ok: true, data: parsed };
  } catch {
    return {
      ok: false,
      contentType,
      rawPreview: rawText.replace(/\s+/g, ' ').trim().slice(0, 140),
    };
  }
}

export async function fetchServerAiHealth(baseUrl = ''): Promise<{
  reachable: boolean;
  hasApiKey: boolean;
}> {
  try {
    const res = await fetch(resolveAiUrl(baseUrl, '/api/ai/health'));
    if (!res.ok) return { reachable: false, hasApiKey: false };
    const parsed = await parseJsonSafely<ServerHealthPayload>(res);
    if (!parsed.ok) return { reachable: false, hasApiKey: false };
    return {
      reachable: Boolean(parsed.data.ok),
      hasApiKey: Boolean(parsed.data.hasApiKey),
    };
  } catch {
    return { reachable: false, hasApiKey: false };
  }
}

/**
 * Browser-side adapter that communicates strictly with our server-side /api/ai/* proxy.
 * Never receives, stores, or logs GEMINI_API_KEY.
 * Strictly distinguishes Network Error, HTTP/Proxy Error, Timeout, and Quota Exhausted.
 */
export class GeminiFreeTierProvider implements AiProvider {
  public readonly id = 'gemini_free' as const;
  public readonly label = 'Google Gemini Free Tier (Server Proxy)';
  private readonly baseUrl: string;

  constructor(baseUrl = '') {
    this.baseUrl = baseUrl;
  }

  public async checkConnection(config: AiConfiguration): Promise<AiConnectionStatus> {
    const modelId = assertFreeTierModel(config.modelId);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(Math.max(config.timeoutMs, 10_000), 22_000));

    let res: Response;
    try {
      res = await fetch(resolveAiUrl(this.baseUrl, '/api/ai/check-connection'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: modelId }),
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      return {
        checkedAt: Date.now(),
        connected: false,
        hasApiKey: false,
        providerKind: 'gemini_free',
        modelId,
        message: isTimeout
          ? 'Connection check timed out waiting for AI server.'
          : `Network error reaching local AI server endpoint${detail}.`,
      };
    }

    try {
      const parsed = await parseJsonSafely<ServerConnectionPayload>(res);
      if (!parsed.ok) {
        return {
          checkedAt: Date.now(),
          connected: false,
          hasApiKey: false,
          providerKind: 'gemini_free',
          modelId,
          message: `HTTP ${res.status} (${parsed.contentType}): AI server did not return valid JSON.`,
        };
      }
      const payload = parsed.data;
      return {
        checkedAt: Date.now(),
        connected: Boolean(payload.connected),
        hasApiKey: Boolean(payload.hasApiKey),
        providerKind: 'gemini_free',
        modelId,
        latencyMs: payload.latencyMs,
        message: payload.message ?? `Connection check returned HTTP ${res.status}.`,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  public async generate(request: AiProviderGenerateRequest): Promise<AiProviderGenerateResponse> {
    const modelId = assertFreeTierModel(request.modelId);
    const started = Date.now();
    const controller = new AbortController();
    const timeoutMs = Math.max(3000, request.timeoutMs);
    // Allow server timeout + retries to settle and return structured JSON before browser aborts
    const timer = setTimeout(() => controller.abort(), timeoutMs + 8000);

    let res: Response;
    try {
      res = await fetch(resolveAiUrl(this.baseUrl, '/api/ai/generate'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: modelId,
          thinkingLevel: request.thinkingLevel,
          timeoutMs,
          systemInstruction: request.systemInstruction,
          prompt: request.prompt,
          jsonMode: Boolean(request.jsonMode),
        }),
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      return {
        ok: false,
        text: '',
        durationMs: Date.now() - started,
        tokenUsage: { promptTokens: 0, outputTokens: 0, totalTokens: 0 },
        errorCode: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
        errorMessage: isTimeout
          ? 'AI request timed out waiting for Gemini Free Tier response.'
          : `Network error communicating with local AI server endpoint${detail}.`,
      };
    }

    try {
      const parsed = await parseJsonSafely<ServerGeneratePayload>(res);
      if (!parsed.ok) {
        return {
          ok: false,
          text: '',
          durationMs: Date.now() - started,
          tokenUsage: { promptTokens: 0, outputTokens: 0, totalTokens: 0 },
          errorCode: 'PROVIDER_ERROR',
          errorMessage: `HTTP ${res.status} (${parsed.contentType}) from AI endpoint — invalid non-JSON response.`,
        };
      }

      const payload = parsed.data;
      if (!res.ok || !payload.ok) {
        const errorCode =
          res.status === 429 && payload.code !== 'RATE_LIMITED'
            ? 'QUOTA_EXHAUSTED'
            : toProviderErrorCode(payload.code, res.status);
        return {
          ok: false,
          text: '',
          durationMs: Date.now() - started,
          tokenUsage: { promptTokens: 0, outputTokens: 0, totalTokens: 0 },
          errorCode,
          errorMessage: payload.message ?? `AI server returned HTTP ${res.status}.`,
        };
      }

      const usage = payload.usage ?? {};
      const promptTokens = usage.promptTokens ?? 0;
      const outputTokens = usage.outputTokens ?? 0;
      return {
        ok: true,
        text: (payload.text ?? '').trim(),
        durationMs: payload.durationMs ?? Date.now() - started,
        tokenUsage: {
          promptTokens,
          outputTokens,
          totalTokens: usage.totalTokens ?? promptTokens + outputTokens,
        },
      };
    } catch (err) {
      return {
        ok: false,
        text: '',
        durationMs: Date.now() - started,
        tokenUsage: { promptTokens: 0, outputTokens: 0, totalTokens: 0 },
        errorCode: 'PROVIDER_ERROR',
        errorMessage:
          err instanceof Error
            ? `Failed reading AI server response: ${err.message}`
            : 'Failed reading AI server response.',
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
