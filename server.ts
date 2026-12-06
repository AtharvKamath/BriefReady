import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AnalyzeRequestSchema } from './src/shared/schema.ts';
import {
  AnalysisServiceError,
  analyzeClientRequest,
  getAiConnectionStatus,
} from './server/geminiService.ts';
import { createRateLimiter } from './server/rateLimiter.ts';
import type { HealthResponse } from './src/shared/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const ROUTE_FAILSAFE_TIMEOUT_MS = 45_000;

function parseAllowedOrigins(): string[] {
  const raw = process.env.ALLOWED_ORIGINS?.trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers (iframe-friendly for AI Studio preview; no X-Frame-Options)
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Explicit CORS allowlist (same-origin works automatically without wildcard *)
  const allowedOrigins = parseAllowedOrigins();
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Strict JSON body size limit
  app.use(express.json({ limit: '32kb' }));

  // Malformed JSON handler
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.parse.failed') {
      res.status(400).json({
        error: 'Malformed JSON request body.',
        code: 'VALIDATION_ERROR',
        retryable: false,
      });
      return;
    }
    if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.too.large') {
      res.status(413).json({
        error: 'Request payload is too large. Please keep your project request under 8,000 characters.',
        code: 'VALIDATION_ERROR',
        retryable: false,
      });
      return;
    }
    next(err);
  });

  // Public health & verified AI connection status (never exposes secrets)
  app.get('/api/health', async (req: Request, res: Response) => {
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const aiStatus = await getAiConnectionStatus({ forceRefresh });
    const payload: HealthResponse = {
      status: 'ok',
      service: 'BriefReady API',
      version: '2.0.0-round2',
      aiConfigured: aiStatus.aiConfigured,
      connectionStatus: aiStatus.connectionStatus,
      connectionLabel: aiStatus.connectionLabel,
      connectionDetail: aiStatus.connectionDetail,
      activeModel: aiStatus.activeModel,
      fallbackModels: aiStatus.fallbackModels,
      model: aiStatus.activeModel,
      verifiedAt: aiStatus.verifiedAt,
      timestamp: new Date().toISOString(),
    };
    res.json(payload);
  });

  // Rate limiter for public AI endpoint: 20 analyses per 10 minutes per IP
  const analyzeRateLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    maxRequests: 20,
  });

  app.post('/api/analyze', analyzeRateLimiter, async (req: Request, res: Response) => {
    const requestId = crypto.randomUUID().slice(0, 8);
    const startedAt = Date.now();
    res.setHeader('X-Request-Id', requestId);

    const logDiagnostic = (fields: {
      selectedModel: string;
      analysisMode: string;
      responseStatus: number;
      errorCategory: string | null;
    }) => {
      // Safe structured diagnostic log: NEVER log API keys, raw client text, or stack traces
      console.info(
        JSON.stringify({
          event: 'briefready_analyze',
          requestId,
          selectedModel: fields.selectedModel,
          analysisMode: fields.analysisMode,
          responseStatus: fields.responseStatus,
          durationMs: Date.now() - startedAt,
          errorCategory: fields.errorCategory,
        })
      );
    };

    const parsed = AnalyzeRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message ?? 'Invalid project request input.';
      logDiagnostic({
        selectedModel: 'none',
        analysisMode: 'rejected',
        responseStatus: 400,
        errorCategory: 'VALIDATION_ERROR',
      });
      res.status(400).json({
        error: firstIssue,
        code: 'VALIDATION_ERROR',
        retryable: false,
      });
      return;
    }

    const requestAbort = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) {
        requestAbort.abort();
      }
    };
    res.on('close', onClose);

    const failsafeTimer = setTimeout(() => {
      requestAbort.abort();
      if (!res.headersSent) {
        logDiagnostic({
          selectedModel: 'none',
          analysisMode: 'error',
          responseStatus: 504,
          errorCategory: 'AI_TIMEOUT',
        });
        res.status(504).json({
          error: 'The server timed out while waiting for the AI analysis. Please retry.',
          code: 'AI_TIMEOUT',
          retryable: true,
        });
      }
    }, ROUTE_FAILSAFE_TIMEOUT_MS);

    try {
      const analysis = await analyzeClientRequest(parsed.data.requestText, requestAbort.signal);
      if (!res.headersSent) {
        logDiagnostic({
          selectedModel: analysis.modelUsed,
          analysisMode: analysis.analysisMode,
          responseStatus: 200,
          errorCategory: analysis.analysisMode === 'rule-based-fallback' ? 'GEMINI_FALLBACK' : null,
        });
        res.json(analysis);
      }
    } catch (err) {
      if (res.headersSent) return;
      if (err instanceof AnalysisServiceError) {
        logDiagnostic({
          selectedModel: 'none',
          analysisMode: 'error',
          responseStatus: err.status,
          errorCategory: err.payload.code,
        });
        res.status(err.status).json(err.payload);
        return;
      }
      logDiagnostic({
        selectedModel: 'none',
        analysisMode: 'error',
        responseStatus: 500,
        errorCategory: 'INTERNAL_ERROR',
      });
      res.status(500).json({
        error: 'An unexpected server error occurred while analyzing your request. Please try again.',
        code: 'INTERNAL_ERROR',
        retryable: true,
      });
    } finally {
      clearTimeout(failsafeTimer);
      res.off('close', onClose);
    }
  });

  // Fallback 404 for unknown API routes
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({
      error: 'API endpoint not found.',
      code: 'VALIDATION_ERROR',
      retryable: false,
    });
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BriefReady server listening on http://localhost:${PORT} (${IS_PRODUCTION ? 'production' : 'development'})`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start BriefReady server:', err instanceof Error ? err.message : 'Unknown error');
  process.exit(1);
});
