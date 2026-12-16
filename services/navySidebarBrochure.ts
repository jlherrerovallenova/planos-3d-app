/**
 * navySidebarBrochure.ts
 * Renderizado en alta resolución para la Ficha Comercial Lubens Azul Marino
 * Proporción exacta DIN A4 Horizontal (297 x 210 mm | 3508 x 2480 px a 300 DPI)
 */
import { categorizeRoomsForSchedule } from './roomSorter';
import { parseNavyBrochureTitles } from './navyTitleHelper';
import { getOrientationInfo } from './orientationHelper';
import { measurePlanContentBounds, computePlanLayoutInBox } from './planLayoutHelper';

export function drawNavySidebarBrochureCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  img: HTMLImageElement,
  options: {
    unitIdentifier?: string;
    orientation?: string | null;
    locationPlanImg?: HTMLImageElement | null;
    markers: any[];
    customTotalUsefulArea?: number;
    promotionLogo?: string | null;
    promotionLogoImg?: HTMLImageElement | null;
    promotorLogo?: string | null;
    promueveLogoImg?: HTMLImageElement | null;
    buildingSketchImg?: HTMLImageElement | null;
    energyRatingLogoImg?: HTMLImageElement | null;
    agencyLogo?: string | null;
    agencyLogoImg?: HTMLImageElement | null;
    agencyPhone?: string | null;
    markerBadgeColor?: string;
    planScale?: number;
  }
) {
  // Escala normalizada basada en ancho de 3508px (A4 horizontal a 300 DPI)
  const scale = width / 3508;

  const {
    unitIdentifier = 'Portal 9\nLetra A',
    orientation,
    locationPlanImg,
    markers = [],
    customTotalUsefulArea,
    promotionLogoImg,
    promueveLogoImg,
    buildingSketchImg,
    energyRatingLogoImg,
    agencyLogoImg,
    agencyPhone = '983 34 21 32',
    markerBadgeColor = '#0F2338',
    planScale = 1.0
  } = options;

  const schedule = categorizeRoomsForSchedule(markers as any, customTotalUsefulArea);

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
  let curY = 78 * scale;

  // Preparar lista de estancias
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

  const { line1: mainLine1, line2: mainLine2 } = parseNavyBrochureTitles(unitIdentifier);
  const rowHeight = effectiveRooms.length > 10 ? 46 * scale : 52 * scale;

  // 2.1 Título PORTAL 9 (mayúsculas azul claro) y Letra A (grande blanco) en Manrope
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = '600 ' + Math.round(31 * scale) + 'px "Manrope", "Poppins", sans-serif';
  ctx.letterSpacing = Math.round(6.5 * scale) + 'px';
  ctx.fillStyle = '#93B4D8';
  ctx.fillText(mainLine1.toUpperCase(), padLeft, curY);
  ctx.letterSpacing = '0px';

  curY += 40 * scale;

  if (mainLine2) {
    ctx.font = '700 ' + Math.round(92 * scale) + 'px "Manrope", "Poppins", sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(mainLine2, padLeft, curY);
    curY += 108 * scale;
  } else {
    curY += 20 * scale;
  }

  // Línea divisoria sutil bajo PORTAL 9 / Letra A
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.8 * scale;
  ctx.beginPath();
  ctx.moveTo(padLeft, curY);
  ctx.lineTo(padRight, curY);
  ctx.stroke();

  curY += 150 * scale; // Desplazar el conjunto estancias + superficies 1 cm hacia abajo

  // 2.5 Tabla de Estancias (Manrope 500, número en círculo fino y puntos guía)
  effectiveRooms.forEach((room: any, idx: number) => {
    const rowMidY = curY + idx * rowHeight + rowHeight * 0.42;

    // Círculo fino con número centrado
    const circleR = 19.5 * scale;
    const circleCX = padLeft + circleR;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 2.0 * scale;
    ctx.beginPath();
    ctx.arc(circleCX, rowMidY, circleR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '500 ' + Math.round(21 * scale) + 'px "Manrope", "Poppins", sans-serif';
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText(String(idx + 1), circleCX, rowMidY + 1 * scale);

    // Nombre de estancia (Manrope peso 500)
    const nameX = padLeft + circleR * 2 + 22 * scale;
    ctx.textAlign = 'left';
    ctx.font = '500 ' + Math.round(26 * scale) + 'px "Manrope", "Poppins", sans-serif';
    ctx.fillStyle = '#F1F5F9';
    const roomName = room.name || `Estancia ${idx + 1}`;
    const nameW = ctx.measureText(roomName).width;
    ctx.fillText(roomName, nameX, rowMidY);

    // Superficie a la derecha
    ctx.textAlign = 'right';
    ctx.font = '700 ' + Math.round(26 * scale) + 'px "Manrope", "Poppins", sans-serif';
    ctx.fillStyle = '#FFFFFF';
    const areaVal = room.areaSqMeters
      ? `${room.areaSqMeters.toFixed(2).replace('.', ',')} m²`
      : '— m²';
    const areaW = ctx.measureText(areaVal).width;
    ctx.fillText(areaVal, padRight, rowMidY);

    // Línea de puntos guía entre el nombre y la superficie
    const dotsStartX = nameX + nameW + 18 * scale;
    const dotsEndX = padRight - areaW - 18 * scale;
    if (dotsEndX > dotsStartX + 12 * scale) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.lineWidth = 2.0 * scale;
      ctx.setLineDash([2 * scale, 6 * scale]);
      ctx.beginPath();
      ctx.moveTo(dotsStartX, rowMidY + 6 * scale);
      ctx.lineTo(dotsEndX, rowMidY + 6 * scale);
      ctx.stroke();
      ctx.restore();
    }
  });

  ctx.textBaseline = 'top';
  curY += effectiveRooms.length * rowHeight + 28 * scale;

  // 2.6 Bloque de superficies totales (sin recuadro, estilo Manrope con separadores)
  const cardH = 228 * scale;
  const grandTotal = schedule.grandTotal > 0 ? schedule.grandTotal : 94.88;
  const interiorTotal = schedule.interiorTotal > 0 ? schedule.interiorTotal : 84.18;

  // Línea superior sólida sutil
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.8 * scale;
  ctx.beginPath();
  ctx.moveTo(padLeft, curY);
  ctx.lineTo(padRight, curY);
  ctx.stroke();

  // Fila 1: SUPERFICIE / ÚTIL INTERIOR + valor
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.font = '500 ' + Math.round(24 * scale) + 'px "Manrope", "Poppins", sans-serif';
  ctx.letterSpacing = Math.round(3.2 * scale) + 'px';
  ctx.fillStyle = '#93B4D8';
  ctx.fillText('SUPERFICIE', padLeft, curY + 28 * scale);
  ctx.fillText('ÚTIL INTERIOR', padLeft, curY + 60 * scale);
  ctx.letterSpacing = '0px';

  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.font = '600 ' + Math.round(38 * scale) + 'px "Manrope", "Poppins", sans-serif';
  ctx.fillStyle = '#F1F5F9';
  ctx.fillText(`${interiorTotal.toFixed(2).replace('.', ',')} m²`, padRight, curY + 60 * scale);

  // Línea intermedia punteada sutil
  const midDivY = curY + 114 * scale;
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = 2.0 * scale;
  ctx.setLineDash([2 * scale, 6 * scale]);
  ctx.beginPath();
  ctx.moveTo(padLeft, midDivY);
  ctx.lineTo(padRight, midDivY);
  ctx.stroke();
  ctx.restore();

  // Fila 2: SUPERFICIE / ÚTIL TOTAL + número grande y m² menor
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.font = '700 ' + Math.round(24 * scale) + 'px "Manrope", "Poppins", sans-serif';
  ctx.letterSpacing = Math.round(3.2 * scale) + 'px';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('SUPERFICIE', padLeft, curY + 140 * scale);
  ctx.fillText('ÚTIL TOTAL', padLeft, curY + 172 * scale);
  ctx.letterSpacing = '0px';

  const row2BaseY = curY + 198 * scale;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'right';
  ctx.font = '600 ' + Math.round(38 * scale) + 'px "Manrope", "Poppins", sans-serif';
  ctx.fillStyle = '#FFFFFF';
  const unitW = ctx.measureText(' m²').width;
  ctx.fillText(' m²', padRight, row2BaseY);

  ctx.font = '700 ' + Math.round(74 * scale) + 'px "Manrope", "Poppins", sans-serif';
  ctx.fillText(grandTotal.toFixed(2).replace('.', ','), padRight - unitW - 4 * scale, row2BaseY);

  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  // 2.7 Pie del Sidebar: Comercializa + Logo Terravall + Teléfono centrados en la franja azul
  const sidebarFooterY = height - 245 * scale;

  // 2.6b Perspectiva blanca del edificio centrada entre el cuadro de superficies y Terravall
  const cardBottomY = curY + cardH;
  if (buildingSketchImg && (buildingSketchImg.naturalWidth || buildingSketchImg.width) > 0) {
    const availTop = cardBottomY + 28 * scale;
    const availBot = sidebarFooterY - 28 * scale;
    const availH = availBot - availTop;
    const maxSketchW = (padRight - padLeft) + 20 * scale;
    const sketchAspect = (buildingSketchImg.naturalWidth || 1024) / (buildingSketchImg.naturalHeight || 571);
    let sketchW = maxSketchW;
    let sketchH = sketchW / sketchAspect;
    if (sketchH > availH * 0.88) {
      sketchH = availH * 0.88;
      sketchW = sketchH * sketchAspect;
    }
    if (sketchH > 60 * scale) {
      const sketchX = (sidebarWidth - sketchW) / 2;
      const sketchY = availTop + (availH - sketchH) / 2;
      ctx.drawImage(buildingSketchImg, sketchX, sketchY, sketchW, sketchH);
    }
  }
  const sidebarCenterX = sidebarWidth / 2;

  ctx.textAlign = 'center';
  ctx.font = '700 ' + Math.round(18 * scale) + 'px "Poppins", sans-serif';
  ctx.letterSpacing = '2px';
  ctx.fillStyle = '#94A3B8';
  ctx.fillText('COMERCIALIZA', sidebarCenterX, sidebarFooterY);

  if (agencyLogoImg && (agencyLogoImg.naturalWidth || agencyLogoImg.width) > 0) {
    const logoAspect = (agencyLogoImg.naturalWidth || 376) / (agencyLogoImg.naturalHeight || 100);
    const logoH = 104 * scale;
    const logoW = Math.min(padRight - padLeft, logoH * logoAspect);
    ctx.drawImage(agencyLogoImg, sidebarCenterX - logoW / 2, sidebarFooterY + 34 * scale, logoW, logoW / logoAspect);
  } else {
    ctx.font = '900 ' + Math.round(28 * scale) + 'px "Poppins", sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.letterSpacing = '3px';
    ctx.fillText('TERRAVALL', sidebarCenterX, sidebarFooterY + 38 * scale);
  }

  ctx.font = '900 ' + Math.round(48 * scale) + 'px "Poppins", sans-serif';
  ctx.letterSpacing = '0px';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(agencyPhone, sidebarCenterX, sidebarFooterY + 154 * scale);
  ctx.textAlign = 'left';

  // 3. Columna Derecha: Logo LUBENS ARROYO centrado arriba + Perspectiva + Plano
  const planAreaX = sidebarWidth;
  const planAreaW = width - sidebarWidth;
  const bottomFooterH = 140 * scale; // Espacio inferior para notas y PROMUEVE
  const planAreaH = height - bottomFooterH;

  // Logo LUBENS — ARROYO — en azul marino centrado en la zona superior derecha
  const rightCenterX = planAreaX + planAreaW / 2;
  if (promotionLogoImg && (promotionLogoImg.naturalWidth || promotionLogoImg.width) > 0) {
    const promoAspect = (promotionLogoImg.naturalWidth || 579) / (promotionLogoImg.naturalHeight || 175);
    const topPromoH = 148 * scale;
    const topPromoW = topPromoH * promoAspect;
    const topPromoX = rightCenterX - topPromoW / 2;
    const topPromoY = 54 * scale;
    ctx.drawImage(promotionLogoImg, topPromoX, topPromoY, topPromoW, topPromoH);
  }

  // Subtítulo centrado en dos líneas debajo de LUBENS ARROYO
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const ls1 = Math.round(7 * scale);
  ctx.font = '700 ' + Math.round(40 * scale) + 'px "Poppins", sans-serif';
  ctx.letterSpacing = ls1 + 'px';
  ctx.fillStyle = '#0F2338';
  ctx.fillText('FASE 1', rightCenterX + ls1 / 2, 238 * scale);

  const ls2 = Math.round(4.5 * scale);
  ctx.font = '600 ' + Math.round(23 * scale) + 'px "Poppins", sans-serif';
  ctx.letterSpacing = ls2 + 'px';
  ctx.fillStyle = '#475569';
  ctx.fillText('CALLE SEVERO OCHOA - TORRES QUEVEDO', rightCenterX + ls2 / 2, 292 * scale);
  ctx.letterSpacing = '0px';
  ctx.textAlign = 'left';

  // Calcular cotas reales de esquina superior derecha (ubicación + orientación) y logo energético inferior
  // ANTES de definir el área roja segura del plano, para garantizar contención y centrado estrictos.
  const locRightX = width - 68 * scale;
  const locTopY = 72 * scale;
  let locBottomY = locTopY;
  let locCenterX = locRightX - 180 * scale;
  let locMetrics: { x: number; y: number; w: number; h: number } | null = null;

  if (locationPlanImg && (locationPlanImg.naturalWidth || locationPlanImg.width) > 0) {
    const locW = locationPlanImg.naturalWidth || locationPlanImg.width;
    const locH = locationPlanImg.naturalHeight || locationPlanImg.height;
    const locAspect = locW / locH;
    const maxLocW = 760 * scale;
    const maxLocH = 450 * scale;

    let drawLocW = maxLocW;
    let drawLocH = drawLocW / locAspect;
    if (drawLocH > maxLocH) {
      drawLocH = maxLocH;
      drawLocW = drawLocH * locAspect;
    }
    const locX = locRightX - drawLocW;
    const locY = locTopY;
    locMetrics = { x: locX, y: locY, w: drawLocW, h: drawLocH };
    locBottomY = locY + drawLocH + 14 * scale;
    locCenterX = locX + drawLocW / 2;
  }

  const oriInfo = getOrientationInfo(orientation);
  const pillH = 52 * scale;
  let oriMetrics: { badgeText: string; compassR: number; gap: number; pillPadX: number; pillW: number; pillX: number; pillY: number } | null = null;
  if (oriInfo) {
    const badgeText = `ORIENTACIÓN: ${oriInfo.label.toUpperCase()}`;
    ctx.font = '700 ' + Math.round(22 * scale) + 'px "Poppins", sans-serif';
    const textW = ctx.measureText(badgeText).width;
    const compassR = 16 * scale;
    const gap = 14 * scale;
    const pillPadX = 24 * scale;
    const pillW = pillPadX * 2 + compassR * 2 + gap + textW;
    const pillX = locMetrics
      ? Math.min(locRightX - pillW, Math.max(planAreaX + 40 * scale, locCenterX - pillW / 2))
      : locRightX - pillW;
    const pillY = locMetrics ? locBottomY : locTopY;
    oriMetrics = { badgeText, compassR, gap, pillPadX, pillW, pillX, pillY };
  }

  const boxMarginX = 60 * scale;
  const rightEdgeX = width - boxMarginX;
  const promH = 96 * scale;
  const logoY = height - 118 * scale;
  const footerCenterY = logoY + promH / 2;

  const hasPromueveImg = Boolean(promueveLogoImg && (promueveLogoImg.naturalWidth || promueveLogoImg.width) > 0);
  const promAspect = hasPromueveImg
    ? (promueveLogoImg!.naturalWidth || 1024) / (promueveLogoImg!.naturalHeight || 210)
    : 1024 / 210;
  const promW = promH * promAspect;
  const promLogoX = rightEdgeX - promW;

  const hasEnergyLogo = Boolean(energyRatingLogoImg && (energyRatingLogoImg.naturalWidth || energyRatingLogoImg.width) > 0);
  const enH = 225 * scale;
  const enY = logoY - enH - 28 * scale;
  const enAspect = hasEnergyLogo
    ? (energyRatingLogoImg!.naturalWidth || 984) / (energyRatingLogoImg!.naturalHeight || 636)
    : 984 / 636;
  const enW = enH * enAspect;
  const enX = hasPromueveImg ? promLogoX + promW * 0.4844 - enW / 2 : rightEdgeX - enW;

  // Cuadro contenedor del plano centrado simétricamente en la sección blanca derecha:
  // Izquierda y derecha simétricas (4.5% de margen respecto a la sección blanca) | Arriba: debajo de cabecera y ubicación (555*scale) | Abajo: encima de nota legal (85.5%)
  const legalLeftX = sidebarWidth + 52 * scale;
  const sideMargin = planAreaW * 0.045;
  const boxX = planAreaX + sideMargin;
  const boxRight = width - sideMargin;
  const topRightBottomPx = oriMetrics
    ? oriMetrics.pillY + pillH
    : locMetrics
      ? locBottomY
      : 0;
  const boxY = Math.max(555 * scale, topRightBottomPx > 0 ? topRightBottomPx + 18 * scale : 555 * scale);
  const boxW = Math.max(400 * scale, boxRight - boxX);
  const safeBottomY = height * 0.855;
  const boxH = Math.max(200 * scale, safeBottomY - boxY);

  // Fondo sutil redondeado para enmarcar el plano
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 24 * scale);
  ctx.fill();

  // Calcular dimensiones del plano centrando el contenido útil real en la sección blanca
  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;
  const padBox = 24 * scale;
  const contentBounds = measurePlanContentBounds(img);
  const { drawX, drawY, drawW, drawH } = computePlanLayoutInBox({
    boxX,
    boxY,
    boxW,
    boxH,
    padX: padBox,
    padY: padBox,
    imgW,
    imgH,
    planScale,
    contentBounds,
    avoidBottomRight: hasEnergyLogo ? { x: enX - 18 * scale, y: enY - 12 * scale } : undefined
  });

  // Recortar dibujo y pines al área del recuadro para garantizar contención 100% estricta
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 24 * scale);
  ctx.clip();
  ctx.drawImage(img, drawX, drawY, drawW, drawH);

  // 3.1 Pines Azules Numerados sobre el plano
  effectiveRooms.forEach((marker: any, idx: number) => {
    if (typeof marker.x !== 'number' || typeof marker.y !== 'number') return;
    const pinX = drawX + (marker.x / 100) * drawW;
    const pinY = drawY + (marker.y / 100) * drawH;
    const pinRadius = 26 * scale;

    ctx.fillStyle = '#0F2338';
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
  ctx.restore();

  // 3.2 Esquina superior derecha: Plano de planta con sombra + Orientación
  if (locationPlanImg && locMetrics) {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(locationPlanImg, locMetrics.x, locMetrics.y, locMetrics.w, locMetrics.h);
    ctx.restore();
  }

  if (oriInfo && oriMetrics) {
    const { badgeText, compassR, gap, pillPadX, pillW, pillX, pillY } = oriMetrics;
    ctx.font = '700 ' + Math.round(22 * scale) + 'px "Poppins", sans-serif';

    ctx.fillStyle = '#F3F6FA';
    ctx.strokeStyle = 'rgba(15, 35, 56, 0.16)';
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, pillH / 2);
    ctx.fill();
    ctx.stroke();

    const cx = pillX + pillPadX + compassR;
    const cy = pillY + pillH / 2;
    ctx.strokeStyle = '#0F2338';
    ctx.lineWidth = 2.4 * scale;
    ctx.beginPath();
    ctx.arc(cx, cy, compassR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((oriInfo.angleDeg * Math.PI) / 180);
    ctx.fillStyle = '#0F2338';
    ctx.beginPath();
    ctx.moveTo(0, -compassR * 0.8);
    ctx.lineTo(compassR * 0.34, compassR * 0.1);
    ctx.lineTo(0, -compassR * 0.12);
    ctx.lineTo(-compassR * 0.34, compassR * 0.1);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#94A3B8';
    ctx.beginPath();
    ctx.moveTo(0, compassR * 0.8);
    ctx.lineTo(compassR * 0.34, -compassR * 0.05);
    ctx.lineTo(0, compassR * 0.15);
    ctx.lineTo(-compassR * 0.34, -compassR * 0.05);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#0F2338';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, pillX + pillPadX + compassR * 2 + gap, cy + 1 * scale);
  }

  // 4. Pie de Página Inferior Derecho (Certificación Energética A + Notas Legales + Promueve)
  if (hasEnergyLogo) {
    ctx.drawImage(energyRatingLogoImg!, enX, enY, enW, enH);
  }

  let promueveBlockLeftX = width - boxMarginX - 580 * scale;

  if (hasPromueveImg) {
    ctx.drawImage(promueveLogoImg!, promLogoX, logoY, promW, promH);

    ctx.font = '700 ' + Math.round(21 * scale) + 'px "Poppins", sans-serif';
    ctx.letterSpacing = '1px';
    ctx.fillStyle = '#64748B';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText('PROMUEVE', promLogoX - 20 * scale, footerCenterY);
    const labelW = ctx.measureText('PROMUEVE').width;
    promueveBlockLeftX = promLogoX - 20 * scale - labelW;
    ctx.letterSpacing = '0px';
  } else {
    const promueveX = width - boxMarginX - 480 * scale;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '700 ' + Math.round(21 * scale) + 'px "Poppins", sans-serif';
    ctx.letterSpacing = '1px';
    ctx.fillStyle = '#64748B';
    ctx.fillText('PROMUEVE', promueveX, footerCenterY);

    ctx.font = '900 ' + Math.round(26 * scale) + 'px "Poppins", sans-serif';
    ctx.fillStyle = '#0F2338';
    ctx.letterSpacing = '0px';
    ctx.fillText('● LUBENS Proyecto S.L.', promueveX + 150 * scale, footerCenterY);
    promueveBlockLeftX = promueveX;
  }

  // Nota legal ajustada en múltiples líneas dentro del ancho disponible sin solapar PROMUEVE
  const legalText =
    'Plano informativo sin carácter contractual, sujeto a modificaciones por exigencias técnicas, administrativas o de la Dirección de Obra durante el desarrollo del proyecto y la obtención de licencias. Las superficies útiles son provisionales hasta la concesión de la Licencia de Obras. El mobiliario, la jardinería y los elementos decorativos son ficticios y carecen de validez comercial.';
  const maxLegalW = Math.max(400 * scale, promueveBlockLeftX - legalLeftX - 48 * scale);

  const wrapCanvasLines = (text: string, maxW: number): string[] => {
    const words = text.split(' ');
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxW) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    return lines;
  };

  let legalFontPx = 15.5 * scale;
  let legalLines: string[] = [];
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#94A3B8';
  ctx.letterSpacing = '0px';

  while (legalFontPx >= 11 * scale) {
    ctx.font = '400 ' + Math.round(legalFontPx) + 'px "Poppins", sans-serif';
    legalLines = wrapCanvasLines(legalText, maxLegalW);
    if (legalLines.length <= 3) break;
    legalFontPx -= 0.75 * scale;
  }

  const legalLineH = legalFontPx * 1.28;
  const legalStartY = footerCenterY - ((legalLines.length - 1) * legalLineH) / 2;
  legalLines.forEach((line, idx) => {
    const yPos = legalStartY + idx * legalLineH;
    const isLastLine = idx === legalLines.length - 1;
    const words = line.trim().split(/\s+/);

    if (!isLastLine && words.length > 1) {
      const wordsW = words.reduce((acc, w) => acc + ctx.measureText(w).width, 0);
      const gapW = (maxLegalW - wordsW) / (words.length - 1);
      if (gapW >= 0 && gapW <= maxLegalW * 0.25) {
        let curX = legalLeftX;
        words.forEach((w) => {
          ctx.fillText(w, curX, yPos);
          curX += ctx.measureText(w).width + gapW;
        });
        return;
      }
    }
    ctx.fillText(line, legalLeftX, yPos);
  });
  ctx.textBaseline = 'top';
}
