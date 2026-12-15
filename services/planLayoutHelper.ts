export interface PlanContentBounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface PlanBoxLayout {
  drawX: number;
  drawY: number;
  drawW: number;
  drawH: number;
  offsetX: number;
  offsetY: number;
}

const FULL_BOUNDS: PlanContentBounds = { left: 0, top: 0, width: 1, height: 1 };
const boundsCache = new Map<string, PlanContentBounds>();

function buildCacheKey(img: HTMLImageElement): string {
  const src = img.src || '';
  const head = src.slice(0, 96);
  const tail = src.length > 96 ? src.slice(-32) : '';
  const w = img.naturalWidth || img.width || 0;
  const h = img.naturalHeight || img.height || 0;
  return `${src.length}:${w}x${h}:${head}:${tail}`;
}

/**
 * Mide la caja envolvente del dibujo útil (píxeles no blancos) para que planos
 * con márgenes blancos amplios escalen de forma uniforme y consistente en la ficha.
 */
export function measurePlanContentBounds(img: HTMLImageElement): PlanContentBounds {
  const imgW = img.naturalWidth || img.width || 0;
  const imgH = img.naturalHeight || img.height || 0;
  if (imgW <= 0 || imgH <= 0) return FULL_BOUNDS;

  const cacheKey = buildCacheKey(img);
  const cached = boundsCache.get(cacheKey);
  if (cached) return cached;

  try {
    const maxSampleDim = 320;
    const scale = Math.min(1, maxSampleDim / Math.max(imgW, imgH));
    const sw = Math.max(16, Math.round(imgW * scale));
    const sh = Math.max(16, Math.round(imgH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return FULL_BOUNDS;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, sw, sh);
    ctx.drawImage(img, 0, 0, sw, sh);

    const { data } = ctx.getImageData(0, 0, sw, sh);
    const colCounts = new Int32Array(sw);
    const rowCounts = new Int32Array(sh);

    for (let y = 0; y < sh; y++) {
      const rowOffset = y * sw * 4;
      for (let x = 0; x < sw; x++) {
        const idx = rowOffset + x * 4;
        const a = data[idx + 3];
        if (a <= 24) continue;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        // Umbral ligeramente más estricto (< 236) para ignorar compresión JPEG o fondos crema/grises tenues
        if (r < 236 || g < 236 || b < 236) {
          colCounts[x]++;
          rowCounts[y]++;
        }
      }
    }

    canvas.width = 0;
    canvas.height = 0;

    // Agrupa índices activos tolerando pequeños huecos internos y descarta motas/etiquetas diminutas aisladas en los bordes
    const findDenseSpan = (counts: Int32Array, length: number): [number, number] | null => {
      const minPerLine = 2;
      const maxGap = Math.max(4, Math.round(length * 0.08));
      const segments: Array<{ start: number; end: number; mass: number }> = [];
      let curStart = -1;
      let curEnd = -1;
      let curMass = 0;
      let gap = 0;

      for (let i = 0; i < length; i++) {
        if (counts[i] >= minPerLine) {
          if (curStart === -1) {
            curStart = i;
            curMass = counts[i];
          } else {
            curMass += counts[i];
          }
          curEnd = i;
          gap = 0;
        } else if (curStart !== -1) {
          gap++;
          if (gap > maxGap) {
            segments.push({ start: curStart, end: curEnd, mass: curMass });
            curStart = -1;
            curEnd = -1;
            curMass = 0;
            gap = 0;
          }
        }
      }
      if (curStart !== -1) {
        segments.push({ start: curStart, end: curEnd, mass: curMass });
      }
      if (segments.length === 0) return null;

      const totalMass = segments.reduce((s, seg) => s + seg.mass, 0);
      const minUsefulMass = Math.max(8, totalMass * 0.008);
      const minUsefulSpan = Math.max(2, length * 0.015);

      const mainSegments = segments.filter(
        (seg) => seg.mass >= minUsefulMass || (seg.end - seg.start + 1) >= minUsefulSpan
      );
      const active = mainSegments.length > 0 ? mainSegments : segments;
      return [active[0].start, active[active.length - 1].end];
    };

    const spanX = findDenseSpan(colCounts, sw);
    const spanY = findDenseSpan(rowCounts, sh);
    if (!spanX || !spanY) {
      return FULL_BOUNDS;
    }

    const [minX, maxX] = spanX;
    const [minY, maxY] = spanY;

    const rawWidthRatio = (maxX - minX + 1) / sw;
    const rawHeightRatio = (maxY - minY + 1) / sh;
    if (rawWidthRatio < 0.12 || rawHeightRatio < 0.12) {
      return FULL_BOUNDS;
    }

    const padMargin = 0.012;
    const left = Math.max(0, minX / sw - padMargin);
    const top = Math.max(0, minY / sh - padMargin);
    const right = Math.min(1, (maxX + 1) / sw + padMargin);
    const bottom = Math.min(1, (maxY + 1) / sh + padMargin);

    const result: PlanContentBounds = {
      left,
      top,
      width: Math.max(0.1, right - left),
      height: Math.max(0.1, bottom - top)
    };

    if (boundsCache.size >= 24) {
      const firstKey = boundsCache.keys().next().value;
      if (firstKey) boundsCache.delete(firstKey);
    }
    boundsCache.set(cacheKey, result);
    return result;
  } catch {
    return FULL_BOUNDS;
  }
}

/**
 * Calcula posición y tamaño exactos de la imagen del plano dentro de un marco,
 * escalando linealmente con planScale (80%..160%) sin tope en 1.0 y manteniendo
 * centrado el contenido arquitectónico real.
 */
export function computePlanLayoutInBox({
  boxX,
  boxY,
  boxW,
  boxH,
  padX,
  padY,
  imgW,
  imgH,
  planScale = 1.25,
  contentBounds,
  avoidBottomRight
}: {
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
  padX: number;
  padY: number;
  imgW: number;
  imgH: number;
  planScale?: number;
  contentBounds?: PlanContentBounds;
  avoidBottomRight?: { x: number; y: number };
}): PlanBoxLayout {
  const maxAvailableW = Math.max(10, boxW - padX * 2);
  const maxAvailableH = Math.max(10, boxH - padY * 2);
  const safeImgW = Math.max(1, imgW);
  const safeImgH = Math.max(1, imgH);
  const bounds = contentBounds || FULL_BOUNDS;

  const contentW = Math.max(1, safeImgW * bounds.width);
  const contentH = Math.max(1, safeImgH * bounds.height);

  const fitScale = Math.min(maxAvailableW / contentW, maxAvailableH / contentH);
  const scaleMultiplier = typeof planScale === 'number' && Number.isFinite(planScale) ? planScale : 1.0;
  // Escalado proporcional estrictamente contenido dentro del área segura (nunca sobrepasa 1.00):
  // 80% -> 0.56 | 100% ("Normal") -> 0.67 | 115% -> 0.75 | 125% -> 0.81 | 130% -> 0.84 | 150% -> 0.95 | 160% -> 1.00
  const clampedScale = Math.max(0.6, Math.min(1.6, scaleMultiplier));
  const factor = Math.max(0.45, Math.min(1.0, 0.56 + (clampedScale - 0.8) * (0.44 / 0.8)));
  let appliedScale = fitScale * factor;

  const boxCenterX = boxX + boxW / 2;
  const boxCenterY = boxY + boxH / 2;

  // Si la esquina inferior derecha del dibujo útil invadiría el sello energético A,
  // reducir suavemente alrededor del mismo centro para mantener centrado exacto sin solape.
  if (avoidBottomRight) {
    const halfContentW = (contentW * appliedScale) / 2;
    const halfContentH = (contentH * appliedScale) / 2;
    if (
      boxCenterX + halfContentW > avoidBottomRight.x &&
      boxCenterY + halfContentH > avoidBottomRight.y &&
      halfContentW > 0 &&
      halfContentH > 0
    ) {
      const kX = (avoidBottomRight.x - boxCenterX) / halfContentW;
      const kY = (avoidBottomRight.y - boxCenterY) / halfContentH;
      const safeK = Math.max(0.4, Math.min(1, Math.max(kX, kY)));
      if (safeK < 1) {
        appliedScale *= safeK;
      }
    }
  }

  const drawW = safeImgW * appliedScale;
  const drawH = safeImgH * appliedScale;

  const contentCenterInDrawX = (bounds.left + bounds.width / 2) * drawW;
  const contentCenterInDrawY = (bounds.top + bounds.height / 2) * drawH;

  const drawX = boxCenterX - contentCenterInDrawX;
  const drawY = boxCenterY - contentCenterInDrawY;

  const centeredDrawX = boxX + (boxW - drawW) / 2;
  const centeredDrawY = boxY + (boxH - drawH) / 2;

  return {
    drawX,
    drawY,
    drawW,
    drawH,
    offsetX: drawX - centeredDrawX,
    offsetY: drawY - centeredDrawY
  };
}

/**
 * Si la imagen escalada sobresale del marco (p. ej. 150%–160% o al recortar márgenes blancos),
 * genera la subregión visible para jsPDF evitando que invada el sidebar o el pie legal.
 */
export function getClippedPlanDataUrlForPdf({
  img,
  fallbackSrc,
  drawX,
  drawY,
  drawW,
  drawH,
  boxX,
  boxY,
  boxW,
  boxH
}: {
  img: HTMLImageElement;
  fallbackSrc: string;
  drawX: number;
  drawY: number;
  drawW: number;
  drawH: number;
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
}): { src: string; x: number; y: number; w: number; h: number; isPng: boolean } | null {
  const defaultIsPng = fallbackSrc.startsWith('data:image/png') || !fallbackSrc.startsWith('data:image/jpeg');
  const eps = 0.05;
  if (
    drawX >= boxX - eps &&
    drawY >= boxY - eps &&
    drawX + drawW <= boxX + boxW + eps &&
    drawY + drawH <= boxY + boxH + eps
  ) {
    return {
      src: fallbackSrc,
      x: drawX,
      y: drawY,
      w: drawW,
      h: drawH,
      isPng: defaultIsPng
    };
  }

  const clipLeft = Math.max(drawX, boxX);
  const clipTop = Math.max(drawY, boxY);
  const clipRight = Math.min(drawX + drawW, boxX + boxW);
  const clipBottom = Math.min(drawY + drawH, boxY + boxH);
  const clipW = clipRight - clipLeft;
  const clipH = clipBottom - clipTop;

  if (clipW <= 0.5 || clipH <= 0.5) return null;

  const imgW = img.naturalWidth || img.width || 1920;
  const imgH = img.naturalHeight || img.height || 1080;

  const sx = Math.max(0, ((clipLeft - drawX) / drawW) * imgW);
  const sy = Math.max(0, ((clipTop - drawY) / drawH) * imgH);
  const sw = Math.min(imgW - sx, (clipW / drawW) * imgW);
  const sh = Math.min(imgH - sy, (clipH / drawH) * imgH);

  if (sw <= 1 || sh <= 1) return null;

  try {
    const maxCanvasSide = 3200;
    const scaleDown = Math.min(1, maxCanvasSide / Math.max(sw, sh));
    const outW = Math.max(1, Math.round(sw * scaleDown));
    const outH = Math.max(1, Math.round(sh * scaleDown));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { src: fallbackSrc, x: drawX, y: drawY, w: drawW, h: drawH, isPng: defaultIsPng };
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
    const croppedSrc = canvas.toDataURL('image/png');
    canvas.width = 0;
    canvas.height = 0;

    return {
      src: croppedSrc,
      x: clipLeft,
      y: clipTop,
      w: clipW,
      h: clipH,
      isPng: true
    };
  } catch {
    return {
      src: fallbackSrc,
      x: drawX,
      y: drawY,
      w: drawW,
      h: drawH,
      isPng: defaultIsPng
    };
  }
}
