import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const FREE_TIER_MODELS = new Set(['gemini-3.1-flash-lite']);
const DEFAULT_MODEL = 'gemini-3.1-flash-lite';

function resolveThinkingLevel(level: unknown): ThinkingLevel {
  if (level === 'MINIMAL') return ThinkingLevel.MINIMAL;
  if (level === 'LOW') return ThinkingLevel.LOW;
  if (level === 'MEDIUM') return ThinkingLevel.MEDIUM;
  if (level === 'HIGH') return ThinkingLevel.HIGH;
  return ThinkingLevel.LOW;
}

const ALLOWED_SHOPEE_HOSTS = new Set([
  'shopee.co.id',
  'www.shopee.co.id',
  'shopee.com',
  'www.shopee.com',
  'shp.ee',
  's.shopee.co.id',
]);

function extractShopeeIdsFromUrl(parsed: URL): { shopId: string | null; itemId: string | null } {
  const pathStr = parsed.pathname;
  const iMatch = pathStr.match(/-i\.(\d+)\.(\d+)/);
  if (iMatch) {
    return { shopId: iMatch[1], itemId: iMatch[2] };
  }
  const prodMatch = pathStr.match(/\/product\/(\d+)\/(\d+)/);
  if (prodMatch) {
    return { shopId: prodMatch[1], itemId: prodMatch[2] };
  }
  return { shopId: null, itemId: null };
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n > 0 && n < 0x10ffff ? String.fromCharCode(n) : '';
    });
}

function extractMetaTag(html: string, attrName: string, attrValue: string): string | null {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re1 = new RegExp(
    `<meta[^>]*${attrName}=["']${escaped}["'][^>]*content=["']([^"']{1,400})["'][^>]*>`,
    'i',
  );
  const m1 = html.match(re1);
  if (m1?.[1]) return decodeHtmlEntities(m1[1].trim());
  const re2 = new RegExp(
    `<meta[^>]*content=["']([^"']{1,400})["'][^>]*${attrName}=["']${escaped}["'][^>]*>`,
    'i',
  );
  const m2 = html.match(re2);
  return m2?.[1] ? decodeHtmlEntities(m2[1].trim()) : null;
}

function getConfiguredApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  return key;
}

function createServerGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sanitizeErrorText(raw: string): string {
  return raw
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED_KEY]')
    .replace(/key=[^&\s"']+/gi, 'key=[REDACTED]')
    .slice(0, 300);
}

function classifyGeminiError(err: unknown): {
  status: number;
  code: string;
  message: string;
  upstreamStatus?: number;
  retryable: boolean;
} {
  const errObj = (err && typeof err === 'object' ? err : {}) as {
    name?: string;
    message?: string;
    status?: number;
    code?: string | number;
    cause?: { code?: string; message?: string };
  };
  const rawMessage = err instanceof Error ? err.message : String(err);
  const causeMsg = errObj.cause?.message ?? '';
  const causeCode = errObj.cause?.code ?? '';
  const combined = `${rawMessage} ${causeMsg} ${causeCode}`.trim();
  const lower = combined.toLowerCase();
  const upstreamStatus = typeof errObj.status === 'number' ? errObj.status : undefined;

  console.error(
    '[AI Proxy Error]',
    JSON.stringify({
      name: errObj.name ?? 'Error',
      upstreamStatus: upstreamStatus ?? null,
      causeCode: causeCode || null,
      message: sanitizeErrorText(combined),
    }),
  );

  // Use HTTP status codes that are never replaced with HTML by the reverse proxy
  // (proxy intercepts 403/502/503/504 and replaces JSON responses with warmup/forbidden HTML).
  if (
    errObj.name === 'AbortError' ||
    lower.includes('timeout') ||
    lower.includes('aborted') ||
    lower.includes('etimedout')
  ) {
    return {
      status: 408,
      code: 'TIMEOUT',
      upstreamStatus,
      retryable: false,
      message: 'Gemini request timed out. Try again or increase request timeout.',
    };
  }
  if (
    upstreamStatus === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('429') ||
    lower.includes('quota')
  ) {
    return {
      status: 429,
      code: 'QUOTA_EXHAUSTED',
      upstreamStatus: upstreamStatus ?? 429,
      retryable: false,
      message:
        'Google Gemini Free Tier quota or rate limit reached. AI processing is paused to keep costs at Rp0.',
    };
  }
  if (
    upstreamStatus === 401 ||
    upstreamStatus === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('401') ||
    lower.includes('403')
  ) {
    return {
      status: 401,
      code: 'INVALID_API_KEY',
      upstreamStatus: upstreamStatus ?? 403,
      retryable: false,
      message:
        'Gemini API key was rejected or lacks permission. Please verify GEMINI_API_KEY in local configuration or Secrets.',
    };
  }
  if (upstreamStatus === 404 || lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      upstreamStatus: 404,
      retryable: false,
      message: 'Selected Gemini model was not found. Use verified Rp0 model gemini-3.1-flash-lite.',
    };
  }
  if (
    upstreamStatus === 503 ||
    lower.includes('unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('high demand')
  ) {
    return {
      status: 500,
      code: 'RATE_LIMITED',
      upstreamStatus: upstreamStatus ?? 503,
      retryable: true,
      message: `Gemini Free Tier service temporarily busy (high demand): ${sanitizeErrorText(rawMessage)}`,
    };
  }
  if (
    lower.includes('fetch failed') ||
    lower.includes('econnreset') ||
    lower.includes('enotfound') ||
    lower.includes('econnrefused') ||
    lower.includes('socket')
  ) {
    return {
      status: 500,
      code: 'NETWORK_ERROR',
      upstreamStatus,
      retryable: true,
      message: `Upstream network error contacting Gemini API: ${sanitizeErrorText(combined)}`,
    };
  }

  return {
    status: 500,
    code: 'PROVIDER_ERROR',
    upstreamStatus,
    retryable: false,
    message: `Gemini API request failed upstream${upstreamStatus ? ` (HTTP ${upstreamStatus})` : ''}: ${sanitizeErrorText(rawMessage)}`,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runAttemptWithAbort<T>(
  attemptFn: (signal: AbortSignal) => Promise<T>,
  attemptTimeoutMs: number,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error('Request timeout exceeded'));
    }, attemptTimeoutMs);
  });
  try {
    return await Promise.race([attemptFn(controller.signal), timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function callGeminiWithRetry<T>(
  attemptFn: (signal: AbortSignal) => Promise<T>,
  totalTimeoutMs: number,
): Promise<T> {
  const safeTotalMs = Math.max(3_000, Math.min(60_000, totalTimeoutMs));
  const deadline = Date.now() + safeTotalMs;
  const maxRetries = 2;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const remaining = deadline - Date.now();
    if (remaining <= 800) {
      throw new Error('Request timeout exceeded');
    }
    try {
      return await runAttemptWithAbort(attemptFn, remaining);
    } catch (err) {
      const classified = classifyGeminiError(err);
      const timeLeftAfter = deadline - Date.now();
      if (!classified.retryable || attempt >= maxRetries || timeLeftAfter < 2500) {
        throw err;
      }
      const baseDelay = attempt === 0 ? 450 : 1000;
      const jitter = Math.floor(Math.random() * 350);
      await sleep(Math.min(baseDelay + jitter, Math.max(200, timeLeftAfter - 1800)));
    }
  }
  throw new Error('Gemini retry budget exhausted');
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Health & safe configuration metadata (NEVER returns the API key)
  app.get('/api/ai/health', (_req, res) => {
    const hasApiKey = Boolean(getConfiguredApiKey());
    res.json({
      ok: true,
      status: 'ready',
      provider: 'gemini_free',
      hasApiKey,
      port: PORT,
      endpointBase: '/api/ai',
      supportedFreeModels: Array.from(FREE_TIER_MODELS),
      defaultModel: DEFAULT_MODEL,
    });
  });

  // Connection verification endpoint
  app.post('/api/ai/check-connection', async (req, res) => {
    const apiKey = getConfiguredApiKey();
    const requestedModel = typeof req.body?.model === 'string' ? req.body.model : DEFAULT_MODEL;
    if (!FREE_TIER_MODELS.has(requestedModel)) {
      res.status(400).json({
        connected: false,
        hasApiKey: Boolean(apiKey),
        code: 'PAID_MODEL_BLOCKED',
        message: `Model "${requestedModel}" is disabled or not verified under the Rp0 Free Tier policy. Use ${DEFAULT_MODEL}.`,
      });
      return;
    }

    if (!apiKey) {
      res.json({
        connected: false,
        hasApiKey: false,
        code: 'MISSING_API_KEY',
        message:
          'GEMINI_API_KEY is not configured in local environment / Secrets. You can use Local Mock Provider for Rp0 offline testing.',
      });
      return;
    }

    try {
      const ai = createServerGeminiClient(apiKey);
      const started = Date.now();
      const response = await callGeminiWithRetry(
        (signal) =>
          ai.models.generateContent({
            model: requestedModel,
            contents: 'Reply concisely with OK.',
            config: {
              abortSignal: signal,
              thinkingConfig: {
                thinkingLevel: ThinkingLevel.MINIMAL,
              },
            },
          }),
        18_000,
      );
      const latencyMs = Date.now() - started;
      res.json({
        connected: Boolean(response.text !== undefined),
        hasApiKey: true,
        modelId: requestedModel,
        latencyMs,
        message: `Connected to Google Gemini Free Tier (${requestedModel}) in ${latencyMs}ms.`,
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({
        connected: false,
        hasApiKey: true,
        code: classified.code,
        upstreamStatus: classified.upstreamStatus ?? null,
        message: classified.message,
      });
    }
  });

  // Server-side Gemini execution endpoint (strictly verified Free-Tier models only)
  app.post('/api/ai/generate', async (req, res) => {
    const apiKey = getConfiguredApiKey();
    if (!apiKey) {
      res.status(401).json({
        ok: false,
        code: 'MISSING_API_KEY',
        message:
          'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in local .env or switch to Mock Provider.',
      });
      return;
    }

    const model = typeof req.body?.model === 'string' ? req.body.model : DEFAULT_MODEL;
    if (!FREE_TIER_MODELS.has(model)) {
      res.status(400).json({
        ok: false,
        code: 'PAID_MODEL_BLOCKED',
        message: `Model "${model}" is blocked. Only verified Rp0 Free Tier model (${DEFAULT_MODEL}) is permitted.`,
      });
      return;
    }

    const systemInstruction =
      typeof req.body?.systemInstruction === 'string' ? req.body.systemInstruction.slice(0, 12_000) : '';
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.slice(0, 24_000) : '';
    if (!prompt.trim()) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_INPUT',
        message: 'Prompt payload is required.',
      });
      return;
    }

    const timeoutMs = typeof req.body?.timeoutMs === 'number' ? req.body.timeoutMs : 25_000;
    const thinkingLevel = resolveThinkingLevel(req.body?.thinkingLevel);
    const jsonMode = req.body?.jsonMode === true;

    try {
      const ai = createServerGeminiClient(apiKey);
      const started = Date.now();
      const response = await callGeminiWithRetry(
        (signal) =>
          ai.models.generateContent({
            model,
            contents: prompt,
            config: {
              abortSignal: signal,
              systemInstruction: systemInstruction || undefined,
              responseMimeType: jsonMode ? 'application/json' : undefined,
              thinkingConfig: {
                thinkingLevel,
              },
            },
          }),
        timeoutMs,
      );

      const text = (response.text ?? '').trim();
      const usage = response.usageMetadata;
      res.json({
        ok: true,
        modelId: model,
        text,
        durationMs: Date.now() - started,
        usage: {
          promptTokens: usage?.promptTokenCount ?? 0,
          outputTokens: usage?.candidatesTokenCount ?? 0,
          totalTokens: usage?.totalTokenCount ?? 0,
        },
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({
        ok: false,
        code: classified.code,
        upstreamStatus: classified.upstreamStatus ?? null,
        message: classified.message,
      });
    }
  });

  // Lawful, SSRF-hardened Shopee public URL inspector (never bypasses auth/captcha or fabricates metrics)
  app.post('/api/research/inspect-public-url', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim().slice(0, 1024) : '';
    if (!rawUrl) {
      res.status(400).json({ ok: false, message: 'URL produk wajib diisi.' });
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ ok: false, message: 'Format URL tidak valid.' });
      return;
    }

    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      res.status(400).json({ ok: false, message: 'Hanya protokol HTTP/HTTPS yang diizinkan.' });
      return;
    }
    if (parsed.username || parsed.password) {
      res.status(400).json({ ok: false, message: 'URL dengan kredensial ditolak.' });
      return;
    }

    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_SHOPEE_HOSTS.has(host)) {
      res.status(400).json({
        ok: false,
        message: 'Hanya domain Shopee resmi (shopee.co.id, shopee.com, shp.ee, s.shopee.co.id) yang diizinkan.',
      });
      return;
    }

    const canonicalUrl = `${parsed.protocol}//${host}${parsed.pathname}`;
    const { shopId, itemId } = extractShopeeIdsFromUrl(parsed);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    try {
      const response = await fetch(parsed.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          Accept: 'text/html,application/xhtml+xml',
        },
      });

      if (response.status >= 300 || !response.ok) {
        res.json({
          ok: true,
          available: false,
          canonicalUrl,
          shopId,
          itemId,
          statusCode: response.status,
          checkedAt: Date.now(),
          message: `Tidak tersedia / Belum diverifikasi (HTTP ${response.status} — Shopee membatasi pengambilan halaman publik otomatis tanpa API resmi). Gunakan input manual atau impor CSV Shopee Affiliate Dashboard.`,
        });
        return;
      }

      const rawText = await response.text();
      const htmlSlice = rawText.slice(0, 64_000);
      const titleTag = htmlSlice.match(/<title[^>]*>([^<]{1,250})<\/title>/i)?.[1]?.trim() ?? null;
      const ogTitle = extractMetaTag(htmlSlice, 'property', 'og:title');
      const ogDescription = extractMetaTag(htmlSlice, 'property', 'og:description');
      const productName = ogTitle || (titleTag && !/shopee|captcha|verify/i.test(titleTag) ? titleTag : null);

      if (!productName) {
        res.json({
          ok: true,
          available: false,
          canonicalUrl,
          shopId,
          itemId,
          statusCode: response.status,
          checkedAt: Date.now(),
          message:
            'Tidak tersedia / Belum diverifikasi (halaman publik tidak memuat metadata produk statis). Lengkapi melalui input manual atau impor CSV.',
        });
        return;
      }

      res.json({
        ok: true,
        available: true,
        canonicalUrl,
        shopId,
        itemId,
        statusCode: response.status,
        checkedAt: Date.now(),
        publicTitle: productName,
        publicDescription: ogDescription,
        message: 'Metadata publik ringan berhasil dibaca tanpa bypass autentikasi.',
      });
    } catch {
      res.json({
        ok: true,
        available: false,
        canonicalUrl,
        shopId,
        itemId,
        statusCode: null,
        checkedAt: Date.now(),
        message:
          'Tidak tersedia / Belum diverifikasi (koneksi ke halaman publik Shopee gagal atau timeout). Silakan isi data dari dashboard Shopee Affiliate / input manual.',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  // Always return clean JSON errors for any /api/* route (prevents Express HTML error pages)
  app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const errObj = (err && typeof err === 'object' ? err : {}) as { status?: number; message?: string; type?: string };
    if (errObj.type === 'entity.parse.failed' || errObj.status === 400) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_INPUT',
        message: 'Malformed JSON payload sent to AI endpoint.',
      });
      return;
    }
    res.status(500).json({
      ok: false,
      code: 'PROVIDER_ERROR',
      message: sanitizeErrorText(errObj.message ?? 'Unexpected AI server error.'),
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    const distNotice = fs.existsSync(path.resolve(__dirname, 'dist')) ? ' (dist present)' : '';
    console.log(`Virtual Office server running at http://localhost:${PORT}${distNotice}`);
  });
  httpServer.requestTimeout = 90_000;

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down Virtual Office server gracefully...`);
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

process.on('unhandledRejection', (reason) => {
  console.error('[Unhandled Rejection]', sanitizeErrorText(String(reason)));
});

void startServer();
