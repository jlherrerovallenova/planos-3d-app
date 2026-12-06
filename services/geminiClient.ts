/**
 * geminiClient.ts
 * Cliente único y resiliente para Gemini API vía proxy (/.netlify/functions/gemini-proxy).
 * Incluye: timeout con AbortController, cancelación externa, respeto de Retry-After,
 * backoff exponencial con jitter, y compresión/redimensionado controlado de imágenes.
 */

import { cleanBase64Data } from './downloadHelper';

export const GEMINI_PROXY_ENDPOINT = '/.netlify/functions/gemini-proxy';

export interface GeminiRequestOptions {
  model: string;
  payload: Record<string, unknown>;
  signal?: AbortSignal;
  timeoutMs?: number;
  maxRetries?: number;
}

/**
 * Ejecuta generateContent contra el proxy de Gemini con reintentos seguros:
 * - Nunca cambia silenciosamente de modelo ante errores 429/5xx.
 * - Respeta cabecera Retry-After si está presente.
 * - Aplica backoff exponencial con jitter para evitar colisiones de cuota.
 * - Aplica timeout por intento con AbortController y propaga AbortSignal externo.
 */
export async function callGeminiGenerateContent({
  model,
  payload,
  signal,
  timeoutMs = 58_000,
  maxRetries = 4
}: GeminiRequestOptions): Promise<Response> {
  let lastResponse: Response | null = null;
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal?.aborted) {
      throw new DOMException('Operación cancelada por el usuario', 'AbortError');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onParentAbort = () => controller.abort();
    signal?.addEventListener('abort', onParentAbort, { once: true });

    try {
      const response = await fetch(GEMINI_PROXY_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, payload }),
        signal: controller.signal
      });
      lastResponse = response;

      if (response.ok) {
        return response;
      }

      const isTransient = [429, 500, 502, 503, 504].includes(response.status);
      if (!isTransient || attempt === maxRetries) {
        return response;
      }

      const retryAfterRaw = response.headers.get('Retry-After');
      const retryAfterSec = retryAfterRaw ? Number(retryAfterRaw) : NaN;
      const baseDelayMs =
        Number.isFinite(retryAfterSec) && retryAfterSec > 0
          ? Math.min(retryAfterSec * 1000, 30_000)
          : Math.min(1800 * Math.pow(2, attempt), 20_000);
      const jitterMs = Math.floor(Math.random() * 650);

      console.warn(
        `[Gemini ${model} HTTP ${response.status}] Reintento ${attempt + 1}/${maxRetries} en ${baseDelayMs + jitterMs}ms`
      );
      await waitWithAbort(baseDelayMs + jitterMs, signal);
    } catch (err: unknown) {
      lastError = err;
      if (signal?.aborted) {
        throw err;
      }
      if (attempt === maxRetries) {
        throw err;
      }
      const baseDelayMs = Math.min(1800 * Math.pow(2, attempt), 15_000);
      const jitterMs = Math.floor(Math.random() * 500);
      console.warn(
        `[Gemini ${model} error de red/timeout] Reintento ${attempt + 1}/${maxRetries} en ${baseDelayMs + jitterMs}ms`,
        err
      );
      await waitWithAbort(baseDelayMs + jitterMs, signal);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onParentAbort);
    }
  }

  if (lastResponse) return lastResponse;
  throw lastError instanceof Error ? lastError : new Error('Error comunicando con Gemini API');
}

function waitWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Operación cancelada', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Operación cancelada', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Redimensiona y opcionalmente recomprime una imagen base64 para mantener el payload
 * del proxy por debajo del límite de 6 MB sin degradar líneas CAD ni referencias visuales.
 */
export async function downscaleImageForApi(
  base64: string,
  mimeType: string = 'image/png',
  maxLongSide: number = 1920,
  outputMime: 'image/png' | 'image/jpeg' = 'image/png',
  jpegQuality: number = 0.92
): Promise<{ base64: string; mimeType: string }> {
  const { cleanBase64, mimeType: detectedMime } = cleanBase64Data(base64);
  const effectiveInputMime = mimeType || detectedMime || 'image/png';

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve({ base64: cleanBase64, mimeType: effectiveInputMime });
          return;
        }

        const longSide = Math.max(w, h);
        const scale = longSide > maxLongSide ? maxLongSide / longSide : 1;
        const outW = Math.max(1, Math.round(w * scale));
        const outH = Math.max(1, Math.round(h * scale));

        if (scale === 1 && effectiveInputMime === outputMime && cleanBase64.length < 1_800_000) {
          resolve({ base64: cleanBase64, mimeType: effectiveInputMime });
          return;
        }

        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ base64: cleanBase64, mimeType: effectiveInputMime });
          return;
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, outW, outH);
        ctx.drawImage(img, 0, 0, outW, outH);

        const dataUrl =
          outputMime === 'image/jpeg'
            ? canvas.toDataURL('image/jpeg', jpegQuality)
            : canvas.toDataURL('image/png', 1.0);
        const { cleanBase64: outBase64 } = cleanBase64Data(dataUrl);
        resolve({ base64: outBase64 || cleanBase64, mimeType: outputMime });
      } catch {
        resolve({ base64: cleanBase64, mimeType: effectiveInputMime });
      }
    };
    img.onerror = () => resolve({ base64: cleanBase64, mimeType: effectiveInputMime });
    img.src = `data:${effectiveInputMime};base64,${cleanBase64}`;
  });
}
