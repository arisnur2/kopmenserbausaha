import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { handleApiRequest } from './src/backend/app';
import { createLocalNodeStore } from './src/backend/localNodeStore';

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Delegate all /api/* requests to the shared Web Standard handler (identical to Cloudflare Workers)
  app.use(
    '/api',
    express.raw({ limit: '32mb', type: '*/*' }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const protocol = req.protocol || 'http';
        const host = req.get('host') || `127.0.0.1:${PORT}`;
        const fullUrl = `${protocol}://${host}${req.originalUrl}`;

        const headers = new Headers();
        for (const [key, val] of Object.entries(req.headers)) {
          if (Array.isArray(val)) {
            for (const item of val) headers.append(key, item);
          } else if (typeof val === 'string') {
            headers.set(key, val);
          }
        }
        if (!headers.has('x-forwarded-for') && req.ip) {
          headers.set('x-forwarded-for', req.ip);
        }

        const method = req.method.toUpperCase();
        const hasBody = method !== 'GET' && method !== 'HEAD';
        const rawBody =
          hasBody && Buffer.isBuffer(req.body) && req.body.length > 0
            ? new Uint8Array(req.body)
            : undefined;

        const webRequest = new globalThis.Request(fullUrl, {
          method,
          headers,
          body: rawBody,
        });

        const webResponse = await handleApiRequest(webRequest, process.env, {
          localStoreFactory: createLocalNodeStore,
        });

        res.status(webResponse.status);
        webResponse.headers.forEach((value, key) => {
          res.setHeader(key, value);
        });
        const arrayBuf = await webResponse.arrayBuffer();
        res.send(Buffer.from(arrayBuf));
      } catch (err) {
        next(err);
      }
    }
  );

  // Always return JSON for /api/* errors
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status: number }).status) || 500
        : 500;
    const msg =
      status === 413
        ? 'Ukuran berkas terlalu besar untuk sekali kirim.'
        : err instanceof Error
          ? err.message
          : 'Terjadi kesalahan pada layanan server.';
    res.status(status).json({ error: msg });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
