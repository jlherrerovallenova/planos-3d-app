import React, { useEffect, useRef, useState } from 'react';
import { RoomMarker } from '../../types';
import {
  PlanContentBounds,
  computePlanLayoutInBox,
  measurePlanContentBounds
} from '../../services/planLayoutHelper';

interface BrochureScaledPlanProps {
  image: { base64: string; mimeType: string };
  planScale?: number;
  roomMarkers: RoomMarker[];
  padPx?: number;
  fallbackSize?: { w: number; h: number };
  avoidBottomRightRatio?: { x: number; y: number };
}

export function BrochureScaledPlan({
  image,
  planScale = 1.25,
  roomMarkers,
  padPx = 14,
  fallbackSize = { w: 680, h: 480 },
  avoidBottomRightRatio
}: BrochureScaledPlanProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>(fallbackSize);
  const [imgMeta, setImgMeta] = useState<{
    w: number;
    h: number;
    bounds: PlanContentBounds;
  } | null>(null);

  const imageSrc = `data:${image.mimeType};base64,${image.base64}`;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 20 && rect.height > 20) {
        setBoxSize({ w: rect.width, h: rect.height });
      }
    };

    updateSize();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateSize);
      observer.observe(el);
      return () => observer.disconnect();
    }
  }, []);

  const syncImageMeta = (el: HTMLImageElement | null) => {
    if (!el) return;
    const w = el.naturalWidth || el.width;
    const h = el.naturalHeight || el.height;
    if (w > 0 && h > 0) {
      setImgMeta({
        w,
        h,
        bounds: measurePlanContentBounds(el)
      });
    }
  };

  useEffect(() => {
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      syncImageMeta(imgRef.current);
    } else {
      setImgMeta(null);
    }
  }, [imageSrc]);

  const layout = imgMeta
    ? computePlanLayoutInBox({
        boxX: 0,
        boxY: 0,
        boxW: boxSize.w,
        boxH: boxSize.h,
        padX: padPx,
        padY: padPx,
        imgW: imgMeta.w,
        imgH: imgMeta.h,
        planScale,
        contentBounds: imgMeta.bounds,
        avoidBottomRight: avoidBottomRightRatio
          ? {
              x: boxSize.w * avoidBottomRightRatio.x,
              y: boxSize.h * avoidBottomRightRatio.y
            }
          : undefined
      })
    : null;

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 flex items-center justify-center overflow-hidden"
    >
      {layout ? (
        <div
          className="relative shrink-0 transition-all duration-200"
          style={{
            width: `${layout.drawW}px`,
            height: `${layout.drawH}px`,
            transform: `translate(${layout.offsetX}px, ${layout.offsetY}px)`
          }}
        >
          <img
            ref={imgRef}
            src={imageSrc}
            alt="Plano"
            onLoad={(e) => syncImageMeta(e.currentTarget)}
            className="w-full h-full block pointer-events-none select-none"
          />
          {roomMarkers.map((m, idx) => {
            if (typeof m.x !== 'number' || typeof m.y !== 'number') return null;
            return (
              <div
                key={m.id || idx}
                className="absolute w-5 h-5 rounded-full bg-[#0F2338] text-white flex items-center justify-center text-[10px] font-bold shadow-sm -translate-x-1/2 -translate-y-1/2 border border-white pointer-events-none"
                style={{ left: `${m.x}%`, top: `${m.y}%` }}
              >
                {idx + 1}
              </div>
            );
          })}
        </div>
      ) : (
        <img
          ref={imgRef}
          src={imageSrc}
          alt="Plano"
          onLoad={(e) => syncImageMeta(e.currentTarget)}
          className="object-contain max-w-full max-h-full opacity-0 pointer-events-none select-none"
        />
      )}
    </div>
  );
}
