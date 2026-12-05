/**
 * backgroundNormalizer.ts
 * Garantiza que todo render arquitectónico (2D o 3D, en cualquier estilo)
 * tenga un fondo exterior 100% blanco puro (#FFFFFF / RGB 255,255,255)
 * mediante flood-fill seguro conectado a los bordes exteriores.
 */

import { cleanBase64Data } from './downloadHelper';

/**
 * Normaliza el fondo exterior de un render a blanco puro (#FFFFFF).
 * Solo afecta al fondo conectado con los bordes exteriores de la imagen,
 * usando erosión de 1px para evitar filtraciones por líneas finas o huecos de ventana,
 * preservando íntegramente muros, suelos interiores, terrazas y mobiliario.
 */
export async function normalizeRenderBackgroundToWhite(
  base64: string,
  mimeType: string = 'image/png'
): Promise<{ base64: string; mimeType: string }> {
  if (!base64) {
    return { base64, mimeType };
  }

  const { cleanBase64, mimeType: detectedMime } = cleanBase64Data(base64);
  const inputMime = mimeType || detectedMime || 'image/png';

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (w < 32 || h < 32) {
          resolve({ base64: cleanBase64, mimeType: inputMime });
          return;
        }

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve({ base64: cleanBase64, mimeType: inputMime });
          return;
        }

        ctx.drawImage(img, 0, 0, w, h);
        const imageData = ctx.getImageData(0, 0, w, h);
        const data = imageData.data;
        const total = w * h;

        // 1. Muestrear el perímetro exterior (bordes) para detectar el color de fondo dominante
        const borderR: number[] = [];
        const borderG: number[] = [];
        const borderB: number[] = [];
        let borderTotal = 0;
        let alreadyPureWhiteCount = 0;

        const sampleBorderPixel = (x: number, y: number) => {
          const idx = (y * w + x) * 4;
          borderTotal++;
          const a = data[idx + 3];
          if (a < 25) {
            borderR.push(255);
            borderG.push(255);
            borderB.push(255);
            return;
          }
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          if (r === 255 && g === 255 && b === 255 && a === 255) {
            alreadyPureWhiteCount++;
          }
          borderR.push(r);
          borderG.push(g);
          borderB.push(b);
        };

        const stepX = Math.max(1, Math.floor(w / 400));
        const stepY = Math.max(1, Math.floor(h / 400));

        for (let x = 0; x < w; x += stepX) {
          sampleBorderPixel(x, 0);
          sampleBorderPixel(x, h - 1);
        }
        for (let y = 1; y < h - 1; y += stepY) {
          sampleBorderPixel(0, y);
          sampleBorderPixel(w - 1, y);
        }

        if (borderTotal === 0) {
          resolve({ base64: cleanBase64, mimeType: inputMime });
          return;
        }

        // Calcular mediana de R, G, B en el borde
        borderR.sort((a, b) => a - b);
        borderG.sort((a, b) => a - b);
        borderB.sort((a, b) => a - b);
        const mid = Math.floor(borderR.length / 2);
        const bgR = borderR[mid];
        const bgG = borderG[mid];
        const bgB = borderB[mid];

        // Comprobar coherencia del borde (al menos 35% debe pertenecer al color de fondo dominante)
        let matchingBorder = 0;
        for (let i = 0; i < borderR.length; i++) {
          const diff = Math.max(
            Math.abs(borderR[i] - bgR),
            Math.abs(borderG[i] - bgG),
            Math.abs(borderB[i] - bgB)
          );
          if (diff <= 42) matchingBorder++;
        }
        if (matchingBorder / borderR.length < 0.35) {
          resolve({ base64: cleanBase64, mimeType: inputMime });
          return;
        }

        // Determinar tolerancia según luminosidad del fondo detectado
        const bgLum = (bgR + bgG + bgB) / 3;
        const bgChroma = Math.max(
          Math.abs(bgR - bgG),
          Math.abs(bgG - bgB),
          Math.abs(bgR - bgB)
        );
        const bgIsNeutral = bgChroma <= 20;

        // Si ya todo el borde es #FFFFFF exacto, usar tolerancia suave solo para limpiar bordes near-white
        const isAlreadyPureWhiteBorder = alreadyPureWhiteCount === borderTotal;
        const maxDiff = isAlreadyPureWhiteBorder
          ? 12
          : bgLum >= 238
          ? 24
          : 36;

        // 2. Clasificar píxeles candidatos a fondo
        const isBgCandidate = new Uint8Array(total);
        for (let i = 0; i < total; i++) {
          const idx = i * 4;
          const a = data[idx + 3];
          if (a < 25) {
            isBgCandidate[i] = 1;
            continue;
          }
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];

          const diff = Math.max(
            Math.abs(r - bgR),
            Math.abs(g - bgG),
            Math.abs(b - bgB)
          );
          if (diff <= maxDiff) {
            isBgCandidate[i] = 1;
            continue;
          }

          // Soportar degradados suaves de fondo de estudio neutro en 3D (ej. gris claro a blanco)
          if (!isAlreadyPureWhiteBorder && bgIsNeutral && bgLum >= 175 && r >= 180 && g >= 180 && b >= 180) {
            const chroma = Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));
            if (chroma <= 16 && diff <= 52) {
              isBgCandidate[i] = 1;
            }
          }
        }

        // 3. Erosión de 1px para cerrar micro-huecos (1-2px) en ventanas/muros y evitar filtraciones al interior
        const coreBg = new Uint8Array(total);
        for (let y = 0; y < h; y++) {
          const rowOff = y * w;
          for (let x = 0; x < w; x++) {
            const i = rowOff + x;
            if (!isBgCandidate[i]) continue;
            if (
              (x === 0 || isBgCandidate[i - 1]) &&
              (x === w - 1 || isBgCandidate[i + 1]) &&
              (y === 0 || isBgCandidate[i - w]) &&
              (y === h - 1 || isBgCandidate[i + w])
            ) {
              coreBg[i] = 1;
            }
          }
        }

        // 4. Flood-fill BFS desde los 4 bordes sobre coreBg con verificación de continuidad local
        const visited = new Uint8Array(total);
        const queue = new Int32Array(total);
        let head = 0;
        let tail = 0;

        const seedIfValid = (i: number) => {
          if (coreBg[i] && !visited[i]) {
            visited[i] = 1;
            queue[tail++] = i;
          }
        };

        for (let x = 0; x < w; x++) {
          seedIfValid(x);
          seedIfValid((h - 1) * w + x);
        }
        for (let y = 1; y < h - 1; y++) {
          seedIfValid(y * w);
          seedIfValid(y * w + (w - 1));
        }

        const maxStepDiff = isAlreadyPureWhiteBorder ? 10 : 14;

        while (head < tail) {
          const curr = queue[head++];
          const cx = curr % w;
          const cy = (curr - cx) / w;
          const cIdx = curr * 4;
          const cr = data[cIdx];
          const cg = data[cIdx + 1];
          const cb = data[cIdx + 2];

          // Vecino izquierdo
          if (cx > 0) {
            const next = curr - 1;
            if (coreBg[next] && !visited[next]) {
              const nIdx = next * 4;
              if (
                Math.abs(data[nIdx] - cr) <= maxStepDiff &&
                Math.abs(data[nIdx + 1] - cg) <= maxStepDiff &&
                Math.abs(data[nIdx + 2] - cb) <= maxStepDiff
              ) {
                visited[next] = 1;
                queue[tail++] = next;
              }
            }
          }
          // Vecino derecho
          if (cx < w - 1) {
            const next = curr + 1;
            if (coreBg[next] && !visited[next]) {
              const nIdx = next * 4;
              if (
                Math.abs(data[nIdx] - cr) <= maxStepDiff &&
                Math.abs(data[nIdx + 1] - cg) <= maxStepDiff &&
                Math.abs(data[nIdx + 2] - cb) <= maxStepDiff
              ) {
                visited[next] = 1;
                queue[tail++] = next;
              }
            }
          }
          // Vecino superior
          if (cy > 0) {
            const next = curr - w;
            if (coreBg[next] && !visited[next]) {
              const nIdx = next * 4;
              if (
                Math.abs(data[nIdx] - cr) <= maxStepDiff &&
                Math.abs(data[nIdx + 1] - cg) <= maxStepDiff &&
                Math.abs(data[nIdx + 2] - cb) <= maxStepDiff
              ) {
                visited[next] = 1;
                queue[tail++] = next;
              }
            }
          }
          // Vecino inferior
          if (cy < h - 1) {
            const next = curr + w;
            if (coreBg[next] && !visited[next]) {
              const nIdx = next * 4;
              if (
                Math.abs(data[nIdx] - cr) <= maxStepDiff &&
                Math.abs(data[nIdx + 1] - cg) <= maxStepDiff &&
                Math.abs(data[nIdx + 2] - cb) <= maxStepDiff
              ) {
                visited[next] = 1;
                queue[tail++] = next;
              }
            }
          }
        }

        // Si el fondo detectado ocupa muy poco (< 0.5%), no modificar nada
        if (tail < total * 0.005) {
          resolve({ base64: cleanBase64, mimeType: inputMime });
          return;
        }

        // 5. Dilatación de 1px (8-conectada) restringida a isBgCandidate para cubrir el borde exacto junto a los muros
        const finalBg = new Uint8Array(visited);
        for (let i = 0; i < tail; i++) {
          const curr = queue[i];
          const cx = curr % w;
          const cy = (curr - cx) / w;
          const minDy = cy > 0 ? -1 : 0;
          const maxDy = cy < h - 1 ? 1 : 0;
          const minDx = cx > 0 ? -1 : 0;
          const maxDx = cx < w - 1 ? 1 : 0;

          for (let dy = minDy; dy <= maxDy; dy++) {
            for (let dx = minDx; dx <= maxDx; dx++) {
              if (dx === 0 && dy === 0) continue;
              const nb = curr + dy * w + dx;
              if (isBgCandidate[nb] && !finalBg[nb]) {
                finalBg[nb] = 1;
              }
            }
          }
        }

        // 6. Pintar el fondo exterior detectado en #FFFFFF puro (255, 255, 255, 255)
        let changed = false;
        for (let i = 0; i < total; i++) {
          if (finalBg[i]) {
            const idx = i * 4;
            if (data[idx] !== 255 || data[idx + 1] !== 255 || data[idx + 2] !== 255 || data[idx + 3] !== 255) {
              data[idx] = 255;
              data[idx + 1] = 255;
              data[idx + 2] = 255;
              data[idx + 3] = 255;
              changed = true;
            }
          }
        }

        if (!changed && inputMime === 'image/png') {
          resolve({ base64: cleanBase64, mimeType: inputMime });
          return;
        }

        ctx.putImageData(imageData, 0, 0);
        // Exportar siempre en PNG sin pérdida para preservar #FFFFFF exacto sin artefactos JPEG
        const normalizedDataUrl = canvas.toDataURL('image/png', 1.0);
        const { cleanBase64: outBase64 } = cleanBase64Data(normalizedDataUrl);
        resolve({
          base64: outBase64 || cleanBase64,
          mimeType: 'image/png'
        });
      } catch (err) {
        console.warn('Error normalizando fondo blanco del render:', err);
        resolve({ base64: cleanBase64, mimeType: inputMime });
      }
    };

    img.onerror = () => {
      resolve({ base64: cleanBase64, mimeType: inputMime });
    };

    img.src = `data:${inputMime};base64,${cleanBase64}`;
  });
}
