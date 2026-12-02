/**
 * navySidebarBrochure.ts
 * Renderizado en alta resolución para la Ficha Comercial Lubens Azul Marino
 * Proporción exacta DIN A4 Horizontal (297 x 210 mm | 3508 x 2480 px a 300 DPI)
 */
import { categorizeRoomsForSchedule } from './roomSorter';
import { countRoomTypes } from './downloadHelper';
import { parseNavyBrochureTitles } from './navyTitleHelper';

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
  // Escala normalizada basada en ancho de 3508px (A4 horizontal a 300 DPI)
  const scale = width / 3508;

  const {
    unitIdentifier = 'Portal 9\nLetra A',
    markers = [],
    customTotalUsefulArea,
    agencyPhone = '983 34 21 32',
    markerBadgeColor = '#2563EB',
    planScale = 1.0
  } = options;

  const schedule = categorizeRoomsForSchedule(markers as any, customTotalUsefulArea);
  const { bedroomsCount, bathroomsCount, terracesCount } = countRoomTypes(markers as any);

  // 1. Fondo completo de la lámina (Blanco puro #FFFFFF)
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // 2. Columna Lateral Azul Marino Oscuro (#0F2338)
  // Ancho exacto: 82mm sobre 297mm = 27.6% del ancho total
  const sidebarWidth = width * (82 / 297);
  ctx.fillStyle = '#0F2338';
  ctx.fillRect(0, 0, sidebarWidth, height);

  const padLeft = 75 * scale;
  const padRight = sidebarWidth - 75 * scale;
  let curY = 82 * scale;

  // 2.1 Logo LUBENS — ARROYO —
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 ' + Math.round(44 * scale) + 'px "Poppins", sans-serif';
  ctx.letterSpacing = '10px';
  ctx.fillText('L U B E N S', padLeft, curY);

  curY += 56 * scale;
  ctx.font = '500 ' + Math.round(18 * scale) + 'px "Poppins", sans-serif';
  ctx.letterSpacing = '8px';
  ctx.fillStyle = '#94A3B8';
  ctx.fillText('— ARROYO —', padLeft + 6 * scale, curY);

  curY += 105 * scale;

  // 2.2 Subtítulo: VIVIENDA · PLANTA 9ª
  ctx.font = '600 ' + Math.round(18 * scale) + 'px "Poppins", sans-serif';
  ctx.letterSpacing = '2px';
  ctx.fillStyle = '#94A3B8';
  ctx.fillText('VIVIENDA · PLANTA 9ª', padLeft, curY);

  curY += 38 * scale;

  // 2.3 Título del Portal y Letra
  const { line1: mainLine1, line2: mainLine2 } = parseNavyBrochureTitles(unitIdentifier);

  ctx.font = '800 ' + Math.round(68 * scale) + 'px "Poppins", sans-serif';
  ctx.letterSpacing = '0px';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(mainLine1, padLeft, curY);

  curY += 76 * scale;

  if (mainLine2) {
    ctx.font = '800 ' + Math.round(68 * scale) + 'px "Poppins", sans-serif';
    ctx.fillStyle = '#60A5FA'; // Azul celeste claro para Letra
    ctx.fillText(mainLine2, padLeft, curY);
    curY += 86 * scale;
  } else {
    curY += 18 * scale;
  }

  // 2.4 Píldoras Badges (3 dorm.  2 baños  1 terraza)
  const pillY = curY;
  const pillH = 46 * scale;
  const drawPill = (txt: string, xPos: number) => {
    ctx.font = '600 ' + Math.round(19 * scale) + 'px "Poppins", sans-serif';
    const textW = ctx.measureText(txt).width;
    const pillW = textW + 30 * scale;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.beginPath();
    ctx.roundRect(xPos, pillY, pillW, pillH, 10 * scale);
    ctx.fill();
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText(txt, xPos + 15 * scale, pillY + 10 * scale);
    return pillW + 14 * scale;
  };

  let nextPillX = padLeft;
  nextPillX += drawPill(`${bedroomsCount} dorm.`, nextPillX);
  nextPillX += drawPill(`${bathroomsCount} baños`, nextPillX);
  nextPillX += drawPill(`${terracesCount} terraza`, nextPillX);

  curY += 84 * scale;

  // 2.5 Tabla de Estancias (Tipografía ampliada y contraste limpio)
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

  const rowHeight = effectiveRooms.length > 10 ? 38 * scale : 44 * scale;

  effectiveRooms.forEach((room: any, idx: number) => {
    const rowY = curY + idx * rowHeight;

    // Número
    ctx.textAlign = 'left';
    ctx.font = '600 ' + Math.round(21 * scale) + 'px "Poppins", sans-serif';
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(String(idx + 1), padLeft, rowY + 2 * scale);

    // Nombre de estancia
    ctx.font = '500 ' + Math.round(24 * scale) + 'px "Poppins", sans-serif';
    ctx.fillStyle = '#F1F5F9';
    const roomName = room.name || `Estancia ${idx + 1}`;
    ctx.fillText(roomName, padLeft + 44 * scale, rowY);

    // Superficie
    ctx.textAlign = 'right';
    ctx.font = '700 ' + Math.round(25 * scale) + 'px "Poppins", sans-serif';
    ctx.fillStyle = '#FFFFFF';
    const areaVal = room.areaSqMeters
      ? `${room.areaSqMeters.toFixed(2).replace('.', ',')} m²`
      : '— m²';
    ctx.fillText(areaVal, padRight, rowY);
  });

  curY += effectiveRooms.length * rowHeight + 36 * scale;

  // 2.6 Superficie Útil Total (Tarjeta limpia sin bordes ni líneas)
  const cardX = padLeft - 18 * scale;
  const cardW = (padRight - padLeft) + 36 * scale;
  const cardH = 278 * scale;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.beginPath();
  ctx.roundRect(cardX, curY, cardW, cardH, 24 * scale);
  ctx.fill();

  const cardInnerPadX = padLeft + 10 * scale;
  const cardInnerRight = padRight - 10 * scale;
  let cardY = curY + 28 * scale;

  ctx.textAlign = 'left';
  ctx.font = '700 ' + Math.round(18 * scale) + 'px "Poppins", sans-serif';
  ctx.letterSpacing = '2px';
  ctx.fillStyle = '#93C5FD';
  ctx.fillText('SUPERFICIE ÚTIL TOTAL', cardInnerPadX, cardY);

  cardY += 36 * scale;
  ctx.font = '800 ' + Math.round(80 * scale) + 'px "Poppins", sans-serif';
  ctx.letterSpacing = '0px';
  ctx.fillStyle = '#FFFFFF';
  const grandTotal = schedule.grandTotal > 0 ? schedule.grandTotal : 94.88;
  const numStr = grandTotal.toFixed(2).replace('.', ',');
  ctx.fillText(numStr, cardInnerPadX, cardY);

  // m² alineado visualmente junto a la base del número grande
  const numWidth = ctx.measureText(numStr).width;
  ctx.font = '700 ' + Math.round(36 * scale) + 'px "Poppins", sans-serif';
  ctx.fillStyle = '#93C5FD';
  ctx.fillText('m²', cardInnerPadX + numWidth + 14 * scale, cardY + 34 * scale);

  // Píldora inferior para Útil interior
  const subPillY = curY + cardH - 84 * scale;
  const subPillH = 58 * scale;
  ctx.fillStyle = 'rgba(10, 25, 41, 0.70)';
  ctx.beginPath();
  ctx.roundRect(cardX + 18 * scale, subPillY, cardW - 36 * scale, subPillH, 16 * scale);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.font = '500 ' + Math.round(22 * scale) + 'px "Poppins", sans-serif';
  ctx.fillStyle = '#CBD5E1';
  ctx.fillText('Útil interior', cardInnerPadX + 12 * scale, subPillY + 15 * scale);

  const interiorTotal = schedule.interiorTotal > 0 ? schedule.interiorTotal : 84.18;
  ctx.textAlign = 'right';
  ctx.font = '700 ' + Math.round(24 * scale) + 'px "Poppins", sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(`${interiorTotal.toFixed(2).replace('.', ',')} m²`, cardInnerRight - 12 * scale, subPillY + 14 * scale);

  ctx.textAlign = 'left';

  // 2.7 Pie del Sidebar: Comercializa Terravall & Teléfono
  const sidebarFooterY = height - 200 * scale;
  ctx.font = '700 ' + Math.round(18 * scale) + 'px "Poppins", sans-serif';
  ctx.letterSpacing = '2px';
  ctx.fillStyle = '#94A3B8';
  ctx.fillText('COMERCIALIZA', padLeft, sidebarFooterY);

  ctx.font = '900 ' + Math.round(28 * scale) + 'px "Poppins", sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.letterSpacing = '3px';
  ctx.fillText('TERRAVALL', padLeft, sidebarFooterY + 38 * scale);

  ctx.font = '900 ' + Math.round(48 * scale) + 'px "Poppins", sans-serif';
  ctx.letterSpacing = '0px';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(agencyPhone, padLeft, sidebarFooterY + 90 * scale);

  // 3. Columna Derecha: Plano en Marco Redondeado
  const planAreaX = sidebarWidth;
  const planAreaW = width - sidebarWidth;
  const bottomFooterH = 140 * scale; // Espacio inferior para notas y PROMUEVE
  const planAreaH = height - bottomFooterH;

  // Cuadro contenedor del plano con fondo tenue tenue y bordes redondeados (100% fiel a la plantilla)
  const boxMarginX = 60 * scale;
  const boxMarginY = 50 * scale;
  const boxX = planAreaX + boxMarginX;
  const boxY = boxMarginY;
  const boxW = planAreaW - boxMarginX * 2;
  const boxH = planAreaH - boxMarginY * 2;

  // Fondo sutil redondeado para enmarcar el plano
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 24 * scale);
  ctx.fill();

  // Calcular dimensiones del plano para que esté SIEMPRE 100% contenido dentro del recuadro
  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;
  const imgAspect = imgW / imgH;

  // Padding de seguridad para que el plano NUNCA toque ni se salga de los bordes del recuadro
  const padBox = 36 * scale;
  const maxAvailableW = boxW - padBox * 2;
  const maxAvailableH = boxH - padBox * 2;

  // Ajustar la escala de visualización del plano sin rebasar jamás los límites del recuadro (Hard Clamp)
  const baseFill = 0.95;
  const scaleMultiplier = (planScale || 1.0);
  const factor = Math.min(1.0, Math.max(0.5, (scaleMultiplier / 1.4) * baseFill));

  let drawW = maxAvailableW * factor;
  let drawH = drawW / imgAspect;

  if (drawH > maxAvailableH * factor) {
    drawH = maxAvailableH * factor;
    drawW = drawH * imgAspect;
  }

  // Clamping absoluto a maxAvailableW y maxAvailableH: NUNCA se saldrá del marco
  drawW = Math.min(drawW, maxAvailableW);
  drawH = Math.min(drawH, maxAvailableH);

  const drawX = boxX + (boxW - drawW) / 2;
  const drawY = boxY + (boxH - drawH) / 2;

  // Recortar dibujo al área del recuadro para garantizar contención 100% estricta
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 24 * scale);
  ctx.clip();
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
  ctx.restore();

  // 3.1 Pines Azules Numerados sobre el plano
  effectiveRooms.forEach((marker: any, idx: number) => {
    if (typeof marker.x !== 'number' || typeof marker.y !== 'number') return;
    const pinX = drawX + (marker.x / 100) * drawW;
    const pinY = drawY + (marker.y / 100) * drawH;
    const pinRadius = 26 * scale;

    ctx.fillStyle = markerBadgeColor;
    ctx.beginPath();
    ctx.arc(pinX, pinY, pinRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3.5 * scale;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 ' + Math.round(20 * scale) + 'px "Poppins", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(idx + 1), pinX, pinY + 1 * scale);
  });

  // 4. Pie de Página Inferior Derecho (Notas Legales + Promueve)
  const footerRightY = height - 90 * scale;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#94A3B8';
  ctx.font = '400 ' + Math.round(18 * scale) + 'px "Poppins", sans-serif';
  ctx.fillText('Plano orientativo, sin escala. Documento comercial no vinculante; las superficies son útiles estimadas y', boxX, footerRightY);
  ctx.fillText('pueden variar durante la ejecución de obra.', boxX, footerRightY + 28 * scale);

  // PROMUEVE ● LUBENS Proyecto S.L. alineado a la derecha
  const promueveX = width - boxMarginX - 420 * scale;
  ctx.font = '700 ' + Math.round(18 * scale) + 'px "Poppins", sans-serif';
  ctx.letterSpacing = '1px';
  ctx.fillStyle = '#64748B';
  ctx.fillText('PROMUEVE', promueveX, footerRightY + 4 * scale);

  ctx.font = '900 ' + Math.round(20 * scale) + 'px "Poppins", sans-serif';
  ctx.fillStyle = '#0F2338';
  ctx.fillText('● LUBENS Proyecto S.L.', promueveX + 130 * scale, footerRightY + 4 * scale);
}
