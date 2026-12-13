import { handleApiRequest } from './backend/app';
import { BackendEnv } from './backend/types';

interface AssetsFetcher {
  fetch(input: Request | URL | string, init?: RequestInit): Promise<Response>;
}

export interface WorkerEnv extends BackendEnv {
  ASSETS?: AssetsFetcher;
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      return handleApiRequest(request, env);
    }

    if (!env.ASSETS) {
      return new Response('Konfigurasi binding ASSETS Cloudflare Workers tidak ditemukan.', {
        status: 500,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }

    const assetResponse = await env.ASSETS.fetch(request);
    if (assetResponse.status !== 404) {
      return assetResponse;
    }

    // SPA fallback for client-side routes without file extensions
    const lastSegment = url.pathname.split('/').pop() || '';
    if (!lastSegment.includes('.')) {
      const indexUrl = new URL('/index.html', url.origin);
      return env.ASSETS.fetch(new Request(indexUrl.toString(), request));
    }

    return assetResponse;
  },
};
