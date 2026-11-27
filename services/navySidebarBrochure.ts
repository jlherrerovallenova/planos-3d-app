import { parseNavyBrochureTitles } from './navyTitleHelper';
/**
 * Utilidad auxiliar para renderizar la plantilla de ficha comercial azul marino (lubens_navy_sidebar)
 */
import { jsPDF } from 'jspdf';
import { categorizeRoomsForSchedule } from './roomSorter';
import { countRoomTypes } from './downloadHelper';
import { DEFAULT_PROMOTION_LOGO } from './defaultPromotionLogo';
import { DEFAULT_AGENCY_LOGO } from './defaultAgencyLogo';
import { DEFAULT_PROMUEVE_LOGO } from './defaultPromueveLogo';

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16),
      g: parseInt(clean[1] + clean[1], 16),
      b: parseInt(clean[2] + clean[2], 16)
    };
  }
  return {
    r: parseInt(clean.substring(0, 2), 16) || 15,
    g: parseInt(clean.substring(2, 4), 16) || 44,
    b: parseInt(clean.substring(4, 6), 16) || 89
  };
}

export function drawNavySidebarBrochureCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  img: HTMLImageElement,
  options: {
    unitIdentifier?: string;
    markers: any[];
    customTotalUsefulArea?: number;
    promotionLogo?: string | null;
    promotorLogo?: string | null;
    agencyLogo?: string | null;
    agencyPhone?: string | null;
    markerBadgeColor?: string;
    planScale?: number;
  }
) {
  const scale = width / 1920;
  const {
    unitIdentifier = 'Portal 9\nLetra A',
    markers = [],
    customTotalUsefulArea,
    promotionLogo,
    promotorLogo,
    agencyLogo,
    agencyPhone = '983 34 21 32',
    markerBadgeColor = '#2563EB',
    planScale = 1.25
  } = options;

  const schedule = categorizeRoomsForSchedule(markers as any, customTotalUsefulArea);
  const { bedroomsCount, bathroomsCount, terracesCount } = countRoomTypes(markers as any);

  // 1. Fondo general blanco para el área del plano
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // 2. Columna Izquierda Azul Marino Oscuro (#0F2338)
  const sidebarWidth = width * 0.27; // ~27% del ancho
  ctx.fillStyle = '#0F2338';
  ctx.fillRect(0, 0, sidebarWidth, height);

  const padLeft = 46 * scale;
  const padRight = sidebarWidth - 46 * scale;
  let curY = 55 * scale;

  // 2.1 Logo Lubens en blanco en la cabecera del sidebar
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 ' + Math.round(26 * scale) + 'px "Poppins", sans-serif';
  ctx.letterSpacing = '6px';
  ctx.fillText('L U B E N S', padLeft, curY);

  ctx.font = '400 ' + Math.round(11 * scale) + 'px "Poppins", sans-serif';
  ctx.letterSpacing = '5px';
  ctx.fillStyle = '#94A3B8';
  ctx.fillText('— ARROYO —', padLeft + 4 * scale, curY + 36 * scale);

  curY += 95 * scale;

  // 2.2 Subtítulo pequeño: VIVIENDA · PLANTA 9ª
  ctx.font = '600 ' + Math.round(11 * scale) + 'px "Poppins", sans-serif';
  ctx.letterSpacing = '1px';
  ctx.fillStyle = '#94A3B8';
  ctx.fillText('VIVIENDA · PLANTA 9ª', padLeft, curY);
  curY += 26 * scale;

  // 2.3 Título Grande Portal / Letra (Limpio y dimensionado correctamente)
  const { line1: mainLine1, line2: mainLine2 } = parseNavyBrochureTitles(unitIdentifier);

  ctx.font = '800 ' + Math.round(38 * scale) + 'px "Poppins", sans-serif';
  ctx.letterSpacing = '0px';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(mainLine1, padLeft, curY);
  curY += 46 * scale;

  if (mainLine2) {
    ctx.font = '800 ' + Math.round(38 * scale) + 'px "Poppins", sans-serif';
    ctx.fillStyle = '#60A5FA'; // Azul celeste claro para Letra A
    ctx.fillText(mainLine2, padLeft, curY);
    curY += 54 * scale;
  } else {
    curY += 12 * scale;
  }

  // 2.4 Píldoras / Badges (3 dorm.  2 baños  1 terraza)
  const pillY = curY;
  const pillH = 26 * scale;
  const drawPill = (txt: string, xPos: number) => {
    ctx.font = '600 ' + Math.round(11 * scale) + 'px "Poppins", sans-serif';
    const textW = ctx.measureText(txt).width;
    const pillW = textW + 18 * scale;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.beginPath();
    ctx.roundRect(xPos, pillY, pillW, pillH, 6 * scale);
    ctx.fill();
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText(txt, xPos + 9 * scale, pillY + 5 * scale);
    return pillW + 8 * scale;
  };

  let nextPillX = padLeft;
  nextPillX += drawPill(`${bedroomsCount} dorm.`, nextPillX);
  nextPillX += drawPill(`${bathroomsCount} baños`, nextPillX);
  nextPillX += drawPill(`${terracesCount} terraza`, nextPillX);

  curY += 55 * scale;

  // 2.5 Tabla de Estancias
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

  const rowHeight = 27 * scale;
  effectiveRooms.forEach((r: any, idx: number) => {
    const rowY = curY + idx * rowHeight;
    ctx.font = '500 ' + Math.round(11 * scale) + 'px "Poppins", sans-serif';
    ctx.fillStyle = '#64748B';
    ctx.textAlign = 'left';
    ctx.fillText(String(idx + 1), padLeft, rowY);

    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(r.name, padLeft + 22 * scale, rowY);

    const areaVal = r.areaSqMeters ? `${r.areaSqMeters.toFixed(2).replace('.', ',')} m²` : '— m²';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText(areaVal, padRight, rowY);
  });

  curY += effectiveRooms.length * rowHeight + 28 * scale;

  // 2.6 Superficie Útil Total y Subtotal
  ctx.textAlign = 'left';
  ctx.font = '600 ' + Math.round(11 * scale) + 'px "Poppins", sans-serif';
  ctx.letterSpacing = '1px';
  ctx.fillStyle = '#94A3B8';
  ctx.fillText('SUPERFICIE ÚTIL TOTAL', padLeft, curY);
  curY += 20 * scale;

  const grandTotal = schedule.grandTotal > 0 ? schedule.grandTotal : 94.88;
  const interiorTotal = schedule.interiorTotal > 0 ? schedule.interiorTotal : 84.18;

  ctx.font = '800 ' + Math.round(52 * scale) + 'px "Poppins", sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.letterSpacing = '0px';
  ctx.fillText(grandTotal.toFixed(2).replace('.', ','), padLeft, curY);

  const numWidth = ctx.measureText(grandTotal.toFixed(2).replace('.', ',')).width;
  ctx.font = '700 ' + Math.round(20 * scale) + 'px "Poppins", sans-serif';
  ctx.fillText(' m²', padLeft + numWidth, curY + 24 * scale);

  curY += 72 * scale;
  ctx.font = '500 ' + Math.round(13 * scale) + 'px "Poppins", sans-serif';
  ctx.fillStyle = '#CBD5E1';
  ctx.fillText(`Útil interior ${interiorTotal.toFixed(2).replace('.', ',')} m²`, padLeft, curY);

  // 2.7 Pie del sidebar: Comercializa Terravall y Teléfono en blanco grande
  const sidebarFooterY = height - 120 * scale;
  ctx.font = '600 ' + Math.round(10 * scale) + 'px "Poppins", sans-serif';
  ctx.letterSpacing = '1px';
  ctx.fillStyle = '#94A3B8';
  ctx.fillText('COMERCIALIZA', padLeft, sidebarFooterY);

  ctx.font = '800 ' + Math.round(15 * scale) + 'px "Poppins", sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.letterSpacing = '2px';
  ctx.fillText('TERRAVALL', padLeft, sidebarFooterY + 22 * scale);

  ctx.font = '800 ' + Math.round(30 * scale) + 'px "Poppins", sans-serif';
  ctx.letterSpacing = '0px';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(agencyPhone, padLeft, sidebarFooterY + 54 * scale);

  // 3. Columna Derecha (Área de Plano Blanca)
  const planAreaX = sidebarWidth;
  const planAreaW = width - sidebarWidth;
  const planAreaH = height - 85 * scale; // Dejar espacio para pie derecho

  // Cuadro contenedor del plano con esquinas redondeadas y fondo tenue
  const boxMargin = 40 * scale;
  const boxX = planAreaX + boxMargin;
  const boxY = boxMargin;
  const boxW = planAreaW - boxMargin * 2;
  const boxH = planAreaH - boxMargin;

  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 16 * scale);
  ctx.fill();

  // Dibujar imagen centrada dentro del box
  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;
  const padImg = Math.max(10 * scale, (35 / (planScale || 1)) * scale);
  const maxInnerW = (boxW - padImg * 2) * Math.min(1.3, planScale || 1.25);
  const maxInnerH = (boxH - padImg * 2) * Math.min(1.3, planScale || 1.25);

  let drawW = maxInnerW;
  let drawH = drawW * (imgH / imgW);
  if (drawH > maxInnerH) {
    drawH = maxInnerH;
    drawW = drawH * (imgW / imgH);
  }

  const drawX = boxX + (boxW - drawW) / 2;
  const drawY = boxY + (boxH - drawH) / 2;
  ctx.drawImage(img, drawX, drawY, drawW, drawH);

  // Pines numerados azules en el plano
  effectiveRooms.forEach((marker: any, idx: number) => {
    if (typeof marker.x !== 'number' || typeof marker.y !== 'number') return;
    const pinX = drawX + (marker.x / 100) * drawW;
    const pinY = drawY + (marker.y / 100) * drawH;
    const pinRadius = 16 * scale;

    ctx.fillStyle = markerBadgeColor;
    ctx.beginPath();
    ctx.arc(pinX, pinY, pinRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2 * scale;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 ' + Math.round(13 * scale) + 'px "Poppins", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(idx + 1), pinX, pinY);
  });

  // 4. Pie de página inferior derecho (Notas legales y PROMUEVE)
  const footerRightY = height - 55 * scale;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#94A3B8';
  ctx.font = '400 ' + Math.round(10 * scale) + 'px "Poppins", sans-serif';
  ctx.fillText('Plano orientativo, sin escala. Documento comercial no vinculante; las superficies son útiles estimadas y', boxX, footerRightY);
  ctx.fillText('pueden variar durante la ejecución de obra.', boxX, footerRightY + 16 * scale);

  // Logo Promueve a la derecha
  const promueveX = width - boxMargin - 180 * scale;
  ctx.font = '600 ' + Math.round(10 * scale) + 'px "Poppins", sans-serif';
  ctx.letterSpacing = '1px';
  ctx.fillStyle = '#64748B';
  ctx.fillText('PROMUEVE', promueveX, footerRightY - 2 * scale);

  ctx.font = '800 ' + Math.round(11 * scale) + 'px "Poppins", sans-serif';
  ctx.fillStyle = '#0F2338';
  ctx.letterSpacing = '0px';
  ctx.fillText('● LUBENS Proyecto S.L.', promueveX + 80 * scale, footerRightY - 2 * scale);
}
