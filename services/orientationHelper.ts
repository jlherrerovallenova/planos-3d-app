import { PlanOrientation } from '../types';
import { convertPdfToImage } from './pdfConverter';

export interface OrientationMeta {
  value: PlanOrientation;
  label: string;
  shortLabel: string;
  /** Grados en sentido horario desde el Norte (0° = arriba / Norte) */
  angleDeg: number;
}

export const PLAN_ORIENTATIONS: OrientationMeta[] = [
  { value: 'NORTE', label: 'Norte', shortLabel: 'N', angleDeg: 0 },
  { value: 'NORESTE', label: 'Noreste', shortLabel: 'NE', angleDeg: 45 },
  { value: 'ESTE', label: 'Este', shortLabel: 'E', angleDeg: 90 },
  { value: 'SURESTE', label: 'Sureste', shortLabel: 'SE', angleDeg: 135 },
  { value: 'SUR', label: 'Sur', shortLabel: 'S', angleDeg: 180 },
  { value: 'SUROESTE', label: 'Suroeste', shortLabel: 'SO', angleDeg: 225 },
  { value: 'OESTE', label: 'Oeste', shortLabel: 'O', angleDeg: 270 },
  { value: 'NOROESTE', label: 'Noroeste', shortLabel: 'NO', angleDeg: 315 }
];

export function getOrientationInfo(value?: string | null): OrientationMeta | null {
  if (!value) return null;
  const upper = value.trim().toUpperCase();
  return PLAN_ORIENTATIONS.find((o) => o.value === upper) || null;
}

/**
 * Recorta márgenes blancos exteriores excesivos de un plano de ubicación (ej. página A4 de PDF)
 * manteniendo un margen de seguridad proporcional del 2.5%.
 */
export async function trimWhiteMarginsDataUrl(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(dataUrl);
          return;
        }

        const scanCanvas = document.createElement('canvas');
        scanCanvas.width = w;
        scanCanvas.height = h;
        const sctx = scanCanvas.getContext('2d');
        if (!sctx) {
          resolve(dataUrl);
          return;
        }
        sctx.fillStyle = '#FFFFFF';
        sctx.fillRect(0, 0, w, h);
        sctx.drawImage(img, 0, 0);

        const { data } = sctx.getImageData(0, 0, w, h);
        let minX = w;
        let minY = h;
        let maxX = -1;
        let maxY = -1;

        // Muestreo rápido (paso de 2px si es muy grande) para localizar el contenido real
        const step = Math.max(1, Math.floor(Math.max(w, h) / 1000));
        for (let y = 0; y < h; y += step) {
          const rowOff = y * w * 4;
          for (let x = 0; x < w; x += step) {
            const idx = rowOff + x * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            const a = data[idx + 3];
            if (a > 20 && (r < 245 || g < 245 || b < 245)) {
              if (x < minX) minX = x;
              if (y < minY) minY = y;
              if (x > maxX) maxX = x;
              if (y > maxY) maxY = y;
            }
          }
        }

        if (maxX <= minX || maxY <= minY) {
          resolve(dataUrl);
          return;
        }

        const contentW = maxX - minX;
        const contentH = maxY - minY;
        // Solo recortar si realmente existen márgenes blancos significativos (>6% libre)
        if (contentW > w * 0.92 && contentH > h * 0.92) {
          resolve(dataUrl);
          return;
        }

        const pad = Math.max(8, Math.round(Math.max(contentW, contentH) * 0.025));
        const cropX = Math.max(0, minX - pad);
        const cropY = Math.max(0, minY - pad);
        const cropW = Math.min(w - cropX, contentW + pad * 2);
        const cropH = Math.min(h - cropY, contentH + pad * 2);

        const outCanvas = document.createElement('canvas');
        outCanvas.width = cropW;
        outCanvas.height = cropH;
        const octx = outCanvas.getContext('2d');
        if (!octx) {
          resolve(dataUrl);
          return;
        }
        octx.fillStyle = '#FFFFFF';
        octx.fillRect(0, 0, cropW, cropH);
        octx.drawImage(scanCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

        resolve(outCanvas.toDataURL('image/png', 1.0));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/** Rotación horaria por defecto para alinear la planta con el Norte real (captura satélite) */
export const DEFAULT_LOCATION_PLAN_ROTATION_DEG = 45;

/**
 * Gira un Data URL el ángulo especificado (en grados en sentido horario)
 * preservando resolución y recortando los márgenes blancos sobrantes.
 */
export async function rotateImageDataUrl(dataUrl: string, angleDeg: number): Promise<string> {
  if (!angleDeg || angleDeg % 360 === 0) return dataUrl;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(dataUrl);
          return;
        }

        const rad = (angleDeg * Math.PI) / 180;
        const absCos = Math.abs(Math.cos(rad));
        const absSin = Math.abs(Math.sin(rad));
        const outW = Math.ceil(w * absCos + h * absSin);
        const outH = Math.ceil(w * absSin + h * absCos);

        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, outW, outH);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.translate(outW / 2, outH / 2);
        ctx.rotate(rad);
        ctx.drawImage(img, -w / 2, -h / 2, w, h);

        resolve(canvas.toDataURL('image/png', 1.0));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * Convierte un Blob (PDF o imagen PNG/JPG) del plano de ubicación con sombra
 * en un Data URL PNG limpio, girado al Norte real (+45°) y recortado.
 */
export async function convertLocationPlanBlobToDataUrl(
  blob: Blob,
  mimeType?: string | null,
  filename?: string | null,
  rotationDeg: number = DEFAULT_LOCATION_PLAN_ROTATION_DEG
): Promise<string> {
  const effectiveMime = (mimeType || blob.type || '').toLowerCase();
  const isPdf = effectiveMime.includes('pdf') || (filename || '').toLowerCase().endsWith('.pdf');

  let rawDataUrl: string;
  if (isPdf) {
    const buffer = await blob.arrayBuffer();
    // Escala óptima para que en un recuadro de ~5-6cm (aprox. 700px a 300 DPI) se vea totalmente nítido
    const res = await convertPdfToImage(buffer, 1, 2.2);
    rawDataUrl = res.dataUrl;
  } else {
    rawDataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('No se pudo leer la imagen del plano de ubicación'));
      reader.readAsDataURL(blob);
    });
  }

  const trimmed = await trimWhiteMarginsDataUrl(rawDataUrl);
  if (!rotationDeg || rotationDeg % 360 === 0) {
    return trimmed;
  }
  const rotated = await rotateImageDataUrl(trimmed, rotationDeg);
  return trimWhiteMarginsDataUrl(rotated);
}
