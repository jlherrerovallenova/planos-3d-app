/**
 * Netlify Function proxy para llamadas a Gemini API sin exponer la API Key en el navegador.
 * Soporta respuestas de hasta 20 MB mediante streaming directo del body.
 */

export default async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') {
    return Response.json({ error: 'Method Not Allowed' }, { status: 405 });
  }

  const netlifyEnv = (globalThis as { Netlify?: { env?: { get: (k: string) => string | undefined } } }).Netlify?.env;
  const apiKey =
    netlifyEnv?.get('GEMINI_API_KEY') ||
    netlifyEnv?.get('VITE_GEMINI_API_KEY') ||
    process.env.GEMINI_API_KEY ||
    process.env.VITE_GEMINI_API_KEY;

  if (!apiKey || apiKey.includes('tu_api_key')) {
    return Response.json(
      { error: 'Falta configurar GEMINI_API_KEY en las variables de entorno de Netlify.' },
      { status: 500 }
    );
  }

  let body: { model?: string; payload?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'JSON inválido en la petición.' }, { status: 400 });
  }

  const model = typeof body?.model === 'string' ? body.model.trim() : '';
  if (!/^gemini-[a-z0-9.-]+$/i.test(model) || !body?.payload || typeof body.payload !== 'object') {
    return Response.json({ error: 'Parámetros model o payload inválidos.' }, { status: 400 });
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 57_000);

  try {
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body.payload),
      signal: controller.signal
    });

    const headers = new Headers();
    headers.set('content-type', upstream.headers.get('content-type') || 'application/json');
    const retryAfter = upstream.headers.get('retry-after');
    if (retryAfter) {
      headers.set('retry-after', retryAfter);
    }

    return new Response(upstream.body, {
      status: upstream.status,
      headers
    });
  } catch (err: unknown) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return Response.json(
      {
        error: isAbort
          ? 'Timeout esperando respuesta de Gemini API.'
          : err instanceof Error
          ? err.message
          : 'Error de red llamando a Gemini API.'
      },
      { status: isAbort ? 504 : 502 }
    );
  } finally {
    clearTimeout(timeout);
  }
};
