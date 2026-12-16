import { parseNavyBrochureTitles } from './navyTitleHelper';
import { getOrientationInfo } from './orientationHelper';
import { measurePlanContentBounds, computePlanLayoutInBox, getClippedPlanDataUrlForPdf } from './planLayoutHelper';
import { jsPDF } from 'jspdf';
import { categorizeRoomsForSchedule } from './roomSorter';
import { DEFAULT_PROMOTION_LOGO_NAVY } from './defaultPromotionLogo';
import { DEFAULT_AGENCY_LOGO_WHITE } from './defaultAgencyLogo';
import { DEFAULT_PROMUEVE_LOGO } from './defaultPromueveLogo';
import { DEFAULT_BUILDING_SKETCH } from './defaultBuildingSketch';
import { DEFAULT_ENERGY_RATING_LOGO } from './defaultEnergyRatingLogo';
import { POPPINS_REGULAR_BASE64, POPPINS_BOLD_BASE64 } from './poppinsFonts';
import { MANROPE_MEDIUM_BASE64, MANROPE_BOLD_BASE64 } from './manropeFonts';

function loadOptionalPdfImage(src?: string | null): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => resolve(null);
    el.src = src;
  });
}

export async function exportNavySidebarBrochurePDF({
  imageSrc,
  unitIdentifier = 'Portal 9 · Letra A',
  orientation,
  locationPlanSrc,
  markers = [],
  customTotalUsefulArea,
  agencyPhone = '983 34 21 32',
  filename = 'ficha_comercial_navy.pdf',
  planScale = 1.25
}: {
  imageSrc: string;
  unitIdentifier?: string;
  orientation?: string | null;
  locationPlanSrc?: string | null;
  markers: any[];
  customTotalUsefulArea?: number;
  agencyPhone?: string | null;
  filename?: string;
  planScale?: number;
}): Promise<boolean> {
  const locImgEl = await loadOptionalPdfImage(locationPlanSrc);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const schedule = categorizeRoomsForSchedule(markers as any, customTotalUsefulArea);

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
          doc.addFileToVFS('Manrope-Medium.ttf', MANROPE_MEDIUM_BASE64);
          doc.addFont('Manrope-Medium.ttf', 'Manrope', 'normal');
          doc.addFileToVFS('Manrope-Bold.ttf', MANROPE_BOLD_BASE64);
          doc.addFont('Manrope-Bold.ttf', 'Manrope', 'bold');
        } catch (fontErr) {}

        const fontMain = 'Poppins';
        const fontManrope = 'Manrope';
        const pageWidth = 297;
        const pageHeight = 210;

        // 1. Fondo blanco general
        doc.setFillColor(255, 255, 255);
        doc.rect(0, 0, pageWidth, pageHeight, 'F');

        // 2. Columna Izquierda Azul Marino (#0F2338)
        const sidebarW = 82; // mm (~27% del ancho total de 297mm)
        doc.setFillColor(15, 35, 56);
        doc.rect(0, 0, sidebarW, pageHeight, 'F');

        const padX = 11;
        let curY = 17;

        // Preparar estancias
        const allRooms = [];
        if (schedule.interiorRooms) allRooms.push(...schedule.interiorRooms);
        if (schedule.exteriorRooms) allRooms.push(...schedule.exteriorRooms);
        const effectiveRooms = allRooms.length > 0 ? allRooms : [
          { name: 'Salón - Comedor - Cocina', areaSqMeters: 30.80 },
          { name: 'Dormitorio Principal', areaSqMeters: 12.79 },
          { name: 'Dormitorio 2', areaSqMeters: 10.30 },
          { name: 'Dormitorio 3', areaSqMeters: 10.74 },
          { name: 'Baño Principal', areaSqMeters: 4.34 },
          { name: 'Aseo', areaSqMeters: 3.59 },
          { name: 'Pasillo / Distribuidor', areaSqMeters: 7.49 },
          { name: 'Vestíbulo', areaSqMeters: 4.13 },
          { name: 'Terraza', areaSqMeters: 10.70 }
        ];

        const { line1, line2 } = parseNavyBrochureTitles(unitIdentifier);
        const rHeight = effectiveRooms.length > 10 ? 5.9 : 6.7;

        // PORTAL 9 (mayúsculas azul claro) + Letra A (grande blanco) en Manrope
        doc.setFont(fontManrope, 'bold');
        doc.setFontSize(8.2);
        doc.setTextColor(147, 180, 216);
        doc.text(line1.toUpperCase(), padX, curY - 3, { charSpace: 0.6 });

        if (line2) {
          curY += 5.8;
          doc.setFont(fontManrope, 'bold');
          doc.setFontSize(22.5);
          doc.setTextColor(255, 255, 255);
          doc.text(line2, padX, curY);
          curY += 4.2;
        } else {
          curY += 3.5;
        }

        // Línea divisoria sutil bajo PORTAL 9 / Letra A
        doc.setDrawColor(48, 70, 94);
        doc.setLineWidth(0.25);
        doc.line(padX, curY, sidebarW - padX, curY);

        curY += 15.8; // Desplazar el conjunto estancias + superficies 1 cm hacia abajo

        // Tabla de Estancias (Manrope peso 500, número en círculo fino y puntos guía)
        effectiveRooms.forEach((r: any, idx: number) => {
          const y = curY + idx * rHeight;
          const midY = y - 0.9;
          const circleR = 2.05;
          const circleCX = padX + circleR;

          // Círculo fino con número
          doc.setDrawColor(130, 150, 172);
          doc.setLineWidth(0.25);
          doc.circle(circleCX, midY, circleR, 'S');

          doc.setFont(fontManrope, 'normal');
          doc.setFontSize(6.6);
          doc.setTextColor(235, 240, 246);
          doc.text(String(idx + 1), circleCX, midY + 0.05, { align: 'center', baseline: 'middle' });

          // Nombre de estancia (Manrope 500 = 'normal' registrado con Manrope-Medium.ttf)
          const nameX = padX + circleR * 2 + 2.4;
          doc.setFont(fontManrope, 'normal');
          doc.setFontSize(8.4);
          doc.setTextColor(241, 245, 249);
          const roomName = r.name || `Estancia ${idx + 1}`;
          doc.text(roomName, nameX, y);
          const nameW = doc.getTextWidth(roomName);

          // Superficie
          const areaTxt = r.areaSqMeters ? `${r.areaSqMeters.toFixed(2).replace('.', ',')} m²` : '— m²';
          doc.setFont(fontManrope, 'bold');
          doc.setFontSize(8.4);
          doc.setTextColor(255, 255, 255);
          const areaXRight = sidebarW - padX;
          doc.text(areaTxt, areaXRight, y, { align: 'right' });
          const areaW = doc.getTextWidth(areaTxt);

          // Puntos guía entre nombre y superficie
          const dotsStartX = nameX + nameW + 1.8;
          const dotsEndX = areaXRight - areaW - 1.8;
          if (dotsEndX > dotsStartX + 1.5) {
            doc.setDrawColor(72, 92, 114);
            doc.setLineWidth(0.22);
            doc.setLineDashPattern([0.3, 0.7], 0);
            doc.line(dotsStartX, y - 0.1, dotsEndX, y - 0.1);
            doc.setLineDashPattern([], 0);
          }
        });

        curY += effectiveRooms.length * rHeight + 3.5;

        // Bloque de superficies totales (sin recuadro, estilo Manrope con separadores)
        const cardH = 22.5;
        const innerRight = sidebarW - padX;
        const grandTotal = schedule.grandTotal > 0 ? schedule.grandTotal : 94.88;
        const interiorTotal = schedule.interiorTotal > 0 ? schedule.interiorTotal : 84.18;

        // Línea superior sólida sutil
        doc.setDrawColor(48, 70, 94);
        doc.setLineWidth(0.25);
        doc.line(padX, curY, innerRight, curY);

        // Fila 1: SUPERFICIE / ÚTIL INTERIOR + valor
        doc.setFont(fontManrope, 'normal');
        doc.setFontSize(6.6);
        doc.setTextColor(147, 180, 216);
        doc.text('SUPERFICIE', padX, curY + 4.8, { charSpace: 0.4 });
        doc.text('ÚTIL INTERIOR', padX, curY + 8.3, { charSpace: 0.4 });

        doc.setFont(fontManrope, 'bold');
        doc.setFontSize(10.2);
        doc.setTextColor(241, 245, 249);
        doc.text(`${interiorTotal.toFixed(2).replace('.', ',')} m²`, innerRight, curY + 7.2, { align: 'right' });

        // Línea intermedia punteada sutil
        const midDivY = curY + 11.4;
        doc.setDrawColor(72, 92, 114);
        doc.setLineWidth(0.22);
        doc.setLineDashPattern([0.3, 0.7], 0);
        doc.line(padX, midDivY, innerRight, midDivY);
        doc.setLineDashPattern([], 0);

        // Fila 2: SUPERFICIE / ÚTIL TOTAL + número grande y m²
        doc.setFont(fontManrope, 'bold');
        doc.setFontSize(6.6);
        doc.setTextColor(255, 255, 255);
        doc.text('SUPERFICIE', padX, curY + 16.0, { charSpace: 0.4 });
        doc.text('ÚTIL TOTAL', padX, curY + 19.5, { charSpace: 0.4 });

        const row2BaseY = curY + 19.8;
        doc.setFont(fontManrope, 'normal');
        doc.setFontSize(10.5);
        doc.setTextColor(255, 255, 255);
        const unitStr = ' m²';
        const unitW = doc.getTextWidth(unitStr);
        doc.text(unitStr, innerRight, row2BaseY, { align: 'right' });

        doc.setFont(fontManrope, 'bold');
        doc.setFontSize(19.5);
        doc.text(grandTotal.toFixed(2).replace('.', ','), innerRight - unitW - 0.3, row2BaseY, { align: 'right' });

        // Pie de Sidebar: Comercializa + Logo Terravall + Teléfono centrados en la franja azul
        const sbFootY = pageHeight - 29;

        // Perspectiva blanca del edificio centrada en el hueco de la franja azul
        try {
          const cardBottomY = curY + cardH;
          const availTop = cardBottomY + 4;
          const availBot = sbFootY - 4;
          const availH = availBot - availTop;
          const maxSketchW = sidebarW - 14;
          const sketchAspect = 1024 / 571;
          let sketchW = maxSketchW;
          let sketchH = sketchW / sketchAspect;
          if (sketchH > availH * 0.88) {
            sketchH = availH * 0.88;
            sketchW = sketchH * sketchAspect;
          }
          if (sketchH > 10) {
            const sketchX = (sidebarW - sketchW) / 2;
            const sketchY = availTop + (availH - sketchH) / 2;
            doc.addImage(DEFAULT_BUILDING_SKETCH, 'PNG', sketchX, sketchY, sketchW, sketchH);
          }
        } catch {}
        const sidebarCenterX = sidebarW / 2;

        doc.setFont(fontMain, 'bold');
        doc.setFontSize(5.5);
        doc.setTextColor(148, 163, 184);
        doc.text('COMERCIALIZA', sidebarCenterX, sbFootY, { align: 'center' });

        const logoH = 10.5; // mm
        const logoW = logoH * (376 / 100);
        try {
          doc.addImage(DEFAULT_AGENCY_LOGO_WHITE, 'PNG', sidebarCenterX - logoW / 2, sbFootY + 2.2, logoW, logoH);
        } catch {
          doc.setFont(fontMain, 'bold');
          doc.setFontSize(8.5);
          doc.setTextColor(255, 255, 255);
          doc.text('TERRAVALL', sidebarCenterX, sbFootY + 6, { align: 'center' });
        }

        doc.setFont(fontMain, 'bold');
        doc.setFontSize(15);
        doc.setTextColor(255, 255, 255);
        doc.text(agencyPhone || '983 34 21 32', sidebarCenterX, sbFootY + 20, { align: 'center' });

        // 3. Columna Derecha: Logo LUBENS ARROYO centrado arriba + Plano
        const planAreaX = sidebarW;
        const planAreaW = pageWidth - sidebarW;
        const planPad = 8;

        const rightCenterX = planAreaX + planAreaW / 2;
        try {
          const topPromoH = 14; // mm
          const topPromoW = topPromoH * (579 / 175);
          const topPromoX = rightCenterX - topPromoW / 2;
          const topPromoY = 6.5;
          doc.addImage(DEFAULT_PROMOTION_LOGO_NAVY, 'PNG', topPromoX, topPromoY, topPromoW, topPromoH);
        } catch {}

        // Subtítulo centrado en dos líneas debajo de LUBENS ARROYO
        // Nota: jsPDF ignora charSpace al usar align:'center'; calculamos X manualmente para centrado exacto.
        const drawCenteredSpacedPdf = (label: string, cx: number, y: number, csMm: number) => {
          const totalW = doc.getTextWidth(label) + Math.max(0, label.length - 1) * csMm;
          doc.text(label, cx - totalW / 2, y, { charSpace: csMm });
        };

        doc.setFont(fontMain, 'bold');
        doc.setFontSize(10.5);
        doc.setTextColor(15, 35, 56);
        drawCenteredSpacedPdf('FASE 1', rightCenterX, 26.2, 0.7);

        doc.setFont(fontMain, 'normal');
        doc.setFontSize(6.3);
        doc.setTextColor(71, 85, 105);
        drawCenteredSpacedPdf('CALLE SEVERO OCHOA - TORRES QUEVEDO', rightCenterX, 30.6, 0.45);

        // Calcular cotas de esquina superior derecha (ubicación + orientación) y logo energético inferior
        // antes de definir la caja segura del plano (área roja) para evitar solapes y garantizar centrado.
        const locRightX = pageWidth - 6;
        const locTopY = 7.5;
        let locBottomY = locTopY;
        let locCenterX = locRightX - 18;
        let locMetrics: { x: number; y: number; w: number; h: number } | null = null;

        if (locationPlanSrc && locImgEl && (locImgEl.naturalWidth || locImgEl.width) > 0) {
          const locW = locImgEl.naturalWidth || locImgEl.width;
          const locH = locImgEl.naturalHeight || locImgEl.height;
          const locAspect = locW / locH;
          const maxLocW = 64; // mm
          const maxLocH = 38; // mm

          let drawLocW = maxLocW;
          let drawLocH = drawLocW / locAspect;
          if (drawLocH > maxLocH) {
            drawLocH = maxLocH;
            drawLocW = drawLocH * locAspect;
          }
          const locX = locRightX - drawLocW;
          const locY = locTopY;
          locMetrics = { x: locX, y: locY, w: drawLocW, h: drawLocH };
          locBottomY = locY + drawLocH + 2.2;
          locCenterX = locX + drawLocW / 2;
        }

        const oriInfo = getOrientationInfo(orientation);
        const pillH = 5.2;
        let oriMetrics: { badgeText: string; compassR: number; gap: number; padX: number; pillW: number; pillX: number; pillY: number } | null = null;
        if (oriInfo) {
          const badgeText = `ORIENTACIÓN: ${oriInfo.label.toUpperCase()}`;
          doc.setFont(fontMain, 'bold');
          doc.setFontSize(6.2);
          const textW = doc.getTextWidth(badgeText);
          const compassR = 1.6;
          const gap = 1.6;
          const padX = 2.6;
          const pillW = padX * 2 + compassR * 2 + gap + textW;
          const pillX = locMetrics
            ? Math.min(locRightX - pillW, Math.max(sidebarW + 6, locCenterX - pillW / 2))
            : locRightX - pillW;
          const pillY = locMetrics ? locBottomY : locTopY;
          oriMetrics = { badgeText, compassR, gap, padX, pillW, pillX, pillY };
        }

        const rightEdgeX = pageWidth - planPad;
        const promH = 9.6; // mm (ampliado)
        const promW = promH * (1024 / 210);
        const promLogoX = rightEdgeX - promW;
        const promLogoY = pageHeight - 11.4;
        const footerCenterY = promLogoY + promH / 2;
        const enH = 19.5; // mm
        const enW = enH * (984 / 636);
        const enX = promLogoX + promW * 0.4844 - enW / 2;
        const enY = promLogoY - enH - 3.0;

        // Área segura del plano centrada simétricamente en la sección blanca:
        // Izquierda y derecha simétricas (4.5% de la sección blanca) | Arriba: >= 47mm | Abajo: 85.5%
        const legalLeftX = sidebarW + 4.4;
        const sideMarginMm = planAreaW * 0.045;
        const boxX = sidebarW + sideMarginMm;
        const boxRight = pageWidth - sideMarginMm;
        const topRightBottomMm = oriMetrics
          ? oriMetrics.pillY + pillH
          : locMetrics
            ? locBottomY
            : 0;
        const boxY = Math.max(47, topRightBottomMm > 0 ? topRightBottomMm + 2.0 : 47);
        const boxW = Math.max(40, boxRight - boxX);
        const safeBottomMm = pageHeight * 0.855;
        const boxH = Math.max(30, safeBottomMm - boxY);

        // Marco redondeado tenue con borde limpio
        doc.setFillColor(255, 255, 255); // #FFFFFF
        doc.roundedRect(boxX, boxY, boxW, boxH, 3, 3, 'F');

        const imgNaturalW = img.naturalWidth || img.width || 1920;
        const imgNaturalH = img.naturalHeight || img.height || 1080;
        const padSafety = 2.5;
        const contentBounds = measurePlanContentBounds(img);
        const { drawX, drawY, drawW, drawH } = computePlanLayoutInBox({
          boxX,
          boxY,
          boxW,
          boxH,
          padX: padSafety,
          padY: padSafety,
          imgW: imgNaturalW,
          imgH: imgNaturalH,
          planScale,
          contentBounds,
          avoidBottomRight: { x: enX - 1.8, y: enY - 1.2 }
        });

        const pdfPlanImg = getClippedPlanDataUrlForPdf({
          img,
          fallbackSrc: imageSrc,
          drawX,
          drawY,
          drawW,
          drawH,
          boxX,
          boxY,
          boxW,
          boxH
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

        // Pines azules numerados en el PDF (contenidos dentro del marco)
        effectiveRooms.forEach((marker: any, idx: number) => {
          if (typeof marker.x !== 'number' || typeof marker.y !== 'number') return;
          const pinX = drawX + (marker.x / 100) * drawW;
          const pinY = drawY + (marker.y / 100) * drawH;
          if (pinX < boxX || pinX > boxX + boxW || pinY < boxY || pinY > boxY + boxH) return;
          const r = 2.4;

          doc.setFillColor(15, 35, 56); // #0F2338 azul marino de la columna lateral
          doc.circle(pinX, pinY, r, 'F');
          doc.setDrawColor(255, 255, 255);
          doc.setLineWidth(0.3);
          doc.circle(pinX, pinY, r, 'S');

          doc.setFont(fontMain, 'bold');
          doc.setFontSize(5);
          doc.setTextColor(255, 255, 255);
          doc.text(String(idx + 1), pinX, pinY + 0.7, { align: 'center' });
        });

        // 3.2 Esquina superior derecha: Plano de planta con sombra + Orientación
        if (locationPlanSrc && locImgEl && locMetrics) {
          try {
            let safeLocSrc = locationPlanSrc;
            let isLocPng = safeLocSrc.startsWith('data:image/png');
            if (!safeLocSrc.startsWith('data:image/png') && !safeLocSrc.startsWith('data:image/jpeg')) {
              const locCanvas = document.createElement('canvas');
              locCanvas.width = locImgEl.naturalWidth || locImgEl.width;
              locCanvas.height = locImgEl.naturalHeight || locImgEl.height;
              const locCtx = locCanvas.getContext('2d');
              if (locCtx && locCanvas.width > 0 && locCanvas.height > 0) {
                locCtx.fillStyle = '#FFFFFF';
                locCtx.fillRect(0, 0, locCanvas.width, locCanvas.height);
                locCtx.drawImage(locImgEl, 0, 0);
                safeLocSrc = locCanvas.toDataURL('image/png');
                isLocPng = true;
              }
            }
            doc.addImage(safeLocSrc, isLocPng ? 'PNG' : 'JPEG', locMetrics.x, locMetrics.y, locMetrics.w, locMetrics.h, undefined, 'FAST');
          } catch {}
        }

        if (oriInfo && oriMetrics) {
          const { badgeText, compassR, gap, padX, pillW, pillX, pillY } = oriMetrics;
          doc.setFont(fontMain, 'bold');
          doc.setFontSize(6.2);

          doc.setFillColor(243, 246, 250);
          doc.setDrawColor(200, 210, 224);
          doc.setLineWidth(0.25);
          doc.roundedRect(pillX, pillY, pillW, pillH, pillH / 2, pillH / 2, 'FD');

          const cx = pillX + padX + compassR;
          const cy = pillY + pillH / 2;
          doc.setDrawColor(15, 35, 56);
          doc.setLineWidth(0.3);
          doc.circle(cx, cy, compassR, 'S');

          // Aguja de brújula apuntando a angleDeg (0° = arriba / Norte)
          const rad = ((oriInfo.angleDeg - 90) * Math.PI) / 180;
          const tipX = cx + Math.cos(rad) * (compassR * 0.85);
          const tipY = cy + Math.sin(rad) * (compassR * 0.85);
          const tailX = cx - Math.cos(rad) * (compassR * 0.65);
          const tailY = cy - Math.sin(rad) * (compassR * 0.65);
          doc.setLineWidth(0.45);
          doc.line(tailX, tailY, tipX, tipY);
          doc.setFillColor(15, 35, 56);
          doc.circle(tipX, tipY, 0.35, 'F');

          doc.setTextColor(15, 35, 56);
          doc.text(badgeText, pillX + padX + compassR * 2 + gap, cy + 0.7, { align: 'left' });
        }

        // 4. Pie de página inferior derecho (Certificación Energética A + notas + PROMUEVE)
        try {
          doc.addImage(DEFAULT_ENERGY_RATING_LOGO, 'PNG', enX, enY, enW, enH);
        } catch {}

        doc.setFont(fontMain, 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(100, 116, 139);
        doc.text('PROMUEVE', promLogoX - 2.5, footerCenterY, { align: 'right', baseline: 'middle' });
        const promLabelW = doc.getTextWidth('PROMUEVE');

        try {
          doc.addImage(DEFAULT_PROMUEVE_LOGO, 'PNG', promLogoX, promLogoY, promW, promH);
        } catch {
          doc.setFont(fontMain, 'bold');
          doc.setFontSize(8);
          doc.setTextColor(15, 35, 56);
          doc.text('● LUBENS Proyecto S.L.', rightEdgeX, footerCenterY, { align: 'right', baseline: 'middle' });
        }

        const legalText =
          'Plano informativo sin carácter contractual, sujeto a modificaciones por exigencias técnicas, administrativas o de la Dirección de Obra durante el desarrollo del proyecto y la obtención de licencias. Las superficies útiles son provisionales hasta la concesión de la Licencia de Obras. El mobiliario, la jardinería y los elementos decorativos son ficticios y carecen de validez comercial.';
        const maxLegalW = Math.max(60, promLogoX - 2.5 - promLabelW - 5 - legalLeftX);
        doc.setFont(fontMain, 'normal');
        doc.setTextColor(148, 163, 184);

        let legalFontSize = 4.6;
        let legalLines: string[] = [];
        while (legalFontSize >= 3.4) {
          doc.setFontSize(legalFontSize);
          legalLines = doc.splitTextToSize(legalText, maxLegalW);
          if (legalLines.length <= 3) break;
          legalFontSize -= 0.2;
        }

        const legalLineH = legalFontSize * 0.45; // mm entre líneas
        const legalStartY = footerCenterY - ((legalLines.length - 1) * legalLineH) / 2;
        legalLines.forEach((line: string, idx: number) => {
          const yPos = legalStartY + idx * legalLineH;
          const isLastLine = idx === legalLines.length - 1;
          const words = line.trim().split(/\s+/);

          if (!isLastLine && words.length > 1) {
            const wordsW = words.reduce((acc, w) => acc + doc.getTextWidth(w), 0);
            const gapW = (maxLegalW - wordsW) / (words.length - 1);
            if (gapW >= 0 && gapW <= maxLegalW * 0.25) {
              let curX = legalLeftX;
              words.forEach((w) => {
                doc.text(w, curX, yPos, { baseline: 'middle' });
                curX += doc.getTextWidth(w) + gapW;
              });
              return;
            }
          }
          doc.text(line, legalLeftX, yPos, { baseline: 'middle' });
        });

        const sanitizedName = filename.toLowerCase().endsWith('.pdf') ? filename : filename + '.pdf';
        doc.save(sanitizedName);
        resolve(true);
      } catch (err) {
        console.error('Error al generar PDF Navy Sidebar:', err);
        resolve(false);
      }
    };
    img.onerror = () => resolve(false);
    img.src = imageSrc;
  });
}
