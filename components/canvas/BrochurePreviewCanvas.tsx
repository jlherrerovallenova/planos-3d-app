import React, { useEffect, useRef, useState } from 'react';
import { BrochureTemplate, RoomMarker } from '../../types';
import { generateBrochureCanvas } from '../../services/downloadHelper';

interface BrochurePreviewCanvasProps {
  imageSrc: string | null;
  projectTitle: string;
  unitIdentifier: string;
  orientation?: string | null;
  locationPlanSrc?: string | null;
  roomMarkers: RoomMarker[];
  customTotalUsefulArea?: number;
  planScale: number;
  brochureTemplate: BrochureTemplate;
  markerBadgeColor?: string;
  promotionLogo?: string | null;
  promotorLogo?: string | null;
  agencyLogo?: string | null;
  agencyPhone?: string | null;
}

// Imagen blanca 1x1 PNG para previsualizar cabecera y cuadro de superficies si aún no hay plano cargado
const BLANK_WHITE_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

const PREVIEW_W = 1754;
const PREVIEW_H = 1240;

/**
 * Renderiza la vista previa de la ficha comercial usando exactamente el mismo motor
 * (`generateBrochureCanvas`) que genera la exportación final en PNG y PDF.
 */
export function BrochurePreviewCanvas({
  imageSrc,
  projectTitle,
  unitIdentifier,
  orientation,
  locationPlanSrc,
  roomMarkers,
  customTotalUsefulArea,
  planScale,
  brochureTemplate,
  markerBadgeColor,
  promotionLogo,
  promotorLogo,
  agencyLogo,
  agencyPhone
}: BrochurePreviewCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hasRenderedOnce, setHasRenderedOnce] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const timer = window.setTimeout(async () => {
      const offscreen = await generateBrochureCanvas({
        imageSrc: imageSrc || BLANK_WHITE_PNG,
        projectTitle,
        markers: roomMarkers,
        markerBadgeColor,
        promotionLogo: promotionLogo || undefined,
        promotorLogo: promotorLogo || undefined,
        agencyLogo: agencyLogo || undefined,
        agencyPhone,
        unitIdentifier,
        orientation,
        locationPlanSrc,
        customTotalUsefulArea,
        planScale,
        brochureTemplate,
        width: PREVIEW_W,
        height: PREVIEW_H
      });

      if (cancelled || !offscreen) {
        if (offscreen) {
          offscreen.width = 0;
          offscreen.height = 0;
        }
        return;
      }

      const target = canvasRef.current;
      if (target) {
        const ctx = target.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, PREVIEW_W, PREVIEW_H);
          ctx.drawImage(offscreen, 0, 0, PREVIEW_W, PREVIEW_H);
          setHasRenderedOnce(true);
        }
      }

      offscreen.width = 0;
      offscreen.height = 0;
    }, 45);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    imageSrc,
    projectTitle,
    unitIdentifier,
    orientation,
    locationPlanSrc,
    roomMarkers,
    customTotalUsefulArea,
    planScale,
    brochureTemplate,
    markerBadgeColor,
    promotionLogo,
    promotorLogo,
    agencyLogo,
    agencyPhone
  ]);

  return (
    <div className="relative w-[1120px] max-w-[92vw] aspect-[297/210] bg-white rounded-2xl shadow-2xl overflow-hidden select-none my-4">
      <canvas
        ref={canvasRef}
        width={PREVIEW_W}
        height={PREVIEW_H}
        className="w-full h-full block"
      />
      {!hasRenderedOnce && (
        <div className="absolute inset-0 flex items-center justify-center bg-white/80 text-xs text-slate-500 font-medium">
          Generando vista previa exacta...
        </div>
      )}
      {!imageSrc && hasRenderedOnce && (
        <div className="absolute inset-0 left-[27.6%] flex items-center justify-center pointer-events-none">
          <span className="px-3 py-1.5 rounded-lg bg-slate-100/90 text-xs text-slate-400 font-medium">
            Sin plano cargado
          </span>
        </div>
      )}
    </div>
  );
}
