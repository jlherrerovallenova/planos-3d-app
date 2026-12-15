import { parseNavyBrochureTitles } from '../services/navyTitleHelper';
import { getOrientationInfo } from '../services/orientationHelper';
import React, { useState, useRef, useEffect } from 'react';
import { RoomMarker, DefectMark, RenderHistoryItem, FurnitureItem, BrochureTemplate, RenderConfig } from '../types';
import { SurfaceScheduleTable } from './SurfaceScheduleTable';
import { categorizeRoomsForSchedule } from '../services/roomSorter';
import { DEFAULT_PROMOTION_LOGO, DEFAULT_PROMOTION_LOGO_NAVY } from '../services/defaultPromotionLogo';
import { DEFAULT_AGENCY_LOGO, DEFAULT_AGENCY_LOGO_WHITE } from '../services/defaultAgencyLogo';
import { DEFAULT_PROMUEVE_LOGO } from '../services/defaultPromueveLogo';
import { DEFAULT_BUILDING_SKETCH } from '../services/defaultBuildingSketch';
import { DEFAULT_ENERGY_RATING_LOGO } from '../services/defaultEnergyRatingLogo';
import { FurnitureLayer } from './canvas/FurnitureLayer';
import { BrochureScaledPlan } from './canvas/BrochureScaledPlan';
import { RenderConfigCard } from './canvas/RenderConfigCard';

export type CanvasViewMode = 'plano' | 'amueblado' | 'comparar' | 'ficha';

interface ClaudeCanvasProps {
  sourceImage: { base64: string; mimeType: string; name?: string } | null;
  renderedResult: { base64: string; mimeType: string } | null;
  isGenerating: boolean;
  roomMarkers: RoomMarker[];
  activeMarkerId: string | null;
  onSelectMarker: (id: string | null) => void;
  isPinningMode: boolean;
  onCanvasClickToPositionMarker?: (x: number, y: number) => void;
  onUpdateMarkerPosition?: (id: string, x: number, y: number) => void;
  // Inpainting / Marcar zona con error
  isPaintingMode: boolean;
  onTogglePaintingMode: () => void;
  brushSize: number;
  onChangeBrushSize: (size: number) => void;
  paintedStrokes: { id: string; points: { x: number; y: number }[] }[];
  onAddStroke: (stroke: { id: string; points: { x: number; y: number }[] }) => void;
  onClearStrokes: () => void;
  activeDefectMark?: DefectMark | null;
  onSetDefectMark?: (mark: DefectMark | null) => void;
  onAnnotationComplete?: (prefill: string) => void;
  // Versiones e historial
  history: RenderHistoryItem[];
  currentVersion: number;
  onSelectVersion: (item: RenderHistoryItem) => void;
  activeRenderConfig?: RenderConfig;
  onCloneRenderStyle?: (configToClone: RenderConfig) => void;
  // Datos del proyecto y cartela
  projectTitle: string;
  unitIdentifier: string;
  orientation?: string | null;
  locationPlanSrc?: string | null;
  brochureTemplate?: BrochureTemplate;
  brochurePlanScale?: number;
  // Mobiliario interactivo (Mover, Rotar, Eliminar)
  furnitureItems: FurnitureItem[];
  selectedFurnitureId: string | null;
  onSelectFurniture: (id: string | null) => void;
  onUpdateFurniture: (id: string, updates: Partial<FurnitureItem>) => void;
  onDeleteFurniture: (id: string) => void;
  // Control de vista
  viewMode: CanvasViewMode;
  onChangeViewMode: (mode: CanvasViewMode) => void;
  // Acciones
  onDropFile?: (file: File) => void;
  onUploadFile?: () => void;
  onEraseAtPoint?: (x: number, y: number) => void;
  isEraserMode?: boolean;
  pendingPinCoords?: { x: number; y: number } | null;
  onExportClick?: () => void;
}

export function ClaudeCanvas({
  sourceImage,
  renderedResult,
  isGenerating,
  roomMarkers,
  activeMarkerId,
  onSelectMarker,
  isPinningMode,
  onCanvasClickToPositionMarker,
  onUpdateMarkerPosition,
  pendingPinCoords,
  isPaintingMode,
  onTogglePaintingMode,
  brushSize,
  onChangeBrushSize,
  paintedStrokes,
  onAddStroke,
  onClearStrokes,
  activeDefectMark,
  onSetDefectMark,
  onAnnotationComplete,
  history,
  currentVersion,
  onSelectVersion,
  activeRenderConfig,
  onCloneRenderStyle,
  projectTitle,
  unitIdentifier,
  orientation,
  locationPlanSrc,
  brochureTemplate = 'lubens_navy_sidebar',
  brochurePlanScale = 1.25,
  furnitureItems,
  selectedFurnitureId,
  onSelectFurniture,
  onUpdateFurniture,
  onDeleteFurniture,
  viewMode,
  onChangeViewMode,
  onDropFile,
  onExportClick,
  onUploadFile,
  onEraseAtPoint,
  isEraserMode = false
}: ClaudeCanvasProps) {
  const [zoomLevel, setZoomLevel] = useState<number>(0.85);
  const [splitSliderPosition, setSplitSliderPosition] = useState<number>(50);
  const [isDraggingSlider, setIsDraggingSlider] = useState<boolean>(false);
  const [draggingMarkerId, setDraggingMarkerId] = useState<string | null>(null);

  // Herramienta de anotación de error: pincel o pin puntual
  const [annotationTool, setAnnotationTool] = useState<'brush' | 'pin'>('brush');
  const [showRenderConfigPanel, setShowRenderConfigPanel] = useState<boolean>(false);

  const activeHistoryItem = renderedResult
    ? history.find((h) => h.base64 === renderedResult.base64)
    : undefined;
  const inspectedConfig = activeHistoryItem?.config || activeRenderConfig;

  // Trazo actual de brocha
  const [currentStroke, setCurrentStroke] = useState<{ x: number; y: number }[]>([]);
  const isDrawingStrokeRef = useRef<boolean>(false);
  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);

  // Zoom handlers
  const handleZoomIn = () => setZoomLevel((prev) => Math.min(prev + 0.1, 2.5));
  const handleZoomOut = () => setZoomLevel((prev) => Math.max(prev - 0.1, 0.3));
  const handleResetZoom = () => setZoomLevel(0.85);

  // Encontrar la estancia más cercana a unas coordenadas porcentuales (0-100)
  const findNearestRoom = (x: number, y: number) => {
    if (!roomMarkers || roomMarkers.length === 0) return null;
    let closest = roomMarkers[0];
    let minDist = 999999;
    roomMarkers.forEach((m) => {
      const dist = Math.hypot(m.x - x, m.y - y);
      if (dist < minDist) {
        minDist = dist;
        closest = m;
      }
    });
    return closest;
  };

  // Arrastre y click en canvas
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!imageRef.current) return;
    const rect = imageRef.current.getBoundingClientRect();
    const x = Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)) * 10) / 10;
    const y = Math.round(Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100)) * 10) / 10;

    // Prioridad 1: Si está en modo colocar pin de estancia en el plano
    if (isPinningMode && onCanvasClickToPositionMarker) {
      e.preventDefault();
      e.stopPropagation();
      onCanvasClickToPositionMarker(x, y);
      return;
    }

    // Prioridad 2: Si está en modo borrador de textos
    if (isEraserMode && onEraseAtPoint) {
      onEraseAtPoint(x, y);
      return;
    }

    // Prioridad 3: Si está en modo SEÑALAR ERROR / MARCAR ZONA
    if (isPaintingMode) {
      if (annotationTool === 'pin') {
        const nearest = findNearestRoom(x, y);
        const mark: DefectMark = {
          id: `defect_${Date.now()}`,
          type: 'pin',
          x,
          y,
          color: '#ef4444',
          roomName: nearest?.name
        };
        if (onSetDefectMark) onSetDefectMark(mark);
        if (onAnnotationComplete) {
          onAnnotationComplete(`En el área señalada${nearest ? ` (${nearest.name})` : ''}: `);
        }
        return;
      }

      // Modo pincel
      isDrawingStrokeRef.current = true;
      setCurrentStroke([{ x, y }]);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!imageRef.current) return;
    const rect = imageRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));

    // Arrastrando marcador existente
    if (draggingMarkerId && onUpdateMarkerPosition) {
      onUpdateMarkerPosition(draggingMarkerId, x, y);
      return;
    }

    // Pintando trazo de error
    if (isPaintingMode && isDrawingStrokeRef.current) {
      setCurrentStroke((prev) => [...prev, { x, y }]);
    }

    // Moviendo slider de comparar
    if (isDraggingSlider) {
      const containerRect = canvasContainerRef.current?.getBoundingClientRect();
      if (containerRect) {
        const sliderX = Math.max(0, Math.min(100, ((e.clientX - containerRect.left) / containerRect.width) * 100));
        setSplitSliderPosition(sliderX);
      }
    }
  };

  const handlePointerUp = () => {
    if (isPaintingMode && isDrawingStrokeRef.current && currentStroke.length > 0) {
      onAddStroke({
        id: `stroke_${Date.now()}`,
        points: currentStroke
      });
      // Detectar estancia promedio del trazo
      const avgX = currentStroke.reduce((s, p) => s + p.x, 0) / currentStroke.length;
      const avgY = currentStroke.reduce((s, p) => s + p.y, 0) / currentStroke.length;
      const nearest = findNearestRoom(avgX, avgY);
      if (onAnnotationComplete) {
        onAnnotationComplete(`En la zona marcada${nearest ? ` (${nearest.name})` : ''}: `);
      }
      setCurrentStroke([]);
    }
    isDrawingStrokeRef.current = false;
    setDraggingMarkerId(null);
    setIsDraggingSlider(false);
  };

  // Convertir puntos porcentuales a path SVG
  const strokeToPath = (pts: { x: number; y: number }[]) => {
    if (pts.length === 0) return '';
    return pts.reduce((acc, p, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`, '');
  };

  // Imagen activa a renderizar
  const currentImageSrc =
    viewMode === 'amueblado' && renderedResult
      ? `data:${renderedResult.mimeType};base64,${renderedResult.base64}`
      : sourceImage
      ? `data:${sourceImage.mimeType};base64,${sourceImage.base64}`
      : null;

  return (
    <div
      ref={canvasContainerRef}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      className="relative flex-1 w-full h-full blueprint-grid flex flex-col items-center justify-center overflow-hidden select-none"
    >
      {/* 1. Selector flotante superior de Vistas [ Plano | Amueblado | Comparar | Ficha ] + [ Señalar Error ] */}
      <div className="absolute top-4 z-30 flex items-center gap-2">
        {/* Píldora de Vistas */}
        <div className="flex items-center bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-full p-1 shadow-md">
          {(
            [
              { id: 'plano', label: 'Plano' },
              { id: 'amueblado', label: 'Amueblado' },
              { id: 'comparar', label: 'Comparar' },
              { id: 'ficha', label: 'Ficha' }
            ] as const
          ).map((tab) => {
            const isActive = viewMode === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onChangeViewMode(tab.id)}
                className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                  isActive
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {(renderedResult || sourceImage) && onExportClick && (
          <button
            onClick={onExportClick}
            className="px-3.5 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-md bg-white/95 backdrop-blur-md border border-slate-200/90 text-slate-700 hover:text-blue-600 hover:border-blue-300"
            title="Guardar imagen amueblada o exportar ficha comercial"
          >
            <span className="material-symbols-outlined text-[17px] text-blue-600">
              download
            </span>
            <span>Guardar / Exportar</span>
          </button>
        )}

        {renderedResult && viewMode === 'amueblado' && inspectedConfig && (
          <button
            onClick={() => setShowRenderConfigPanel((prev) => !prev)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-md ${
              showRenderConfigPanel
                ? 'bg-[#0B253A] text-white ring-2 ring-[#0B253A]/30'
                : 'bg-white/95 backdrop-blur-md border border-slate-200/90 text-slate-700 hover:text-[#0B253A] hover:border-slate-300'
            }`}
            title="Ver estilo, interiorismo, gama de color y calidades de este render"
          >
            <span className="material-symbols-outlined text-[17px]">info</span>
            <span>Config. render</span>
          </button>
        )}

        {/* Botón Destacado: Señalar Error / Marcar Zona */}
        {(sourceImage || renderedResult) && (
          <button
            onClick={onTogglePaintingMode}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-md ${
              isPaintingMode
                ? 'bg-rose-600 text-white ring-2 ring-rose-400 animate-pulse'
                : activeDefectMark || paintedStrokes.length > 0
                ? 'bg-rose-50 text-rose-700 border border-rose-300'
                : 'bg-white/95 backdrop-blur-md border border-slate-200/90 text-slate-700 hover:text-rose-600 hover:border-rose-300'
            }`}
            title="Haz clic para marcar o pintar una zona con error a corregir"
          >
            <span className="material-symbols-outlined text-[17px] text-rose-500">
              {isPaintingMode ? 'draw' : 'edit_location_alt'}
            </span>
            <span>
              {isPaintingMode
                ? 'Marcando error en plano...'
                : activeDefectMark || paintedStrokes.length > 0
                ? 'Zona de error señalada'
                : 'Señalar Error / Zona'}
            </span>
            {(activeDefectMark || paintedStrokes.length > 0) && (
              <span className="w-2 h-2 rounded-full bg-rose-500" />
            )}
          </button>
        )}
      </div>

      {/* 1.1 Barra Flotante de Herramientas de Anotación (Pincel vs Pin) */}
      {isPaintingMode && (
        <div className="absolute top-16 z-30 flex items-center gap-2 bg-slate-900/95 backdrop-blur-md text-white border border-slate-700/80 rounded-2xl px-3 py-1.5 shadow-xl text-xs animate-fadeIn">
          <span className="text-slate-400 font-medium text-[11px] mr-1">Herramienta:</span>
          <button
            onClick={() => setAnnotationTool('brush')}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition ${
              annotationTool === 'brush' ? 'bg-rose-600 text-white shadow-xs' : 'hover:bg-slate-800 text-slate-300'
            }`}
          >
            <span className="material-symbols-outlined text-[15px]">brush</span>
            <span>Pincel</span>
          </button>
          <button
            onClick={() => setAnnotationTool('pin')}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition ${
              annotationTool === 'pin' ? 'bg-rose-600 text-white shadow-xs' : 'hover:bg-slate-800 text-slate-300'
            }`}
          >
            <span className="material-symbols-outlined text-[15px]">pin_drop</span>
            <span>Pin puntual</span>
          </button>

          {annotationTool === 'brush' && (
            <div className="flex items-center gap-2 pl-2 border-l border-slate-700">
              <span className="text-[11px] text-slate-400">Grosor:</span>
              <input
                type="range"
                min={10}
                max={60}
                value={brushSize}
                onChange={(e) => onChangeBrushSize(parseInt(e.target.value))}
                className="w-16 accent-rose-500 h-1 bg-slate-700 rounded cursor-pointer"
              />
            </div>
          )}

          <div className="w-[1px] h-4 bg-slate-700 mx-1" />

          <button
            onClick={() => {
              onClearStrokes();
              if (onSetDefectMark) onSetDefectMark(null);
            }}
            className="text-slate-300 hover:text-white hover:bg-slate-800 px-2 py-1 rounded cursor-pointer transition text-[11px]"
            title="Borrar marcas y empezar de nuevo"
          >
            Limpiar
          </button>

          <button
            onClick={onTogglePaintingMode}
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 rounded-lg font-bold cursor-pointer transition shadow-xs flex items-center gap-1"
          >
            <span className="material-symbols-outlined text-[14px]">check</span>
            <span>Listo</span>
          </button>
        </div>
      )}

      {/* 2. Área Principal de Presentación del Plano */}
      <div
        className="relative max-w-full max-h-full flex items-center justify-center p-8 transition-transform duration-150 ease-out"
        style={{ transform: `scale(${zoomLevel})` }}
      >
        {currentImageSrc ? (
          <div
            className={`relative bg-white shadow-2xl rounded-sm ${viewMode === 'ficha' ? 'p-0 border-0 bg-transparent shadow-none max-h-none max-w-none' : 'p-4 border border-slate-200/80 max-h-[75vh] max-w-[80vw]'} flex items-center justify-center ${
              isPaintingMode || isPinningMode ? 'cursor-crosshair' : 'cursor-default'
            }`}
            onPointerDown={handlePointerDown}
          >
            {/* Si está en modo Comparar (Split Slider) */}
            {viewMode === 'comparar' && renderedResult && sourceImage ? (
              <div className="relative overflow-hidden select-none" style={{ maxHeight: '72vh' }}>
                {/* Imagen Base (Plano) */}
                <img
                  ref={imageRef}
                  src={`data:${sourceImage.mimeType};base64,${sourceImage.base64}`}
                  alt="Plano Base"
                  className="max-h-[72vh] max-w-full object-contain pointer-events-none block"
                />

                {/* Imagen Amueblada superpuesta recortada por el slider */}
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{ width: `${splitSliderPosition}%` }}
                >
                  <img
                    src={`data:${renderedResult.mimeType};base64,${renderedResult.base64}`}
                    alt="Plano Amueblado"
                    className="max-h-[72vh] max-w-none object-contain pointer-events-none block"
                    style={{
                      width: imageRef.current ? `${imageRef.current.clientWidth}px` : '100%',
                      height: imageRef.current ? `${imageRef.current.clientHeight}px` : '100%'
                    }}
                  />
                </div>

                {/* Línea divisoria del slider */}
                <div
                  className="absolute top-0 bottom-0 w-1 bg-white shadow-lg cursor-ew-resize z-40 flex items-center justify-center"
                  style={{ left: `${splitSliderPosition}%` }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setIsDraggingSlider(true);
                  }}
                >
                  <div className="w-6 h-6 rounded-full bg-slate-900 border-2 border-white text-white flex items-center justify-center shadow-md">
                    <span className="material-symbols-outlined text-[14px]">code</span>
                  </div>
                </div>
              </div>
            ) : viewMode === 'ficha' ? (
              /* Vista Ficha Comercial Interactiva según plantilla seleccionada */
              (() => {
                const schedule = categorizeRoomsForSchedule(roomMarkers || []);
                const allRooms = [];
                if (schedule.interiorRooms && schedule.interiorRooms.length > 0) {
                  allRooms.push(...schedule.interiorRooms);
                }
                if (schedule.exteriorRooms && schedule.exteriorRooms.length > 0) {
                  allRooms.push(...schedule.exteriorRooms);
                }

                const effectiveRooms = allRooms.length > 0 ? allRooms : [
                  { id: '1', name: 'Salón - Comedor - Cocina', areaSqMeters: 30.80 },
                  { id: '2', name: 'Dormitorio Principal', areaSqMeters: 12.79 },
                  { id: '3', name: 'Dormitorio 2', areaSqMeters: 10.30 },
                  { id: '4', name: 'Dormitorio 3', areaSqMeters: 10.74 },
                  { id: '5', name: 'Baño Principal', areaSqMeters: 4.34 },
                  { id: '6', name: 'Aseo', areaSqMeters: 3.59 },
                  { id: '7', name: 'Pasillo / Distribuidor', areaSqMeters: 7.49 },
                  { id: '8', name: 'Vestíbulo', areaSqMeters: 4.13 },
                  { id: '9', name: 'Terraza', areaSqMeters: 10.70 }
                ];

                const activeImage = renderedResult || sourceImage;
                const interiorTotal = schedule.interiorTotal > 0 ? schedule.interiorTotal : 84.18;
                const grandTotal = schedule.grandTotal > 0 ? schedule.grandTotal : 94.88;

                let bedCount = 0;
                let bathCount = 0;
                let terrCount = 0;
                (roomMarkers || []).forEach((m) => {
                  const n = (m.name || '').toLowerCase();
                  if (n.includes('dormitorio') || n.includes('habitacion')) bedCount++;
                  else if (n.includes('baño') || n.includes('bano') || n.includes('aseo')) bathCount++;
                  else if (n.includes('terraza') || n.includes('balcon') || n.includes('porche')) terrCount++;
                });

                // Si la plantilla es Azul Marino (Dark Sidebar)
                if (brochureTemplate === 'lubens_navy_sidebar') {
                  const parts = (unitIdentifier || 'Portal 9 · Letra A').replace('·', '\n').split('\n');
                  const pLine1 = parts[0]?.trim() || 'Portal 9';
                  const pLine2 = parts[1]?.trim() || 'Letra A';

                  return (
                    <div className="w-[1120px] max-w-[92vw] aspect-[297/210] bg-white rounded-2xl shadow-2xl overflow-hidden font-poppins flex select-none my-4">
                      {/* Sidebar Azul Marino */}
                      <div className="w-[310px] bg-[#0F2338] text-white p-6 flex flex-col justify-between shrink-0 overflow-hidden border-0">
                        {/* Bloque superior: PORTAL 9 + Letra A + separador + Estancias (Manrope 500) + Superficie */}
                        <div className="font-manrope">
                          <div className="text-[11.5px] font-semibold uppercase tracking-[0.22em] text-[#93B4D8] leading-tight">
                            {pLine1}
                          </div>
                          <div className="text-[35px] font-bold text-white leading-none tracking-tight mt-1">
                            {pLine2}
                          </div>

                          <div className="border-b border-white/15 my-4" />

                          {/* Tabla de estancias en Manrope peso 500 con círculos y puntos guía */}
                          <div className="space-y-2 pt-9">
                            {effectiveRooms.map((room, idx) => (
                              <div key={room.id || idx} className="flex items-center gap-2.5 py-0.5">
                                <span className="w-[21px] h-[21px] rounded-full border border-white/40 flex items-center justify-center text-[10.5px] font-medium text-white/90 shrink-0 tabular-nums leading-none">
                                  {idx + 1}
                                </span>
                                <span className="text-[13px] font-medium text-slate-100 leading-snug shrink-0 max-w-[148px] truncate">
                                  {room.name}
                                </span>
                                <span className="flex-1 min-w-[10px] border-b border-dotted border-white/25 translate-y-[2px]" />
                                <span className="text-[13px] font-bold text-white tabular-nums shrink-0">
                                  {room.areaSqMeters ? `${room.areaSqMeters.toFixed(2).replace('.', ',')} m²` : '— m²'}
                                </span>
                              </div>
                            ))}
                          </div>

                          {/* Bloque de superficies totales (sin recuadro, estilo Manrope con separadores) */}
                          <div className="mt-4 pt-3.5 border-t border-white/15 font-manrope">
                            <div className="flex justify-between items-center gap-2">
                              <div className="text-[10.5px] font-medium uppercase tracking-[0.14em] text-[#93B4D8] leading-[1.35]">
                                <div>SUPERFICIE</div>
                                <div>ÚTIL INTERIOR</div>
                              </div>
                              <div className="text-[15.5px] font-semibold text-slate-100 tabular-nums whitespace-nowrap">
                                {interiorTotal.toFixed(2).replace('.', ',')} m²
                              </div>
                            </div>

                            <div className="border-b border-dotted border-white/20 my-3" />

                            <div className="flex justify-between items-center gap-2">
                              <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-white leading-[1.35]">
                                <div>SUPERFICIE</div>
                                <div>ÚTIL TOTAL</div>
                              </div>
                              <div className="text-white font-bold tabular-nums whitespace-nowrap flex items-baseline gap-1 leading-none">
                                <span className="text-[28px] tracking-tight">
                                  {grandTotal.toFixed(2).replace('.', ',')}
                                </span>
                                <span className="text-[15px] font-semibold">m²</span>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Perspectiva blanca del edificio centrada en el hueco de la franja azul */}
                        <div className="flex-1 flex items-center justify-center py-3 min-h-0">
                          <img
                            src={DEFAULT_BUILDING_SKETCH}
                            alt="Edificio Lubens Arroyo"
                            className="w-full max-h-[155px] object-contain opacity-95 select-none pointer-events-none"
                          />
                        </div>

                        {/* Pie del Sidebar: Comercializa + Logo Terravall + Teléfono centrados en la franja azul */}
                        <div className="shrink-0 flex flex-col items-center text-center w-full">
                          <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                            COMERCIALIZA
                          </div>
                          <img
                            src={DEFAULT_AGENCY_LOGO_WHITE}
                            alt="TERRAVALL Servicios Inmobiliarios"
                            className="h-11 w-auto object-contain select-none pointer-events-none"
                          />
                          <div className="text-2xl font-black text-white mt-2 tracking-wide tabular-nums">
                            983 34 21 32
                          </div>
                        </div>
                      </div>

                      {/* Área Derecha: Logo Lubens centrado arriba + Plano sombra esquina sup. derecha + Orientación + Plano + Pie Legal */}
                      <div className="flex-1 p-6 bg-white flex flex-col justify-between overflow-hidden relative">
                        {/* Bloque superior: título centrado + ubicación/orientación */}
                        <div className="relative w-full shrink-0 min-h-[124px] flex justify-end items-start">
                          <div className="absolute left-1/2 -translate-x-1/2 top-0 pt-0.5 pb-1 z-10 text-center flex flex-col items-center pointer-events-none">
                            <img
                              src={DEFAULT_PROMOTION_LOGO_NAVY}
                              alt="LUBENS — ARROYO —"
                              className="h-14 w-auto object-contain select-none pointer-events-none"
                            />
                            <div className="mt-3.5 space-y-1.5 leading-tight flex flex-col items-center">
                              <div className="text-[14px] font-bold tracking-[0.22em] pl-[0.22em] text-[#0F2338] uppercase text-center">
                                FASE 1
                              </div>
                              <div className="text-[10px] font-semibold tracking-[0.14em] pl-[0.14em] text-slate-600 uppercase text-center whitespace-nowrap">
                                CALLE SEVERO OCHOA - TORRES QUEVEDO
                              </div>
                            </div>
                          </div>

                          {/* Esquina superior derecha: Plano de planta con sombra + Orientación con brújula */}
                          {(locationPlanSrc || orientation) && (() => {
                            const oriInfo = getOrientationInfo(orientation);
                            return (
                              <div className="relative z-20 flex flex-col items-center gap-1.5 pointer-events-none select-none max-w-[242px]">
                                {locationPlanSrc && (
                                  <img
                                    src={locationPlanSrc}
                                    alt="Plano con sombra de ubicación"
                                    className="max-w-[238px] max-h-[144px] w-auto h-auto object-contain mix-blend-multiply"
                                  />
                                )}
                                {oriInfo && (
                                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0F2338]/5 border border-[#0F2338]/15">
                                    <svg
                                      viewBox="0 0 24 24"
                                      className="w-4 h-4 shrink-0"
                                      aria-hidden="true"
                                    >
                                      <circle cx="12" cy="12" r="9.5" fill="none" stroke="#0F2338" strokeWidth="1.5" />
                                      <g transform={`rotate(${oriInfo.angleDeg} 12 12)`}>
                                        <polygon points="12,3.5 14.4,12 12,10.5 9.6,12" fill="#0F2338" />
                                        <polygon points="12,20.5 14.4,12 12,13.5 9.6,12" fill="#94A3B8" />
                                      </g>
                                    </svg>
                                    <span className="text-[10px] font-bold tracking-wide text-[#0F2338] uppercase whitespace-nowrap">
                                      Orientación: {oriInfo.label}
                                    </span>
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </div>

                        {/* Área segura del plano: centrada horizontalmente en la sección blanca evitando cabecera, Orientación y sello A */}
                        <div className="absolute top-[22.5%] bottom-[14.5%] left-[4.5%] right-[4.5%] bg-white rounded-2xl flex items-center justify-center overflow-hidden">
                          {activeImage ? (
                            <BrochureScaledPlan
                              image={activeImage}
                              planScale={brochurePlanScale}
                              roomMarkers={roomMarkers}
                              padPx={8}
                              fallbackSize={{ w: 720, h: 480 }}
                              avoidBottomRightRatio={{ x: 0.85, y: 0.86 }}
                            />
                          ) : (
                            <p className="text-xs text-slate-400 font-medium">Sin plano cargado</p>
                          )}
                        </div>

                        {/* Pie Legal Derecho */}
                        <div className="pt-3 flex justify-between items-center text-slate-400 gap-4 shrink-0">
                          <p className="flex-1 min-w-0 text-[clamp(6px,0.62vw,7.5px)] leading-snug text-justify">
                            Plano informativo sin carácter contractual, sujeto a modificaciones por exigencias técnicas, administrativas o de la Dirección de Obra durante el desarrollo del proyecto y la obtención de licencias. Las superficies útiles son provisionales hasta la concesión de la Licencia de Obras. El mobiliario, la jardinería y los elementos decorativos son ficticios y carecen de validez comercial.
                          </p>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className="font-bold text-slate-500 text-[11px] uppercase tracking-wider">PROMUEVE</span>
                            <div className="relative shrink-0">
                              <img
                                src={DEFAULT_ENERGY_RATING_LOGO}
                                alt="Certificación Energética A"
                                className="absolute bottom-full left-[48.4%] -translate-x-1/2 mb-2.5 h-20 w-auto max-w-none object-contain pointer-events-none select-none z-20"
                              />
                              <img
                                src={DEFAULT_PROMUEVE_LOGO}
                                alt="LUBENS Proyecto S.L."
                                className="h-10 w-auto object-contain select-none pointer-events-none"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                }

                // Plantilla Blanca (lubens_arroyo_white)

                return (
                  <div className="w-[860px] bg-white p-8 border border-slate-300 rounded-xl shadow-lg font-poppins text-slate-800 space-y-6 select-none my-4">
                    {/* Encabezado */}
                    <div className="flex justify-between items-center pb-4 border-b border-slate-900">
                      <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 uppercase">
                        {unitIdentifier || 'PORTAL 9 · LETRA A'}
                      </h2>
                      <div className="h-10 flex items-center">
                        <img
                          src={DEFAULT_PROMOTION_LOGO}
                          alt="LUBENS ARROYO"
                          className="h-9 max-w-[200px] object-contain"
                        />
                      </div>
                    </div>

                    {/* Cuerpo: Columna izquierda plano y Columna derecha datos */}
                    <div className="grid grid-cols-12 gap-6 items-stretch">
                      {/* Marco redondeado del plano */}
                      <div className="col-span-7 bg-white border border-slate-400 rounded-xl flex items-center justify-center relative min-h-[400px] shadow-2xs overflow-hidden">
                        {activeImage ? (
                          <BrochureScaledPlan
                            image={activeImage}
                            planScale={brochurePlanScale}
                            roomMarkers={roomMarkers}
                            padPx={14}
                            fallbackSize={{ w: 460, h: 400 }}
                          />
                        ) : (
                          <p className="text-xs text-slate-400 font-medium">Sin plano cargado</p>
                        )}
                      </div>

                      {/* Columna derecha: Resumen + Tabla */}
                      <div className="col-span-5 flex flex-col space-y-4">
                        {/* 3 Contadores Superiores */}
                        <div className="grid grid-cols-3 divide-x divide-slate-200 pb-3 border-b border-slate-200">
                          <div className="pr-2">
                            <span className="block text-2xl font-extrabold text-slate-900 leading-none">
                              {bedCount || 3}
                            </span>
                            <span className="text-[11px] text-slate-500 font-normal">Dormitorios</span>
                          </div>
                          <div className="px-2">
                            <span className="block text-2xl font-extrabold text-slate-900 leading-none">
                              {bathCount || 2}
                            </span>
                            <span className="text-[11px] text-slate-500 font-normal">Baños</span>
                          </div>
                          <div className="pl-2">
                            <span className="block text-2xl font-extrabold text-slate-900 leading-none">
                              {terrCount || 1}
                            </span>
                            <span className="text-[11px] text-slate-500 font-normal">Terraza</span>
                          </div>
                        </div>

                        {/* Filas de estancias */}
                        <div className="space-y-1.5 text-xs">
                          {effectiveRooms.map((room, idx) => (
                            <div
                              key={room.id || idx}
                              className="flex items-center justify-between py-1 border-b border-slate-100 text-[11px]"
                            >
                              <div className="flex items-center gap-2">
                                <span className="text-slate-400 font-medium w-3 text-right">
                                  {idx + 1}
                                </span>
                                <span className="text-slate-700 font-normal">{room.name}</span>
                              </div>
                              <span className="text-slate-600 font-medium">
                                {room.areaSqMeters
                                  ? `${room.areaSqMeters.toFixed(2).replace('.', ',')} m²`
                                  : '— m²'}
                              </span>
                            </div>
                          ))}
                        </div>

                        {/* Subtotal */}
                        <div className="pt-2 border-b border-slate-300 pb-2 flex justify-between items-center text-xs text-slate-600">
                          <span className="font-normal">Superficie útil interior</span>
                          <span className="font-medium">
                            {interiorTotal.toFixed(2).replace('.', ',')} m²
                          </span>
                        </div>

                        {/* Total Destacado */}
                        <div className="pt-2 flex justify-between items-baseline">
                          <span className="text-xs font-bold text-slate-900 tracking-wider">
                            ÚTIL TOTAL
                          </span>
                          <span className="text-2xl font-extrabold text-slate-900">
                            {grandTotal.toFixed(2).replace('.', ',')} m²
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Footer Comercial */}
                    <div className="pt-4 border-t border-slate-200 flex justify-between items-end text-[10px]">
                      {/* Izquierda */}
                      <div className="space-y-0.5 max-w-[420px]">
                        <p className="font-bold text-slate-800 uppercase">
                          {unitIdentifier || 'PLANTA 9ª · LETRA L'} — PLANO ORIENTATIVO, SIN ESCALA
                        </p>
                        <p className="text-slate-500 font-normal leading-tight">
                          Documento comercial no vinculante. Las superficies corresponden a superficie útil interior estimada y pueden variar durante la ejecución de obra.
                        </p>
                      </div>

                      {/* Derecha: Comercializa + Promueve */}
                      <div className="flex items-center gap-6">
                        <div>
                          <span className="block text-[9px] font-bold text-slate-500 mb-0.5 uppercase tracking-wider">
                            COMERCIALIZA
                          </span>
                          <div className="flex items-center gap-2">
                            <img
                              src={DEFAULT_AGENCY_LOGO}
                              alt="TERRAVALL"
                              className="h-5 object-contain"
                            />
                            <span className="text-red-700 font-bold text-xs">
                              983 34 21 32
                            </span>
                          </div>
                        </div>

                        <div>
                          <span className="block text-[9px] font-bold text-slate-500 mb-0.5 uppercase tracking-wider">
                            PROMUEVE
                          </span>
                          <img
                            src={DEFAULT_PROMUEVE_LOGO}
                            alt="LUBENS Proyecto S.L."
                            className="h-5 object-contain"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()
            ) : (
              /* Vista Estándar (Plano o Amueblado) */
              <div
                className={`relative ${
                  isPinningMode
                    ? 'cursor-crosshair'
                    : viewMode === 'amueblado' && renderedResult && !isEraserMode && !isPaintingMode
                      ? 'cursor-pointer'
                      : ''
                }`}
                onPointerDown={handlePointerDown}
                onClick={() => {
                  if (
                    viewMode === 'amueblado' &&
                    renderedResult &&
                    !isPinningMode &&
                    !isEraserMode &&
                    !isPaintingMode
                  ) {
                    setShowRenderConfigPanel((prev) => !prev);
                  }
                }}
                title={
                  viewMode === 'amueblado' && renderedResult && !isPinningMode && !isEraserMode && !isPaintingMode
                    ? 'Pulsa sobre el render para ver su estilo, interiorismo, gama de color y calidades'
                    : undefined
                }
              >
                <img
                  ref={imageRef}
                  src={currentImageSrc}
                  alt="Plano"
                  className="max-h-[72vh] max-w-full object-contain pointer-events-none block select-none"
                />

                {/* Overlay de Trazos de Brocha (Inpainting / Defectos) */}
                <svg
                  className="absolute inset-0 w-full h-full pointer-events-none z-30"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                >
                  {paintedStrokes.map((s) => (
                    <path
                      key={s.id}
                      d={strokeToPath(s.points)}
                      fill="none"
                      stroke="#ef4444"
                      strokeWidth={brushSize / 10}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity="0.65"
                      style={{ filter: 'drop-shadow(0 0 4px rgba(239,68,68,0.5))' }}
                    />
                  ))}
                  {currentStroke.length > 0 && (
                    <path
                      d={strokeToPath(currentStroke)}
                      fill="none"
                      stroke="#ef4444"
                      strokeWidth={brushSize / 10}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity="0.85"
                    />
                  )}
                </svg>

                {/* Pin puntual de defecto marcado */}
                {activeDefectMark && (
                  <div
                    style={{
                      left: `${activeDefectMark.x}%`,
                      top: `${activeDefectMark.y}%`,
                      transform: 'translate(-50%, -50%)'
                    }}
                    className="absolute z-40 pointer-events-none flex flex-col items-center"
                  >
                    <div className="w-8 h-8 rounded-full bg-rose-600/90 border-2 border-white text-white flex items-center justify-center shadow-lg animate-bounce">
                      <span className="material-symbols-outlined text-[18px]">priority_high</span>
                    </div>
                    {activeDefectMark.roomName && (
                      <span className="mt-1 px-2 py-0.5 bg-slate-900/90 text-white text-[10px] font-bold rounded shadow-md whitespace-nowrap">
                        {activeDefectMark.roomName}
                      </span>
                    )}
                  </div>
                )}

                {/* Banner de ayuda para ubicar en plano */}
                {isPinningMode && (
                  <div className="absolute top-2 left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-full bg-[#0F2C59]/90 text-white text-xs font-semibold shadow-lg flex items-center gap-2 pointer-events-none animate-pulse">
                    <span className="material-symbols-outlined text-[16px] text-amber-300">pin_drop</span>
                    <span>Haz clic en la estancia del plano para colocar su número</span>
                  </div>
                )}

                {/* Marcadores numerados de estancia (Círculos azul marino profesional con número blanco) */}
                {roomMarkers.map((marker, idx) => {
                  const isSelected = activeMarkerId === marker.id;
                  const num = idx + 1;

                  return (
                    <div
                      key={marker.id}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectMarker(marker.id);
                        setDraggingMarkerId(marker.id);
                      }}
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        left: `${marker.x}%`,
                        top: `${marker.y}%`,
                        transform: 'translate(-50%, -50%)'
                      }}
                      className={`absolute z-20 w-7 h-7 rounded-full bg-[#0F2C59] text-white flex items-center justify-center text-xs font-bold cursor-grab active:cursor-grabbing shadow-lg border-2 border-white transition-transform hover:scale-110 ${
                        isSelected ? 'ring-3 ring-blue-400 scale-110' : ''
                      }`}
                      title={`${num}. ${marker.name || 'Estancia'}`}
                    >
                      {num}
                    </div>
                  );
                })}

                {/* Vista previa de ubicación para la nueva estancia en creación */}
                {pendingPinCoords && (
                  <div
                    style={{
                      left: `${pendingPinCoords.x}%`,
                      top: `${pendingPinCoords.y}%`,
                      transform: 'translate(-50%, -50%)'
                    }}
                    className="absolute z-30 w-7 h-7 rounded-full bg-[#0F2C59] text-white flex items-center justify-center text-xs font-bold shadow-2xl border-2 border-white ring-4 ring-blue-400 animate-bounce pointer-events-none"
                    title="Ubicación seleccionada en el plano"
                  >
                    {roomMarkers.length + 1}
                  </div>
                )}

                {/* Capa de Mobiliario Interactivo: SOLO visible en vista amueblada, NUNCA en el plano */}
                {viewMode === 'amueblado' && (
                  <FurnitureLayer
                    furnitureItems={furnitureItems}
                    selectedFurnitureId={selectedFurnitureId}
                    onSelectFurniture={onSelectFurniture}
                    onUpdateFurniture={onUpdateFurniture}
                    onDeleteFurniture={onDeleteFurniture}
                    canvasContainerRef={canvasContainerRef}
                    imageRef={imageRef}
                  />
                )}
              </div>
            )}
          </div>
        ) : (
          /* Estado Vacío Limpio: Sin zona duplicada de carga en el centro */
          <div className="flex flex-col items-center justify-center text-center p-10 select-none pointer-events-none opacity-60">
            <div className="w-16 h-16 rounded-2xl bg-white/90 border border-slate-200 shadow-sm flex items-center justify-center mb-3 text-slate-400">
              <span className="material-symbols-outlined text-[32px]">architecture</span>
            </div>
            <p className="text-sm font-bold text-slate-700">
              Lienzo arquitectónico listo
            </p>
            <p className="text-xs text-slate-400 mt-1 max-w-[280px]">
              Selecciona o sube un plano desde el panel lateral izquierdo para comenzar
            </p>
          </div>
        )}
      </div>

      {/* 3. Controles flotantes inferiores izquierdos de Zoom: [ - 49% + ⛶ ] */}
      <div className="absolute bottom-5 left-6 z-30 flex items-center gap-1.5 bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-xl px-2 py-1 shadow-md text-xs font-semibold text-slate-700">
        <button
          onClick={handleZoomOut}
          className="p-1 hover:bg-slate-100 rounded text-slate-600 hover:text-slate-900 transition cursor-pointer"
          title="Alejar"
        >
          <span className="material-symbols-outlined text-[16px]">remove</span>
        </button>
        <span className="px-1 text-slate-800 min-w-[38px] text-center font-bold">
          {Math.round(zoomLevel * 100)}%
        </span>
        <button
          onClick={handleZoomIn}
          className="p-1 hover:bg-slate-100 rounded text-slate-600 hover:text-slate-900 transition cursor-pointer"
          title="Acercar"
        >
          <span className="material-symbols-outlined text-[16px]">add</span>
        </button>
        <div className="w-[1px] h-3.5 bg-slate-200 mx-0.5" />
        <button
          onClick={handleResetZoom}
          className="p-1 hover:bg-slate-100 rounded text-slate-600 hover:text-slate-900 transition cursor-pointer"
          title="Ajustar al centro"
        >
          <span className="material-symbols-outlined text-[16px]">crop_free</span>
        </button>
      </div>

      {/* 4. Filmstrip / Carrusel de Versiones en la parte inferior */}
      {sourceImage && (
        <div className="absolute bottom-5 z-20 flex items-center gap-2 bg-white/90 backdrop-blur-md border border-slate-200/90 rounded-2xl p-1.5 shadow-md">
          {/* Miniatura Plano Base */}
          <button
            onClick={() => {
              onChangeViewMode('plano');
              setShowRenderConfigPanel(false);
            }}
            className={`flex flex-col items-center gap-1 p-1 rounded-xl transition cursor-pointer border ${
              viewMode === 'plano'
                ? 'border-blue-600 ring-2 ring-blue-500/30 bg-blue-50/40'
                : 'border-slate-200 hover:border-slate-300'
            }`}
            title="Plano base"
          >
            <div className="w-12 h-9 bg-slate-100 rounded-lg overflow-hidden flex items-center justify-center border border-slate-200">
              <img
                src={`data:${sourceImage.mimeType};base64,${sourceImage.base64}`}
                alt="Plano base"
                className="w-full h-full object-contain"
              />
            </div>
            <span className="text-[10px] font-bold text-slate-700">Plano base</span>
          </button>

          {/* Miniaturas de Versiones Generadas */}
          {history.map((hist, idx) => {
            const isCurrent = renderedResult && renderedResult.base64 === hist.base64;
            const vNum = hist.versionNumber || history.length - idx;

            return (
              <button
                key={hist.id || idx}
                onClick={() => {
                  onSelectVersion(hist);
                  onChangeViewMode('amueblado');
                  setShowRenderConfigPanel(true);
                }}
                className={`flex flex-col items-center gap-1 p-1 rounded-xl transition cursor-pointer border ${
                  isCurrent && viewMode === 'amueblado'
                    ? 'border-blue-600 ring-2 ring-blue-500/30 bg-blue-50/40'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
                title={`Versión v${vNum} — Pulsa para ver su configuración`}
              >
                <div className="w-12 h-9 bg-slate-100 rounded-lg overflow-hidden flex items-center justify-center border border-slate-200">
                  <img
                    src={`data:${hist.mimeType};base64,${hist.base64}`}
                    alt={`v${vNum}`}
                    className="w-full h-full object-cover"
                  />
                </div>
                <span className="text-[10px] font-bold text-slate-700">v{vNum}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* 3.5 Panel flotante con configuración exacta del render seleccionado */}
      {showRenderConfigPanel && viewMode === 'amueblado' && renderedResult && inspectedConfig && (
        <div className="absolute top-16 left-5 z-30">
          <RenderConfigCard
            config={inspectedConfig}
            versionNumber={activeHistoryItem?.versionNumber || currentVersion}
            usedEngine={activeHistoryItem?.usedEngine}
            seed={activeHistoryItem?.seed || inspectedConfig.seed}
            appliedInstruction={activeHistoryItem?.appliedInstruction}
            timestamp={activeHistoryItem?.timestamp}
            onClose={() => setShowRenderConfigPanel(false)}
            onCloneStyle={onCloneRenderStyle}
          />
        </div>
      )}

      {/* 5. Cajetín Técnico / Cartela en la esquina inferior derecha */}
      <div className="absolute bottom-5 right-6 z-30 flex flex-col items-end gap-1 pointer-events-none select-none">
        <div className="bg-white/95 backdrop-blur-md border border-slate-300 text-slate-800 text-[10px] rounded shadow-xs overflow-hidden leading-tight">
          <div className="px-2.5 py-1 border-b border-slate-200 font-bold bg-slate-50 text-slate-900">
            {projectTitle}
          </div>
          <div className="grid grid-cols-3 divide-x divide-slate-200 px-2 py-0.5 text-slate-600">
            <span className="pr-1.5 font-medium">
              Vista: {viewMode === 'plano' ? 'Plano base' : viewMode === 'amueblado' ? 'Amueblado' : viewMode === 'comparar' ? 'Comparativa' : 'Ficha'}
            </span>
            <span className="px-1.5 font-medium">
              Versión: {viewMode === 'plano' ? '—' : `v${currentVersion}`}
            </span>
            <span className="pl-1.5 font-medium">Escala: S/E</span>
          </div>
        </div>
        <span className="text-[10px] text-slate-400 font-medium">
          v{currentVersion} · Propuesta Gemini Pro
        </span>
      </div>
    </div>
  );
}
