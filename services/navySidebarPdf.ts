import { parseNavyBrochureTitles } from './navyTitleHelper';
import { jsPDF } from 'jspdf';
import { categorizeRoomsForSchedule } from './roomSorter';
import { DEFAULT_PROMOTION_LOGO_WHITE } from './defaultPromotionLogo';
import { DEFAULT_AGENCY_LOGO_WHITE } from './defaultAgencyLogo';
import { DEFAULT_PROMUEVE_LOGO } from './defaultPromueveLogo';
import { DEFAULT_BUILDING_SKETCH } from './defaultBuildingSketch';
import { POPPINS_REGULAR_BASE64, POPPINS_BOLD_BASE64 } from './poppinsFonts';

export async function exportNavySidebarBrochurePDF({
  imageSrc,
  unitIdentifier = 'Portal 9 · Letra A',
  markers = [],
  customTotalUsefulArea,
  agencyPhone = '983 34 21 32',
  filename = 'ficha_comercial_navy.pdf',
  planScale = 1.25
}: {
  imageSrc: string;
  unitIdentifier?: string;
  markers: any[];
  customTotalUsefulArea?: number;
  agencyPhone?: string | null;
  filename?: string;
  planScale?: number;
}): Promise<boolean> {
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
        } catch (fontErr) {}

        const fontMain = 'Poppins';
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
        let curY = 12;

        // Logo LUBENS ARROYO (PNG blanco oficial)
        const promoH = 12.5; // mm
        const promoW = promoH * (579 / 175);
        let promoBottomY = curY;
        try {
          doc.addImage(DEFAULT_PROMOTION_LOGO_WHITE, 'PNG', padX, curY, promoW, promoH);
          promoBottomY = curY + promoH;
        } catch {
          doc.setFont(fontMain, 'bold');
          doc.setFontSize(14);
          doc.setTextColor(255, 255, 255);
          doc.text('L U B E N S', padX, curY + 2);
          doc.setFont(fontMain, 'normal');
          doc.setFontSize(6.5);
          doc.setTextColor(148, 163, 184);
          doc.text('—  A R R O Y O  —', padX + 1, curY + 7);
          promoBottomY = curY + 9;
        }

        // Preparar estancias y centrar bloque central entre logo LUBENS ARROYO y logo TERRAVALL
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
        const rHeight = effectiveRooms.length > 10 ? 5.2 : 6.0;
        const titleVisualH = (line2 ? 7.5 + 10.5 : 10.5) + 4.5; // +4.5mm por altura visual de línea 1 sobre baseline
        const tableAndGapH = effectiveRooms.length * rHeight + 5.5;
        const totalCardH = 31;
        const middleBlockH = titleVisualH + tableAndGapH + totalCardH;

        const terravallTopY = (pageHeight - 29) + 2.2;
        const equalGap = Math.max(7, (terravallTopY - promoBottomY - middleBlockH) / 2);
        curY = promoBottomY + equalGap + 4.5;

        // Portal y Letra (Limpio y dimensionado correctamente)
        doc.setFont(fontMain, 'bold');
        doc.setFontSize(18);
        doc.setTextColor(255, 255, 255);
        doc.text(line1, padX, curY);

        if (line2) {
          curY += 7.5;
          doc.setTextColor(96, 165, 250); // Azul claro
          doc.text(line2, padX, curY);
          curY += 10.5;
        } else {
          curY += 10.5;
        }

        // Tabla de Estancias (Tipografía ampliada para máxima legibilidad)
        effectiveRooms.forEach((r: any, idx: number) => {
          const y = curY + idx * rHeight;
          doc.setFont(fontMain, 'bold');
          doc.setFontSize(7.2);
          doc.setTextColor(148, 163, 184);
          doc.text(String(idx + 1), padX, y);

          doc.setFont(fontMain, 'normal');
          doc.setFontSize(8.2);
          doc.setTextColor(241, 245, 249);
          doc.text(r.name, padX + 5, y);

          const areaTxt = r.areaSqMeters ? `${r.areaSqMeters.toFixed(2).replace('.', ',')} m²` : '— m²';
          doc.setFont(fontMain, 'bold');
          doc.setFontSize(8.5);
          doc.setTextColor(255, 255, 255);
          doc.text(areaTxt, sidebarW - 11, y, { align: 'right' });
        });

        curY += effectiveRooms.length * rHeight + 5.5;

        // Superficie Útil Total (Tarjeta limpia sin bordes ni líneas)
        const cardX = padX - 2.5;
        const cardW = sidebarW - padX * 2 + 5;
        const cardH = 31;
        doc.setFillColor(24, 46, 70);
        doc.roundedRect(cardX, curY, cardW, cardH, 3, 3, 'F');

        const innerX = cardX + 4;
        const innerRight = cardX + cardW - 4;

        doc.setFont(fontMain, 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(147, 197, 253);
        doc.text('SUPERFICIE ÚTIL TOTAL', innerX, curY + 6);

        const grandTotal = schedule.grandTotal > 0 ? schedule.grandTotal : 94.88;
        const interiorTotal = schedule.interiorTotal > 0 ? schedule.interiorTotal : 84.18;
        const grandStr = grandTotal.toFixed(2).replace('.', ',');

        doc.setFont(fontMain, 'bold');
        doc.setFontSize(24);
        doc.setTextColor(255, 255, 255);
        doc.text(grandStr, innerX, curY + 16.5);

        const numW = doc.getTextWidth(grandStr);
        doc.setFontSize(11);
        doc.setTextColor(147, 197, 253);
        doc.text('m²', innerX + numW + 1.8, curY + 16.5);

        // Píldora inferior Útil interior
        const subY = curY + 20.5;
        doc.setFillColor(10, 25, 41);
        doc.roundedRect(cardX + 3, subY, cardW - 6, 7.5, 2, 2, 'F');

        doc.setFont(fontMain, 'normal');
        doc.setFontSize(8);
        doc.setTextColor(203, 213, 225);
        doc.text('Útil interior', innerX + 1.5, subY + 5);

        doc.setFont(fontMain, 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(255, 255, 255);
        doc.text(`${interiorTotal.toFixed(2).replace('.', ',')} m²`, innerRight - 1.5, subY + 5, { align: 'right' });

        // Pie de Sidebar: Comercializa + Logo Terravall + Teléfono centrados en la franja azul
        const sbFootY = pageHeight - 29;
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

        // 3. Columna Derecha: Plano en Marco Redondeado
        const planAreaX = sidebarW;
        const planAreaW = pageWidth - sidebarW;
        const planPad = 8;
        const boxX = planAreaX + planPad;
        const boxY = planPad;
        const boxW = planAreaW - planPad * 2;
        const boxH = pageHeight - planPad * 2 - 14;

        // Marco redondeado tenue con borde limpio
        doc.setFillColor(255, 255, 255); // #FFFFFF
        doc.roundedRect(boxX, boxY, boxW, boxH, 3, 3, 'F');

        const imgNaturalW = img.naturalWidth || img.width || 1920;
        const imgNaturalH = img.naturalHeight || img.height || 1080;
        const imgAsp = imgNaturalW / imgNaturalH;

        // Padding de seguridad para que jamás desborde el marco
        const padSafety = 6;
        const maxInnerW = boxW - padSafety * 2;
        const maxInnerH = boxH - padSafety * 2;

        const baseFill = 0.95;
        const scaleMultiplier = (planScale || 1.0);
        const factor = Math.min(1.0, Math.max(0.5, (scaleMultiplier / 1.4) * baseFill));

        let drawW = maxInnerW * factor;
        let drawH = drawW / imgAsp;

        if (drawH > maxInnerH * factor) {
          drawH = maxInnerH * factor;
          drawW = drawH * imgAsp;
        }

        drawW = Math.min(drawW, maxInnerW);
        drawH = Math.min(drawH, maxInnerH);

        const drawX = boxX + (boxW - drawW) / 2;
        const drawY = boxY + (boxH - drawH) / 2;

        const isPng = imageSrc.startsWith('data:image/png') || !imageSrc.startsWith('data:image/jpeg');
        doc.addImage(imageSrc, isPng ? 'PNG' : 'JPEG', drawX, drawY, drawW, drawH, undefined, 'SLOW');

        // Pines azules numerados en el PDF
        effectiveRooms.forEach((marker: any, idx: number) => {
          if (typeof marker.x !== 'number' || typeof marker.y !== 'number') return;
          const pinX = drawX + (marker.x / 100) * drawW;
          const pinY = drawY + (marker.y / 100) * drawH;
          const r = 2.4;

          doc.setFillColor(37, 99, 235);
          doc.circle(pinX, pinY, r, 'F');
          doc.setDrawColor(255, 255, 255);
          doc.setLineWidth(0.3);
          doc.circle(pinX, pinY, r, 'S');

          doc.setFont(fontMain, 'bold');
          doc.setFontSize(5);
          doc.setTextColor(255, 255, 255);
          doc.text(String(idx + 1), pinX, pinY + 0.7, { align: 'center' });
        });

        // 3.2 Perspectiva del edificio en esquina superior derecha (exactamente 4 cm = 40 mm de ancho)
        try {
          const sketchW = 40; // mm (4 cm)
          const sketchH = sketchW * (530 / 902);
          const sketchX = pageWidth - planPad - sketchW;
          const sketchY = planPad;
          doc.addImage(DEFAULT_BUILDING_SKETCH, 'JPEG', sketchX, sketchY, sketchW, sketchH);
        } catch {}

        // 4. Pie de página inferior derecho (texto en una línea + logo ampliado)
        const rightEdgeX = pageWidth - planPad;
        const promH = 9.6; // mm (ampliado)
        const promW = promH * (1024 / 210);
        const promLogoX = rightEdgeX - promW;
        const promLogoY = pageHeight - 11.4;
        const footerCenterY = promLogoY + promH / 2;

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
          'Plano orientativo, sin escala. Documento comercial no vinculante; las superficies son útiles estimadas y pueden variar durante la ejecución de obra.';
        const maxLegalW = Math.max(60, promLogoX - 2.5 - promLabelW - 4 - boxX);
        doc.setFont(fontMain, 'normal');
        doc.setTextColor(148, 163, 184);
        let legalFontSize = 5.0;
        while (legalFontSize > 3.4) {
          doc.setFontSize(legalFontSize);
          if (doc.getTextWidth(legalText) <= maxLegalW) break;
          legalFontSize -= 0.2;
        }
        doc.text(legalText, boxX, footerCenterY, { baseline: 'middle' });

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
