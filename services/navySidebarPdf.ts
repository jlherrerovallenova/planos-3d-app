import { parseNavyBrochureTitles } from './navyTitleHelper';
import { jsPDF } from 'jspdf';
import { categorizeRoomsForSchedule } from './roomSorter';
import { countRoomTypes } from './downloadHelper';
import { DEFAULT_PROMOTION_LOGO } from './defaultPromotionLogo';
import { DEFAULT_AGENCY_LOGO } from './defaultAgencyLogo';
import { DEFAULT_PROMUEVE_LOGO } from './defaultPromueveLogo';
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
        const { bedroomsCount, bathroomsCount, terracesCount } = countRoomTypes(markers as any);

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

        const padX = 12;
        let curY = 16;

        // Logo LUBENS ARROYO
        doc.setFont(fontMain, 'bold');
        doc.setFontSize(14);
        doc.setTextColor(255, 255, 255);
        doc.text('L U B E N S', padX, curY);

        doc.setFont(fontMain, 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(148, 163, 184);
        doc.text('—  A R R O Y O  —', padX + 1, curY + 5);

        curY += 16;

        // Subtítulo VIVIENDA · PLANTA 9ª
        doc.setFont(fontMain, 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(148, 163, 184);
        doc.text('VIVIENDA · PLANTA 9ª', padX, curY);

        curY += 6;

        // Portal y Letra (Limpio y dimensionado correctamente)
        const { line1, line2 } = parseNavyBrochureTitles(unitIdentifier);

        doc.setFont(fontMain, 'bold');
        doc.setFontSize(18);
        doc.setTextColor(255, 255, 255);
        doc.text(line1, padX, curY);

        if (line2) {
          curY += 8;
          doc.setTextColor(96, 165, 250); // Azul claro
          doc.text(line2, padX, curY);
          curY += 7;
        } else {
          curY += 7;
        }

        // Badges píldoras (3 dorm.  2 baños  1 terraza)
        const pillY = curY;
        const pillH = 5;
        const drawDocPill = (txt: string, startX: number) => {
          doc.setFont(fontMain, 'bold');
          doc.setFontSize(6);
          const txtW = doc.getTextWidth(txt);
          const pW = txtW + 4;
          doc.setFillColor(255, 255, 255);
          // Semitransparencia simulada con gris/azul suave
          doc.setFillColor(30, 58, 86);
          doc.roundedRect(startX, pillY, pW, pillH, 1.2, 1.2, 'F');
          doc.setTextColor(226, 232, 240);
          doc.text(txt, startX + 2, pillY + 3.4);
          return pW + 2;
        };

        let pX = padX;
        pX += drawDocPill(`${bedroomsCount} dorm.`, pX);
        pX += drawDocPill(`${bathroomsCount} baños`, pX);
        pX += drawDocPill(`${terracesCount} terraza`, pX);

        curY += 11;

        // Tabla de Estancias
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

        const rHeight = 5.2;
        effectiveRooms.forEach((r: any, idx: number) => {
          const y = curY + idx * rHeight;
          doc.setFont(fontMain, 'normal');
          doc.setFontSize(6.5);
          doc.setTextColor(100, 116, 139);
          doc.text(String(idx + 1), padX, y);

          doc.setTextColor(248, 250, 252);
          doc.text(r.name, padX + 5, y);

          const areaTxt = r.areaSqMeters ? `${r.areaSqMeters.toFixed(2).replace('.', ',')} m²` : '— m²';
          doc.setTextColor(226, 232, 240);
          doc.text(areaTxt, sidebarW - 12, y, { align: 'right' });
        });

        curY += effectiveRooms.length * rHeight + 7;

        // Superficie Útil Total
        doc.setFont(fontMain, 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(148, 163, 184);
        doc.text('SUPERFICIE ÚTIL TOTAL', padX, curY);

        curY += 7;
        const grandTotal = schedule.grandTotal > 0 ? schedule.grandTotal : 94.88;
        const interiorTotal = schedule.interiorTotal > 0 ? schedule.interiorTotal : 84.18;

        doc.setFont(fontMain, 'bold');
        doc.setFontSize(26);
        doc.setTextColor(255, 255, 255);
        doc.text(grandTotal.toFixed(2).replace('.', ','), padX, curY);

        const numW = doc.getTextWidth(grandTotal.toFixed(2).replace('.', ','));
        doc.setFontSize(10);
        doc.text(' m²', padX + numW + 1, curY - 2);

        curY += 7;
        doc.setFont(fontMain, 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(203, 213, 225);
        doc.text(`Útil interior ${interiorTotal.toFixed(2).replace('.', ',')} m²`, padX, curY);

        // Pie de Sidebar: Comercializa Terravall & Teléfono
        const sbFootY = pageHeight - 24;
        doc.setFont(fontMain, 'bold');
        doc.setFontSize(5.5);
        doc.setTextColor(148, 163, 184);
        doc.text('COMERCIALIZA', padX, sbFootY);

        doc.setFont(fontMain, 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(255, 255, 255);
        doc.text('TERRAVALL', padX, sbFootY + 5);

        doc.setFontSize(15);
        doc.text(agencyPhone || '983 34 21 32', padX, sbFootY + 13);

        // 3. Columna Derecha: Plano en Marco Redondeado
        const planAreaX = sidebarW;
        const planAreaW = pageWidth - sidebarW;
        const planPad = 8;
        const boxX = planAreaX + planPad;
        const boxY = planPad;
        const boxW = planAreaW - planPad * 2;
        const boxH = pageHeight - planPad * 2 - 14;

        // Marco redondeado tenue con borde limpio
        doc.setFillColor(248, 250, 252); // #F8FAFC
        doc.roundedRect(boxX, boxY, boxW, boxH, 3, 3, 'F');

        const imgNaturalW = img.naturalWidth || img.width || 1920;
        const imgNaturalH = img.naturalHeight || img.height || 1080;
        const imgAsp = imgNaturalW / imgNaturalH;

        // Padding de seguridad para que jamás desborde el marco
        const padSafety = 6;
        const maxInnerW = boxW - padSafety * 2;
        const maxInnerH = boxH - padSafety * 2;

        const normScale = (planScale || 1.15) / 1.15;
        const effectiveScale = Math.min(1.4, Math.max(0.6, normScale));
        let targetW = maxInnerW * effectiveScale;
        let targetH = targetW / imgAsp;

        if (targetH > maxInnerH * effectiveScale) {
          targetH = maxInnerH * effectiveScale;
          targetW = targetH * imgAsp;
        }

        const drawW = Math.min(targetW, maxInnerW * 1.25);
        const drawH = Math.min(targetH, maxInnerH * 1.25);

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

        // 4. Pie de página inferior derecho
        const footRightY = pageHeight - 9;
        doc.setFont(fontMain, 'normal');
        doc.setFontSize(5.5);
        doc.setTextColor(148, 163, 184);
        doc.text('Plano orientativo, sin escala. Documento comercial no vinculante; las superficies son útiles estimadas y', boxX, footRightY);
        doc.text('pueden variar durante la ejecución de obra.', boxX, footRightY + 3.2);

        const promX = pageWidth - planPad - 45;
        doc.setFont(fontMain, 'bold');
        doc.setFontSize(5.5);
        doc.setTextColor(100, 116, 139);
        doc.text('PROMUEVE', promX, footRightY);

        doc.setFont(fontMain, 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(15, 35, 56);
        doc.text('● LUBENS Proyecto S.L.', promX + 16, footRightY);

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
