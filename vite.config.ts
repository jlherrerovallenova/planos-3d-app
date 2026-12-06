import { defineConfig, loadEnv, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import packageJson from './package.json';

function localGeminiProxyPlugin(env: Record<string, string>): Plugin {
  return {
    name: 'local-gemini-proxy',
    configureServer(server) {
      server.middlewares.use('/.netlify/functions/gemini-proxy', async (req: any, res: any) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Method Not Allowed' }));
          return;
        }

        const apiKey = env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY;
        if (!apiKey || apiKey.includes('tu_api_key')) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Configura GEMINI_API_KEY o VITE_GEMINI_API_KEY en .env.' }));
          return;
        }

        try {
          const rawBody = await new Promise<string>((resolve, reject) => {
            const chunks: Uint8Array[] = [];
            req.on('data', (chunk: Uint8Array) => chunks.push(chunk));
            req.on('end', () => {
              const totalLen = chunks.reduce((acc, c) => acc + c.byteLength, 0);
              const merged = new Uint8Array(totalLen);
              let offset = 0;
              for (const c of chunks) {
                merged.set(c, offset);
                offset += c.byteLength;
              }
              resolve(new TextDecoder().decode(merged));
            });
            req.on('error', reject);
          });
          const parsed = JSON.parse(rawBody);
          const model = typeof parsed?.model === 'string' ? parsed.model.trim() : '';
          if (!/^gemini-[a-z0-9.-]+$/i.test(model) || !parsed?.payload) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Parámetros inválidos en gemini-proxy.' }));
            return;
          }

          const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
          const upstream = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(parsed.payload)
          });

          res.statusCode = upstream.status;
          res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');
          const retryAfter = upstream.headers.get('retry-after');
          if (retryAfter) {
            res.setHeader('Retry-After', retryAfter);
          }
          res.end(new Uint8Array(await upstream.arrayBuffer()));
        } catch (err: unknown) {
          res.statusCode = 502;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Proxy error' }));
        }
      });
    }
  };
}

export default defineConfig(({ mode }) => {
  const cwd = (globalThis as any).process?.cwd?.() || '.';
  const env = loadEnv(mode, cwd, '');
  return {
    plugins: [react(), localGeminiProxyPlugin(env)],
    define: {
      __APP_VERSION__: JSON.stringify(packageJson.version)
    },
    server: {
      port: 3000,
      host: true
    },
    build: {
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom'],
            'vendor-pdf': ['pdfjs-dist', 'jspdf'],
            'vendor-supabase': ['@supabase/supabase-js']
          }
        }
      }
    }
  };
});
