/**
 * downloadHelper.ts
 * Utilidades seguras de descarga para Flow SDK y navegadores estándar.
 */

import { jsPDF } from 'jspdf';
import { sortRoomMarkers, categorizeRoomsForSchedule } from './roomSorter';
import { autoTrimWhitespace } from './planCropper';
import { DEFAULT_PROMOTION_LOGO, DEFAULT_PROMOTION_LOGO_NAVY } from './defaultPromotionLogo';
import { DEFAULT_AGENCY_LOGO, DEFAULT_AGENCY_LOGO_WHITE } from './defaultAgencyLogo';
import { DEFAULT_PROMUEVE_LOGO } from './defaultPromueveLogo';
import { DEFAULT_BUILDING_SKETCH } from './defaultBuildingSketch';
import { DEFAULT_ENERGY_RATING_LOGO } from './defaultEnergyRatingLogo';
import { POPPINS_REGULAR_BASE64, POPPINS_BOLD_BASE64 } from './poppinsFonts';
import { drawNavySidebarBrochureCanvas } from './navySidebarBrochure';
import { exportNavySidebarBrochurePDF } from './navySidebarPdf';
import { measurePlanContentBounds, computePlanLayoutInBox, getClippedPlanDataUrlForPdf } from './planLayoutHelper';
import { BrochureTemplate } from '../types';

function sanitizeFilename(filename: string): string {
  // Mantener solo caracteres alfanuméricos, guiones y puntos
  return filename
    .replace(/[^\w.-]/g, '_')
    .replace(/_+/g, '_')
    .toLowerCase();
}

export function cleanBase64Data(base64: string): { cleanBase64: string; mimeType: string } {
  let cleanBase64 = base64.trim();
  let mimeType = 'image/png';

  // Si incluye encabezado data:mime;base64,...
  const match = cleanBase64.match(/^data:([^;]+);base64,(.+)$/);
  if (match) {
    mimeType = match[1];
    cleanBase64 = match[2];
  }

  // Eliminar posibles saltos de línea o retornos de carro
  cleanBase64 = cleanBase64.replace(/[\r\n]+/g, '');

  return { cleanBase64, mimeType };
}

export async function safeDownloadFile({
  base64,
  mimeType,
  filename
}: {
  base64: string;
  mimeType?: string;
  filename: string;
}): Promise<boolean> {
  const sanitizedName = sanitizeFilename(filename);
  const { cleanBase64, mimeType: detectedMime } = cleanBase64Data(base64);
  const finalMime = mimeType || detectedMime;

  // 1. Intentar descargar a través de Flow SDK si está disponible
  const flowSdk = (window as any).Flow;
  if (flowSdk && typeof flowSdk.download === 'function') {
    try {
      await flowSdk.download({
        base64: cleanBase64,
        mimeType: finalMime,
        filename: sanitizedName
      });
      return true;
    } catch (err) {
      console.warn('Flow.download error, usando fallback del navegador:', err);
    }
  }

  // 2. Fallback estándar para navegador local (Blob + <a>)
  try {
    const byteCharacters = atob(cleanBase64);
    const byteNumbers = new Array(byteCharacters.length);
    for (let i = 0; i < byteCharacters.length; i++) {
      byteNumbers[i] = byteCharacters.charCodeAt(i);
    }
    const byteArray = new Uint8Array(byteNumbers);
    const blob = new Blob([byteArray], { type: finalMime });
    const url = URL.createObjectURL(blob);

    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = sanitizedName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    return true;
  } catch (error) {
    console.error('Error al descargar archivo:', error);
    return false;
  }
}

export async function downloadJsonConfig(data: any, filename = 'plano-3d-preset.json'): Promise<boolean> {
  const jsonString = JSON.stringify(data, null, 2);
  const base64 = btoa(unescape(encodeURIComponent(jsonString)));
  return safeDownloadFile({
    base64,
    mimeType: 'application/json',
    filename
  });
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  let clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    clean = clean.split('').map((c) => c + c).join('');
  }
  const num = parseInt(clean, 16);
  if (isNaN(num) || clean.length !== 6) {
    return { r: 15, g: 44, b: 89 };
  }
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255
  };
}

function getContrastColor(hex: string): '#FFFFFF' | '#18181B' {
  const { r, g, b } = hexToRgb(hex);
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 155 ? '#18181B' : '#FFFFFF';
}


function drawCanvasRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  if (w < 2 * r) r = w / 2;
  if (h < 2 * r) r = h / 2;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function parseUnitFloorAndLetter(unitId?: string): string {
  if (!unitId) return 'PLANTA 1ª · LETRA A';
  const clean = unitId.replace(/\s*\([^)]*\)/g, '').trim();
  const match = clean.match(/(?:(?:portal\s*\d+)?\s*[·\-\s]\s*)?(\d+)[ºª\s]*\s*([a-zA-Z])\b/i);
  if (match) {
    return `PLANTA ${match[1]}ª · LETRA ${match[2].toUpperCase()}`;
  }
  const plantaMatch = clean.match(/planta\s*([^\s·\-]+)/i);
  const letraMatch = clean.match(/letra\s*([a-zA-Z])/i);
  if (plantaMatch || letraMatch) {
    return `PLANTA ${plantaMatch ? plantaMatch[1] : '1ª'} · LETRA ${letraMatch ? letraMatch[1].toUpperCase() : 'A'}`;
  }
  return clean.toUpperCase();
}

export function countRoomTypes(markers: Array<{ id: string; name: string; category?: string; isExterior?: boolean }>) {
  let bed = 0;
  let bath = 0;
  let terr = 0;

  (markers || []).forEach((m) => {
    const name = (m.name || '').toLowerCase();
    const cat = (m.category || '').toLowerCase();
    if (
      cat === 'dormitorio' ||
      name.includes('dormitorio') ||
      name.includes('habitación') ||
      name.includes('habitacion') ||
      name.includes('bedroom')
    ) {
      bed++;
    } else if (
      cat === 'baño' ||
      name.includes('baño') ||
      name.includes('bano') ||
      name.includes('aseo') ||
      name.includes('bath')
    ) {
      bath++;
    } else if (
      cat === 'exterior' ||
      m.isExterior ||
      name.includes('terraza') ||
      name.includes('balcón') ||
      name.includes('balcon') ||
      name.includes('porche') ||
      name.includes('tendedero') ||
      name.includes('patio')
    ) {
      terr++;
    }
  });

  return {
    bedroomsCount: bed || 2,
    bathroomsCount: bath || 2,
    terracesCount: terr || 2
  };
}

export async function generateBrochureCanvas({
  imageSrc,
  projectTitle,
  markers,
  markerBadgeColor = '#0F2338',
  promotionLogo = DEFAULT_PROMOTION_LOGO,
  promotorLogo = DEFAULT_PROMUEVE_LOGO,
  agencyLogo = DEFAULT_AGENCY_LOGO,
  agencyPhone = '983 34 21 32',
  unitIdentifier = 'PORTAL 9 · LETRA A',
  orientation,
  locationPlanSrc,
  customTotalUsefulArea,
  planScale = 1.25,
  brochureTemplate = 'lubens_navy_sidebar',
  width = 3508,
  height = 2480
}: {
  imageSrc: string;
  projectTitle: string;
  markers: Array<{ id: string; name: string; areaSqMeters?: number; x?: number; y?: number; category?: string; isExterior?: boolean }>;
  markerBadgeColor?: string;
  promotionLogo?: string | null;
  promotorLogo?: string | null;
  agencyLogo?: string | null;
  agencyPhone?: string | null;
  unitIdentifier?: string;
  orientation?: string | null;
  locationPlanSrc?: string | null;
  customTotalUsefulArea?: number;
  planScale?: number;
  brochureTemplate?: BrochureTemplate;
  width?: number;
  height?: number;
}): Promise<HTMLCanvasElement | null> {
  const effectiveImageSrc = imageSrc;
  const effectiveMarkers = markers || [];

  

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = async () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }

        if (brochureTemplate === 'lubens_navy_sidebar') {
          const loadImg = (src: string) =>
            new Promise<HTMLImageElement | null>((resLogo) => {
              const logoEl = new Image();
              logoEl.crossOrigin = 'anonymous';
              logoEl.onload = () => resLogo(logoEl);
              logoEl.onerror = () => resLogo(null);
              logoEl.src = src;
            });
          if (document.fonts && typeof document.fonts.load === 'function') {
            try {
              await Promise.all([
                document.fonts.load('500 26px "Manrope"'),
                document.fonts.load('600 31px "Manrope"'),
                document.fonts.load('700 92px "Manrope"'),
                document.fonts.load('400 16px "Poppins"'),
                document.fonts.load('600 23px "Poppins"'),
                document.fonts.load('700 40px "Poppins"'),
                document.fonts.load('900 48px "Poppins"')
              ]);
            } catch {}
          }
          const [agencyLogoImg, promotionLogoImg, promueveLogoImg, buildingSketchImg, energyRatingLogoImg, locationPlanImg] = await Promise.all([
            loadImg(DEFAULT_AGENCY_LOGO_WHITE),
            loadImg(DEFAULT_PROMOTION_LOGO_NAVY),
            loadImg(DEFAULT_PROMUEVE_LOGO),
            loadImg(DEFAULT_BUILDING_SKETCH),
            loadImg(DEFAULT_ENERGY_RATING_LOGO),
            locationPlanSrc ? loadImg(locationPlanSrc) : Promise.resolve(null)
          ]);
          drawNavySidebarBrochureCanvas(ctx, width, height, img, {
            unitIdentifier,
            orientation,
            locationPlanImg,
            markers: effectiveMarkers,
            customTotalUsefulArea,
            promotionLogo,
            promotionLogoImg,
            promotorLogo,
            promueveLogoImg,
            buildingSketchImg,
            energyRatingLogoImg,
            agencyLogo,
            agencyLogoImg,
            agencyPhone,
            markerBadgeColor,
            planScale
          });
          resolve(canvas);
          return;
        }

        const scale = width / 1920;
        const schedule = categorizeRoomsForSchedule(effectiveMarkers as any, customTotalUsefulArea);
        const { bedroomsCount, bathroomsCount, terracesCount } = countRoomTypes(effectiveMarkers as any);
        const floorAndLetterText = parseUnitFloorAndLetter(unitIdentifier);
        const badgeColor = '#0F2338';

        // 1. Fondo blanco puro
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);

        // 2. Encabezado superior
        const marginX = 72 * scale;
        const headerY = 70 * scale;

        // Título del Identificador a la izquierda (ej. PORTAL 9 · LETRA A)
        const displayUnit = (unitIdentifier || 'PORTAL 9 · LETRA A').toUpperCase();
        ctx.fillStyle = '#0F172A';
        ctx.font = '800 ' + Math.round(44 * scale) + 'px "Poppins", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(displayUnit, marginX, headerY);

        // Logo de la Promoción a la derecha (LUBENS ARROYO)
        const effectivePromo = promotionLogo || DEFAULT_PROMOTION_LOGO;
        if (effectivePromo) {
          try {
            await new Promise<void>((resolveLogo) => {
              const logoImg = new Image();
              logoImg.crossOrigin = 'anonymous';
              logoImg.onload = () => {
                const logoAspect = logoImg.width / logoImg.height;
                const maxLogoH = 56 * scale;
                const maxLogoW = 320 * scale;
                let drawLogoH = maxLogoH;
                let drawLogoW = drawLogoH * logoAspect;
                if (drawLogoW > maxLogoW) {
                  drawLogoW = maxLogoW;
                  drawLogoH = drawLogoW / logoAspect;
                }
                const logoX = width - marginX - drawLogoW;
                const logoY = headerY - drawLogoH / 2;
                ctx.drawImage(logoImg, logoX, logoY, drawLogoW, drawLogoH);
                resolveLogo();
              };
              logoImg.onerror = () => resolveLogo();
              logoImg.src = effectivePromo;
            });
          } catch (e) {
            console.warn('Error dibujando logo en canvas:', e);
          }
        }

        // Línea divisoria completa bajo el encabezado
        const dividerY = 120 * scale;
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 1.2 * scale;
        ctx.beginPath();
        ctx.moveTo(marginX, dividerY);
        ctx.lineTo(width - marginX, dividerY);
        ctx.stroke();

        // 3. Distribución del cuerpo
        const bodyY = dividerY + 36 * scale;
        const footerAreaH = 140 * scale;
        const bodyH = height - bodyY - footerAreaH;

        const rightColW = 570 * scale;
        const colGap = 42 * scale;
        const leftColW = width - marginX * 2 - rightColW - colGap;
        const leftColX = marginX;
        const rightColX = leftColX + leftColW + colGap;

        // 3.1 Marco redondeado del plano
        const frameRadius = 14 * scale;
        ctx.fillStyle = '#FFFFFF';
        drawCanvasRoundedRect(ctx, leftColX, bodyY, leftColW, bodyH, frameRadius);
        ctx.fill();

        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 1.4 * scale;
        drawCanvasRoundedRect(ctx, leftColX, bodyY, leftColW, bodyH, frameRadius);
        ctx.stroke();

        // Imagen del plano amueblado dentro del marco (escalada según planScale y centrada al dibujo)
        const planPad = 28 * scale;
        const contentBounds = measurePlanContentBounds(img);
        const { drawX, drawY, drawW, drawH } = computePlanLayoutInBox({
          boxX: leftColX,
          boxY: bodyY,
          boxW: leftColW,
          boxH: bodyH,
          padX: planPad,
          padY: planPad,
          imgW: img.naturalWidth || img.width,
          imgH: img.naturalHeight || img.height,
          planScale,
          contentBounds
        });

        ctx.save();
        drawCanvasRoundedRect(ctx, leftColX, bodyY, leftColW, bodyH, frameRadius);
        ctx.clip();
        ctx.drawImage(img, drawX, drawY, drawW, drawH);

        // Marcadores circulares azules numerados sobre el plano
        if (markers && markers.length > 0) {
          const circleRadius = 16 * scale;
          markers.forEach((m, idx) => {
            if (typeof m.x === 'number' && typeof m.y === 'number') {
              const markerX = drawX + (m.x / 100) * drawW;
              const markerY = drawY + (m.y / 100) * drawH;

              // Círculo azul vibrante
              ctx.beginPath();
              ctx.arc(markerX, markerY, circleRadius, 0, Math.PI * 2);
              ctx.fillStyle = badgeColor;
              ctx.fill();

              // Número blanco correlativo
              ctx.fillStyle = '#FFFFFF';
              ctx.font = '700 ' + Math.round(15 * scale) + 'px "Poppins", sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(String(idx + 1), markerX, markerY);
            }
          });
        }
        ctx.restore();

        // 3.2 Columna Derecha (Resumen, Tabla y Totales)
        let curY = bodyY;

        // Contadores superiores: 3 Dormitorios | 2 Baños | 1 Terraza
        const statBoxW = (rightColW - 2) / 3;
        const stats = [
          { value: bedroomsCount || 3, label: 'Dormitorios' },
          { value: bathroomsCount || 2, label: 'Baños' },
          { value: terracesCount || 1, label: 'Terraza' }
        ];

        stats.forEach((st, i) => {
          const boxX = rightColX + i * statBoxW;
          ctx.fillStyle = '#0F172A';
          ctx.font = '800 ' + Math.round(36 * scale) + 'px "Poppins", sans-serif';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText(String(st.value), boxX + 8 * scale, curY);

          ctx.fillStyle = '#64748B';
          ctx.font = '400 ' + Math.round(13 * scale) + 'px "Poppins", sans-serif';
          ctx.fillText(st.label, boxX + 8 * scale, curY + 44 * scale);

          if (i < 2) {
            ctx.strokeStyle = '#E2E8F0';
            ctx.lineWidth = 1 * scale;
            ctx.beginPath();
            ctx.moveTo(boxX + statBoxW, curY + 4 * scale);
            ctx.lineTo(boxX + statBoxW, curY + 62 * scale);
            ctx.stroke();
          }
        });

        curY += 76 * scale;

        // Línea divisoria bajo contadores
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1 * scale;
        ctx.beginPath();
        ctx.moveTo(rightColX, curY);
        ctx.lineTo(rightColX + rightColW, curY);
        ctx.stroke();

        curY += 16 * scale;

        // Tabla de Estancias
        const allRooms = [];
        if (schedule.interiorRooms && schedule.interiorRooms.length > 0) {
          allRooms.push(...schedule.interiorRooms);
        }
        if (schedule.exteriorRooms && schedule.exteriorRooms.length > 0) {
          allRooms.push(...schedule.exteriorRooms);
        }

        const effectiveRooms = allRooms.length > 0 ? allRooms : [
          { id: '1', name: 'Salón · Comedor · Cocina', areaSqMeters: 30.80 },
          { id: '2', name: 'Dormitorio principal', areaSqMeters: 12.79 },
          { id: '3', name: 'Dormitorio 2', areaSqMeters: 10.30 },
          { id: '4', name: 'Dormitorio 3', areaSqMeters: 10.74 },
          { id: '5', name: 'Baño principal', areaSqMeters: 4.34 },
          { id: '6', name: 'Aseo', areaSqMeters: 3.59 },
          { id: '7', name: 'Pasillo · Distribuidor', areaSqMeters: 7.49 },
          { id: '8', name: 'Vestíbulo', areaSqMeters: 4.13 },
          { id: '9', name: 'Terraza', areaSqMeters: 10.70 }
        ];

        const rowHeight = 36 * scale;
        effectiveRooms.forEach((r, idx) => {
          const rowY = curY + idx * rowHeight;

          ctx.fillStyle = '#64748B';
          ctx.font = '500 ' + Math.round(12 * scale) + 'px "Poppins", sans-serif';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(idx + 1), rightColX + 4 * scale, rowY + rowHeight / 2);

          ctx.fillStyle = '#1E293B';
          ctx.font = '400 ' + Math.round(14 * scale) + 'px "Poppins", sans-serif';
          ctx.fillText(r.name, rightColX + 32 * scale, rowY + rowHeight / 2);

          const areaNum = r.areaSqMeters || 0;
          const areaStr = areaNum > 0 ? areaNum.toFixed(2).replace('.', ',') + ' m²' : '— m²';
          ctx.textAlign = 'right';
          ctx.fillStyle = '#334155';
          ctx.font = '400 ' + Math.round(14 * scale) + 'px "Poppins", sans-serif';
          ctx.fillText(areaStr, rightColX + rightColW - 4 * scale, rowY + rowHeight / 2);

          ctx.strokeStyle = '#F1F5F9';
          ctx.lineWidth = 1 * scale;
          ctx.beginPath();
          ctx.moveTo(rightColX, rowY + rowHeight);
          ctx.lineTo(rightColX + rightColW, rowY + rowHeight);
          ctx.stroke();
        });

        curY += effectiveRooms.length * rowHeight + 16 * scale;

        // Subtotal Superficie Útil Interior
        const interiorVal = schedule.interiorTotal > 0 ? schedule.interiorTotal : 84.18;
        ctx.fillStyle = '#475569';
        ctx.font = '400 ' + Math.round(14 * scale) + 'px "Poppins", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('Superficie útil interior', rightColX + 4 * scale, curY + 14 * scale);

        ctx.textAlign = 'right';
        ctx.fillText(interiorVal.toFixed(2).replace('.', ',') + ' m²', rightColX + rightColW - 4 * scale, curY + 14 * scale);

        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1 * scale;
        ctx.beginPath();
        ctx.moveTo(rightColX, curY + 32 * scale);
        ctx.lineTo(rightColX + rightColW, curY + 32 * scale);
        ctx.stroke();

        curY += 56 * scale;

        // Total Destacado: ÚTIL TOTAL   94,88 m²
        ctx.fillStyle = '#0F172A';
        ctx.font = '700 ' + Math.round(14 * scale) + 'px "Poppins", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('ÚTIL TOTAL', rightColX + 4 * scale, curY + 18 * scale);

        const grandVal = schedule.grandTotal > 0 ? schedule.grandTotal : 94.88;
        ctx.textAlign = 'right';
        ctx.font = '800 ' + Math.round(38 * scale) + 'px "Poppins", sans-serif';
        ctx.fillText(grandVal.toFixed(2).replace('.', ',') + ' m²', rightColX + rightColW - 4 * scale, curY + 18 * scale);

        // 4. Pie de página (Footer)
        const footerY = height - 90 * scale;

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#1E293B';
        ctx.font = '700 ' + Math.round(11 * scale) + 'px "Poppins", sans-serif';
        ctx.fillText(floorAndLetterText + ' — PLANO ORIENTATIVO, SIN ESCALA', marginX, footerY);

        ctx.fillStyle = '#64748B';
        ctx.font = '400 ' + Math.round(10 * scale) + 'px "Poppins", sans-serif';
        ctx.fillText(
          'Documento comercial no vinculante. Las superficies corresponden a superficie útil interior estimada y pueden variar durante la ejecución de obra.',
          marginX,
          footerY + 18 * scale
        );

        // Derecha: COMERCIALIZA y PROMUEVE
        const footerRightBlockW = 420 * scale;
        const footerRightX = width - marginX - footerRightBlockW;

        const comX = footerRightX;
        ctx.fillStyle = '#64748B';
        ctx.font = '600 ' + Math.round(10 * scale) + 'px "Poppins", sans-serif';
        ctx.fillText('COMERCIALIZA', comX, footerY - 14 * scale);

        const effectiveAgency = agencyLogo || DEFAULT_AGENCY_LOGO;
        if (effectiveAgency) {
          try {
            await new Promise<void>((resolveAg) => {
              const aImg = new Image();
              aImg.crossOrigin = 'anonymous';
              aImg.onload = () => {
                const maxH = 22 * scale;
                const asp = aImg.width / aImg.height;
                const w = maxH * asp;
                ctx.drawImage(aImg, comX, footerY + 2 * scale, w, maxH);
                resolveAg();
              };
              aImg.onerror = () => resolveAg();
              aImg.src = effectiveAgency;
            });
          } catch (e) {}
        }

        ctx.fillStyle = '#B91C1C';
        ctx.font = '700 ' + Math.round(15 * scale) + 'px "Poppins", sans-serif';
        ctx.fillText(agencyPhone || '983 34 21 32', comX + 110 * scale, footerY + 18 * scale);

        const promX = comX + 260 * scale;
        ctx.fillStyle = '#64748B';
        ctx.font = '600 ' + Math.round(10 * scale) + 'px "Poppins", sans-serif';
        ctx.fillText('PROMUEVE', promX, footerY - 14 * scale);

        const effectivePromotor = promotorLogo || DEFAULT_PROMUEVE_LOGO;
        if (effectivePromotor) {
          try {
            await new Promise<void>((resolveProm) => {
              const pImg = new Image();
              pImg.crossOrigin = 'anonymous';
              pImg.onload = () => {
                const maxH = 22 * scale;
                const asp = pImg.width / pImg.height;
                const w = maxH * asp;
                ctx.drawImage(pImg, promX, footerY + 2 * scale, w, maxH);
                resolveProm();
              };
              pImg.onerror = () => resolveProm();
              pImg.src = effectivePromotor;
            });
          } catch (e) {}
        }

        resolve(canvas);
      } catch (e) {
        console.error('Error generando canvas de ficha:', e);
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = effectiveImageSrc;
  });
}

export async function exportCommercialBrochureImage({
  imageSrc,
  projectTitle,
  markers,
  markerBadgeColor,
  promotionLogo = DEFAULT_PROMOTION_LOGO,
  promotorLogo = DEFAULT_PROMUEVE_LOGO,
  agencyLogo = DEFAULT_AGENCY_LOGO,
  agencyPhone = '983 34 21 32',
  unitIdentifier = 'PORTAL 9 · LETRA A',
  orientation,
  locationPlanSrc,
  customTotalUsefulArea,
  planScale = 1.25,
  brochureTemplate = 'lubens_navy_sidebar',
  filename = 'ficha_comercial_arquitectura.png'
}: {
  brochureTemplate?: BrochureTemplate;
  imageSrc: string;
  projectTitle: string;
  markers: Array<{ id: string; name: string; areaSqMeters?: number }>;
  markerBadgeColor?: string;
  promotionLogo?: string | null;
  promotorLogo?: string | null;
  agencyLogo?: string | null;
  agencyPhone?: string | null;
  unitIdentifier?: string;
  orientation?: string | null;
  locationPlanSrc?: string | null;
  customTotalUsefulArea?: number;
  planScale?: number;
  filename?: string;
}): Promise<boolean> {
  const canvas = await generateBrochureCanvas({
    imageSrc,
    projectTitle,
    markers,
    markerBadgeColor,
    promotionLogo,
    promotorLogo,
    agencyLogo,
    agencyPhone,
    unitIdentifier,
    orientation,
    locationPlanSrc,
    customTotalUsefulArea,
    planScale,
    brochureTemplate,
    width: 3508,
    height: 2480
  });

  if (!canvas) return false;

  const dataUrl = canvas.toDataURL('image/png');
  // Liberar memoria del canvas offscreen inmediatamente
  canvas.width = 0;
  canvas.height = 0;
  const { cleanBase64 } = cleanBase64Data(dataUrl);
  return safeDownloadFile({
    base64: cleanBase64,
    mimeType: 'image/png',
    filename
  });
}

export async function exportCommercialBrochurePDF({
  imageSrc,
  projectTitle,
  markers,
  markerBadgeColor = '#0F2338',
  promotionLogo = DEFAULT_PROMOTION_LOGO,
  promotorLogo = DEFAULT_PROMUEVE_LOGO,
  agencyLogo = DEFAULT_AGENCY_LOGO,
  agencyPhone = '983 34 21 32',
  unitIdentifier = 'PORTAL 9 · LETRA A',
  orientation,
  locationPlanSrc,
  customTotalUsefulArea,
  planScale = 1.25,
  brochureTemplate = 'lubens_navy_sidebar',
  filename = 'ficha_comercial_vectorial.pdf'
}: {
  brochureTemplate?: BrochureTemplate;
  imageSrc: string;
  projectTitle: string;
  markers: Array<{ id: string; name: string; areaSqMeters?: number; x?: number; y?: number; category?: string; isExterior?: boolean }>;
  markerBadgeColor?: string;
  promotionLogo?: string | null;
  promotorLogo?: string | null;
  agencyLogo?: string | null;
  agencyPhone?: string | null;
  unitIdentifier?: string;
  orientation?: string | null;
  locationPlanSrc?: string | null;
  customTotalUsefulArea?: number;
  planScale?: number;
  filename?: string;
}): Promise<boolean> {
  if (brochureTemplate === 'lubens_navy_sidebar') {
    return exportNavySidebarBrochurePDF({
      imageSrc,
      unitIdentifier,
      orientation,
      locationPlanSrc,
      markers,
      customTotalUsefulArea,
      planScale,
      agencyPhone,
      filename
    });
  }

  const effectiveImageSrc = imageSrc;
  const effectiveMarkers = markers || [];

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const schedule = categorizeRoomsForSchedule(effectiveMarkers as any, customTotalUsefulArea);
        const { bedroomsCount, bathroomsCount, terracesCount } = countRoomTypes(effectiveMarkers as any);
        const floorAndLetterText = parseUnitFloorAndLetter(unitIdentifier);
        const badgeRgb = hexToRgb('#0F2338');

        const doc = new jsPDF({
          orientation: 'landscape',
          unit: 'mm',
          format: 'a4',
          compress: true
        });

        try {
          doc.addFileToVFS('Poppins-Regular.ttf', POPPINS_REGULAR_BASE64);
          doc.addFont('Poppins-Regular.ttf', 'Poppins', 'normal');
          doc.addFileToVFS('Poppins-Bold.ttf', POPPINS_BOLD_BASE64);
          doc.addFont('Poppins-Bold.ttf', 'Poppins', 'bold');
        } catch (fontErr) {
          console.warn('Error registrando fuente Poppins en jsPDF:', fontErr);
        }

        const fontMain = 'Poppins';
        const pageWidth = 297;
        const pageHeight = 210;
        const marginX = 14;

        doc.setFillColor(255, 255, 255);
        doc.rect(0, 0, pageWidth, pageHeight, 'F');

        const headerY = 16;
        const displayUnit = (unitIdentifier || 'PORTAL 9 · LETRA A').toUpperCase();
        doc.setFont(fontMain, 'bold');
        doc.setFontSize(18);
        doc.setTextColor(15, 23, 42);
        doc.text(displayUnit, marginX, headerY);

        const effectiveLogo = promotionLogo || DEFAULT_PROMOTION_LOGO;
        if (effectiveLogo) {
          try {
            const logoMaxH = 9;
            const logoMaxW = 38;
            const logoAspect = 881 / 232;
            let drawLogoW = logoMaxH * logoAspect;
            let drawLogoH = logoMaxH;
            if (drawLogoW > logoMaxW) {
              drawLogoW = logoMaxW;
              drawLogoH = drawLogoW / logoAspect;
            }
            const promoLogoX = pageWidth - marginX - drawLogoW;
            const logoY = headerY - drawLogoH + 1.5;
            const isPngLogo = effectiveLogo.startsWith('data:image/png') || !effectiveLogo.startsWith('data:image/jpeg');
            doc.addImage(effectiveLogo, isPngLogo ? 'PNG' : 'JPEG', promoLogoX, logoY, drawLogoW, drawLogoH, undefined, 'SLOW');
          } catch (logoErr) {
            console.warn('Error insertando logo en PDF:', logoErr);
          }
        }

        const dividerY = headerY + 4;
        doc.setDrawColor(15, 23, 42);
        doc.setLineWidth(0.35);
        doc.line(marginX, dividerY, pageWidth - marginX, dividerY);

        const bodyY = dividerY + 6;
        const footerAreaH = 18;
        const contentH = pageHeight - bodyY - footerAreaH;

        const rightColW = 86;
        const colGap = 8;
        const leftColW = pageWidth - marginX * 2 - rightColW - colGap;
        const leftColX = marginX;
        const rightColX = leftColX + leftColW + colGap;

        doc.setFillColor(255, 255, 255);
        doc.roundedRect(leftColX, bodyY, leftColW, contentH, 2.5, 2.5, 'F');
        doc.setDrawColor(100, 116, 139);
        doc.setLineWidth(0.3);
        doc.roundedRect(leftColX, bodyY, leftColW, contentH, 2.5, 2.5, 'S');

        const planPad = 5;
        const imgNaturalW = img.naturalWidth || img.width || 1920;
        const imgNaturalH = img.naturalHeight || img.height || 1080;
        const contentBounds = measurePlanContentBounds(img);
        const {
          drawX: imgX,
          drawY: imgY,
          drawW: imgW,
          drawH: imgH
        } = computePlanLayoutInBox({
          boxX: leftColX,
          boxY: bodyY,
          boxW: leftColW,
          boxH: contentH,
          padX: planPad,
          padY: planPad,
          imgW: imgNaturalW,
          imgH: imgNaturalH,
          planScale,
          contentBounds
        });

        const pdfPlanImg = getClippedPlanDataUrlForPdf({
          img,
          fallbackSrc: effectiveImageSrc,
          drawX: imgX,
          drawY: imgY,
          drawW: imgW,
          drawH: imgH,
          boxX: leftColX,
          boxY: bodyY,
          boxW: leftColW,
          boxH: contentH
        });
        if (pdfPlanImg) {
          doc.addImage(
            pdfPlanImg.src,
            pdfPlanImg.isPng ? 'PNG' : 'JPEG',
            pdfPlanImg.x,
            pdfPlanImg.y,
            pdfPlanImg.w,
            pdfPlanImg.h,
            undefined,
            'SLOW'
          );
        }

        if (markers && markers.length > 0) {
          const circleRadius = 2.6;
          markers.forEach((m, idx) => {
            if (typeof m.x === 'number' && typeof m.y === 'number') {
              const markerX = imgX + (m.x / 100) * imgW;
              const markerY = imgY + (m.y / 100) * imgH;
              if (
                markerX < leftColX ||
                markerX > leftColX + leftColW ||
                markerY < bodyY ||
                markerY > bodyY + contentH
              ) {
                return;
              }

              doc.setFillColor(badgeRgb.r, badgeRgb.g, badgeRgb.b);
              doc.circle(markerX, markerY, circleRadius, 'F');

              doc.setFont(fontMain, 'bold');
              doc.setFontSize(6.5);
              doc.setTextColor(255, 255, 255);
              doc.text(String(idx + 1), markerX, markerY + 0.9, { align: 'center' });
            }
          });
        }

        let curY = bodyY;
        const statBoxW = rightColW / 3;
        const stats = [
          { value: bedroomsCount || 3, label: 'Dormitorios' },
          { value: bathroomsCount || 2, label: 'Baños' },
          { value: terracesCount || 1, label: 'Terraza' }
        ];

        stats.forEach((st, i) => {
          const boxX = rightColX + i * statBoxW;
          doc.setFont(fontMain, 'bold');
          doc.setFontSize(16);
          doc.setTextColor(15, 23, 42);
          doc.text(String(st.value), boxX + 2, curY + 6);

          doc.setFont(fontMain, 'normal');
          doc.setFontSize(6.5);
          doc.setTextColor(100, 116, 139);
          doc.text(st.label, boxX + 2, curY + 10.5);

          if (i < 2) {
            doc.setDrawColor(226, 232, 240);
            doc.setLineWidth(0.2);
            doc.line(boxX + statBoxW - 1, curY + 1, boxX + statBoxW - 1, curY + 11);
          }
        });

        curY += 13.5;
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.25);
        doc.line(rightColX, curY, rightColX + rightColW, curY);

        curY += 3;
        const allRooms = [];
        if (schedule.interiorRooms && schedule.interiorRooms.length > 0) {
          allRooms.push(...schedule.interiorRooms);
        }
        if (schedule.exteriorRooms && schedule.exteriorRooms.length > 0) {
          allRooms.push(...schedule.exteriorRooms);
        }

        const effectiveRooms = allRooms.length > 0 ? allRooms : [
          { id: '1', name: 'Salón · Comedor · Cocina', areaSqMeters: 30.80 },
          { id: '2', name: 'Dormitorio principal', areaSqMeters: 12.79 },
          { id: '3', name: 'Dormitorio 2', areaSqMeters: 10.30 },
          { id: '4', name: 'Dormitorio 3', areaSqMeters: 10.74 },
          { id: '5', name: 'Baño principal', areaSqMeters: 4.34 },
          { id: '6', name: 'Aseo', areaSqMeters: 3.59 },
          { id: '7', name: 'Pasillo · Distribuidor', areaSqMeters: 7.49 },
          { id: '8', name: 'Vestíbulo', areaSqMeters: 4.13 },
          { id: '9', name: 'Terraza', areaSqMeters: 10.70 }
        ];

        const rowHeight = 6.2;
        effectiveRooms.forEach((r, idx) => {
          const rowY = curY + idx * rowHeight;

          doc.setFont(fontMain, 'normal');
          doc.setFontSize(6.5);
          doc.setTextColor(100, 116, 139);
          doc.text(String(idx + 1), rightColX + 1, rowY + 4.2);

          doc.setFont(fontMain, 'normal');
          doc.setFontSize(7.2);
          doc.setTextColor(30, 41, 59);
          doc.text(r.name, rightColX + 6.5, rowY + 4.2);

          const areaNum = r.areaSqMeters || 0;
          const areaStr = areaNum > 0 ? areaNum.toFixed(2).replace('.', ',') + ' m²' : '— m²';
          doc.setFont(fontMain, 'normal');
          doc.setFontSize(7.2);
          doc.setTextColor(51, 65, 85);
          doc.text(areaStr, rightColX + rightColW - 1, rowY + 4.2, { align: 'right' });

          doc.setDrawColor(241, 245, 249);
          doc.setLineWidth(0.15);
          doc.line(rightColX, rowY + rowHeight, rightColX + rightColW, rowY + rowHeight);
        });

        curY += effectiveRooms.length * rowHeight + 3;

        const interiorVal = schedule.interiorTotal > 0 ? schedule.interiorTotal : 84.18;
        doc.setFont(fontMain, 'normal');
        doc.setFontSize(7.2);
        doc.setTextColor(71, 85, 105);
        doc.text('Superficie útil interior', rightColX + 1, curY + 4.0);
        doc.text(interiorVal.toFixed(2).replace('.', ',') + ' m²', rightColX + rightColW - 1, curY + 4.0, { align: 'right' });

        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.25);
        doc.line(rightColX, curY + 6.5, rightColX + rightColW, curY + 6.5);

        curY += 10.5;

        doc.setFont(fontMain, 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(15, 23, 42);
        doc.text('ÚTIL TOTAL', rightColX + 1, curY + 6.0);

        const grandVal = schedule.grandTotal > 0 ? schedule.grandTotal : 94.88;
        doc.setFont(fontMain, 'bold');
        doc.setFontSize(18);
        doc.setTextColor(15, 23, 42);
        doc.text(grandVal.toFixed(2).replace('.', ',') + ' m²', rightColX + rightColW - 1, curY + 6.0, { align: 'right' });

        const footerY = pageHeight - 11;

        doc.setFont(fontMain, 'bold');
        doc.setFontSize(6.2);
        doc.setTextColor(30, 41, 59);
        doc.text(floorAndLetterText + ' — PLANO ORIENTATIVO, SIN ESCALA', marginX, footerY);

        doc.setFont(fontMain, 'normal');
        doc.setFontSize(5.5);
        doc.setTextColor(100, 116, 139);
        doc.text(
          'Documento comercial no vinculante. Las superficies corresponden a superficie útil interior estimada y pueden variar durante la ejecución de obra.',
          marginX,
          footerY + 3.8
        );

        const footerRightBlockW = 80;
        const footerRightX = pageWidth - marginX - footerRightBlockW;

        const comX = footerRightX;
        doc.setFont(fontMain, 'bold');
        doc.setFontSize(5.5);
        doc.setTextColor(100, 116, 139);
        doc.text('COMERCIALIZA', comX, footerY - 2.5);

        const effectiveAgency = agencyLogo || DEFAULT_AGENCY_LOGO;
        if (effectiveAgency) {
          try {
            const agProps = doc.getImageProperties(effectiveAgency);
            const agAspect = agProps.width / (agProps.height || 1);
            const maxAgH = 4.8;
            const agW = maxAgH * agAspect;
            const isPngAg = effectiveAgency.startsWith('data:image/png') || !effectiveAgency.startsWith('data:image/jpeg');
            doc.addImage(effectiveAgency, isPngAg ? 'PNG' : 'JPEG', comX, footerY - 0.5, agW, maxAgH, undefined, 'SLOW');
          } catch (e) {}
        }

        doc.setFont(fontMain, 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(185, 28, 28);
        doc.text(agencyPhone || '983 34 21 32', comX + 22, footerY + 3.5);

        const promX = comX + 50;
        doc.setFont(fontMain, 'bold');
        doc.setFontSize(5.5);
        doc.setTextColor(100, 116, 139);
        doc.text('PROMUEVE', promX, footerY - 2.5);

        const effectivePromotor = promotorLogo || DEFAULT_PROMUEVE_LOGO;
        if (effectivePromotor) {
          try {
            const promProps = doc.getImageProperties(effectivePromotor);
            const promAspect = promProps.width / (promProps.height || 1);
            const maxPromH = 4.8;
            const promW = maxPromH * promAspect;
            const isPngProm = effectivePromotor.startsWith('data:image/png') || !effectivePromotor.startsWith('data:image/jpeg');
            doc.addImage(effectivePromotor, isPngProm ? 'PNG' : 'JPEG', promX, footerY - 0.5, promW, maxPromH, undefined, 'SLOW');
          } catch (e) {}
        }

        const sanitizedName = sanitizeFilename(filename.toLowerCase().endsWith('.pdf') ? filename : filename + '.pdf');
        doc.save(sanitizedName);
        resolve(true);
      } catch (err) {
        console.error('Error al generar PDF vectorial:', err);
        resolve(false);
      }
    };
    img.onerror = () => resolve(false);
    img.src = effectiveImageSrc;
  });
}

async function exportPlanOnlyPDF({
  imageSrc,
  projectTitle = 'Plano',
  paperFormat = 'a4',
  markers = [],
  markerBadgeColor = '#0F2C59',
  promotionLogo = DEFAULT_PROMOTION_LOGO,
  agencyLogo = DEFAULT_AGENCY_LOGO,
  filename = 'plano_alta_resolucion.pdf'
}: {
  imageSrc: string;
  projectTitle?: string;
  paperFormat?: 'a4' | 'a3';
  markers?: Array<{ id: string; name: string; x?: number; y?: number; areaSqMeters?: number }>;
  markerBadgeColor?: string;
  promotionLogo?: string | null;
  agencyLogo?: string | null;
  filename?: string;
}): Promise<boolean> {
  const effectiveImageSrc = imageSrc;
  const effectiveMarkers = markers || [];

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const badgeRgb = hexToRgb(markerBadgeColor || '#0F2C59');
        const badgeTextColor = getContrastColor(markerBadgeColor || '#0F2C59');
        const textRgb = hexToRgb(badgeTextColor);

        const isLandscape = (img.naturalWidth || img.width) >= (img.naturalHeight || img.height);
        const format = paperFormat === 'a3' ? 'a3' : 'a4';

        const doc = new jsPDF({
          orientation: isLandscape ? 'landscape' : 'portrait',
          unit: 'mm',
          format,
          compress: true
        });

        // Dimensiones según formato
        const isA3 = format === 'a3';
        const pageWidth = isLandscape ? (isA3 ? 420 : 297) : (isA3 ? 297 : 210);
        const pageHeight = isLandscape ? (isA3 ? 297 : 210) : (isA3 ? 420 : 297);
        const margin = 10;

        // Fondo blanco
        doc.setFillColor(255, 255, 255);
        doc.rect(0, 0, pageWidth, pageHeight, 'F');

        // Encabezado técnico sutil
        const headerH = 14;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(isA3 ? 16 : 13);
        doc.setTextColor(15, 44, 89);
        doc.text((projectTitle || 'PLANO ARQUITECTÓNICO').toUpperCase(), margin, margin + 4);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(isA3 ? 9 : 7.5);
        doc.setTextColor(100, 116, 139);
        doc.text(`DOCUMENTO TÉCNICO ARQUITECTÓNICO • ESCALA COMPLETA • FORMATO ${format.toUpperCase()}`, margin, margin + 8.5);

        // 1. Logo de la promoción (LUBENS ARROYO)
        let promoLogoW = 0;
        let promoLogoX = pageWidth - margin;
        const effectiveLogo = promotionLogo || DEFAULT_PROMOTION_LOGO;
        if (effectiveLogo) {
          try {
            const logoMaxH = isA3 ? 9.5 : 7.5;
            const logoMaxW = isA3 ? 40 : 32;
            const logoAspect = 881 / 232;
            let drawLogoW = logoMaxH * logoAspect;
            let drawLogoH = logoMaxH;
            if (drawLogoW > logoMaxW) {
              drawLogoW = logoMaxW;
              drawLogoH = drawLogoW / logoAspect;
            }
            promoLogoW = drawLogoW;
            promoLogoX = pageWidth - margin - drawLogoW;
            const logoY = margin + (headerH - drawLogoH) / 2;
            const isPngLogo = effectiveLogo.startsWith('data:image/png') || !effectiveLogo.startsWith('data:image/jpeg');
            doc.addImage(effectiveLogo, isPngLogo ? 'PNG' : 'JPEG', promoLogoX, logoY, drawLogoW, drawLogoH, undefined, 'SLOW');
          } catch (logoErr) {
            console.warn('Error insertando logo en PDF de plano:', logoErr);
          }
        }

        // 2. Logo comercializadora con fondo blanco que pone: COMERCIALIZA
        const effectiveAgency = agencyLogo || DEFAULT_AGENCY_LOGO;
        if (effectiveAgency) {
          try {
            const boxW = isA3 ? 36 : 30;
            const boxH = isA3 ? 10.5 : 8.5;
            const agencyBoxX = (promoLogoW > 0 ? promoLogoX : (pageWidth - margin)) - boxW - (isA3 ? 4 : 3);
            const boxY = margin + (headerH - boxH) / 2;

            // Caja blanca sin borde
            doc.setFillColor(255, 255, 255);
            doc.roundedRect(agencyBoxX, boxY, boxW, boxH, 1, 1, 'F');

            // Rótulo COMERCIALIZA
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(isA3 ? 5 : 4.5);
            doc.setTextColor(153, 27, 27);
            doc.text('COMERCIALIZA', agencyBoxX + boxW / 2, boxY + (isA3 ? 2.5 : 2.1), { align: 'center' });

            // Logo Terravall
            const maxImgH = isA3 ? 5.8 : 4.8;
            const maxImgW = isA3 ? 30 : 25;
            const imgAspect = 376 / 100;
            let drawAgencyW = maxImgH * imgAspect;
            let drawAgencyH = maxImgH;
            if (drawAgencyW > maxImgW) {
              drawAgencyW = maxImgW;
              drawAgencyH = drawAgencyW / imgAspect;
            }
            const imgX = agencyBoxX + (boxW - drawAgencyW) / 2;
            const imgY = boxY + (isA3 ? 3.1 : 2.6);
            const isPng = effectiveAgency.startsWith('data:image/png') || !effectiveAgency.startsWith('data:image/jpeg');
            doc.addImage(effectiveAgency, isPng ? 'PNG' : 'JPEG', imgX, imgY, drawAgencyW, drawAgencyH, undefined, 'SLOW');
          } catch (agencyErr) {
            console.warn('Error insertando logo comercializadora:', agencyErr);
          }
        }

        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.4);
        doc.line(margin, margin + 11, pageWidth - margin, margin + 11);

        // Área disponible para el plano
        const availableW = pageWidth - margin * 2;
        const availableH = pageHeight - margin * 2 - headerH - 6;

        const imgNaturalW = img.naturalWidth || img.width || 1920;
        const imgNaturalH = img.naturalHeight || img.height || 1080;
        const imgAspect = imgNaturalW / imgNaturalH;

        let drawW = availableW;
        let drawH = drawW / imgAspect;
        if (drawH > availableH) {
          drawH = availableH;
          drawW = drawH * imgAspect;
        }

        const drawX = margin + (availableW - drawW) / 2;
        const drawY = margin + headerH + (availableH - drawH) / 2;

        const isPng = effectiveImageSrc.startsWith('data:image/png') || !effectiveImageSrc.startsWith('data:image/jpeg');
        const imgFormat = isPng ? 'PNG' : 'JPEG';

        // Inserción directa en máxima resolución sin pérdida
        doc.addImage(effectiveImageSrc, imgFormat, drawX, drawY, drawW, drawH, undefined, 'SLOW');

        const sortedMarkers = effectiveMarkers || [];

        // Señalizar cada estancia en el plano con el color de badge personalizado
        if (sortedMarkers && sortedMarkers.length > 0) {
          const circleRadius = isA3 ? 4.2 : 3.2; // mm
          sortedMarkers.forEach((m: any, idx: number) => {
            if (typeof m.x === 'number' && typeof m.y === 'number') {
              const markerX = drawX + (m.x / 100) * drawW;
              const markerY = drawY + (m.y / 100) * drawH;

              // Anillo exterior blanco
              doc.setFillColor(255, 255, 255);
              doc.circle(markerX, markerY, circleRadius + 0.45, 'F');

              // Círculo personalizado
              doc.setFillColor(badgeRgb.r, badgeRgb.g, badgeRgb.b);
              doc.circle(markerX, markerY, circleRadius, 'F');

              // Número con contraste adecuado
              doc.setFont('helvetica', 'bold');
              doc.setFontSize(isA3 ? 10 : 8);
              doc.setTextColor(textRgb.r, textRgb.g, textRgb.b);
              doc.text(String(idx + 1), markerX, markerY + (isA3 ? 1.2 : 0.9), { align: 'center' });
            }
          });
        }

        // Pie de plano
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(148, 163, 184);
        doc.text('Plano arquitectónico de alta resolución', margin, pageHeight - 4.5);

        const sanitizedName = sanitizeFilename(filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`);
        doc.save(sanitizedName);
        resolve(true);
      } catch (err) {
        console.error('Error al exportar plano en PDF:', err);
        resolve(false);
      }
    };
    img.onerror = () => resolve(false);
    img.src = effectiveImageSrc;
  });
}





export interface BatchRenderImageItem {
  filename: string;
  portal?: string;
  unitIdentifier?: string;
  base64: string;
  mimeType: string;
}

export async function exportBatchFurnishedZip(
  items: BatchRenderImageItem[],
  zipFilename = 'planos_amueblados_lote.zip'
): Promise<boolean> {
  if (!items || items.length === 0) return false;

  try {
    const JSZip = (await import('jszip')).default;
    const zip = new JSZip();
    const usedNames = new Set<string>();

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const { cleanBase64 } = cleanBase64Data(item.base64);
      const ext = item.mimeType === 'image/jpeg' ? 'jpg' : 'png';
      const prefix = String(i + 1).padStart(2, '0');
      const portalSlug = item.portal ? `${item.portal.replace(/[^\w.-]/g, '_').toLowerCase()}_` : '';
      const unitSlug = item.unitIdentifier
        ? `${item.unitIdentifier.replace(/[^\w.-]/g, '_').toLowerCase()}_`
        : '';
      const safeName = item.filename
        .replace(/\.[^/.]+$/, '')
        .replace(/[^\w.-]/g, '_')
        .toLowerCase();

      let candidate = `${prefix}_${portalSlug}${unitSlug}${safeName}_amueblado.${ext}`.replace(/_+/g, '_');
      let suffix = 2;
      while (usedNames.has(candidate)) {
        candidate = `${prefix}_${portalSlug}${unitSlug}${safeName}_amueblado_${suffix++}.${ext}`.replace(/_+/g, '_');
      }
      usedNames.add(candidate);

      zip.file(candidate, cleanBase64, { base64: true });
    }

    const zipBlob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(zipBlob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = zipFilename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    return true;
  } catch (err) {
    console.error('Error generando archivo ZIP del lote:', err);
    return false;
  }
}
