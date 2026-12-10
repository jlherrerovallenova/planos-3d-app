import React, { useState } from 'react';
import { RenderConfig } from '../../types';
import {
  INTERIOR_STYLES,
  COLOR_PALETTE_SCHEMES,
  FLOORING_LIVING_OPTIONS,
  KITCHEN_FLOORING_OPTIONS,
  KITCHEN_GRES_COLORS,
  KITCHEN_COUNTERTOP_OPTIONS,
  BATHROOM_GRES_60X60_TONES,
  TERRACE_FLOORING_OPTIONS,
  WINDOW_TYPE_OPTIONS,
  WINDOW_FRAME_OPTIONS,
  DOOR_FINISH_OPTIONS,
  WALL_COLOR_OPTIONS,
  isLubensArroyoCalidades
} from '../../constants';

interface RenderConfigCardProps {
  config: RenderConfig;
  versionNumber?: number;
  usedEngine?: string;
  seed?: number;
  appliedInstruction?: string;
  timestamp?: number;
  onClose: () => void;
  onCloneStyle?: (configToClone: RenderConfig) => void;
}

const CAMERA_LABELS: Record<string, string> = {
  cenital_90: 'Realista (Cenital 90°)',
  plan_2d_furnished: 'Catálogo (Plano 2D)',
  isometric_45: 'Técnico (Isométrico 45°)',
  isometric_cutaway: 'Sección 3D'
};

const LIGHTING_LABELS: Record<string, string> = {
  daylight_warm: 'Luz Diurna Natural',
  ambient_studio: 'Estudio Neutro',
  golden_hour: 'Atardecer Dorado',
  night_architectural: 'Nocturna con Focos'
};

export function RenderConfigCard({
  config,
  versionNumber,
  usedEngine,
  seed,
  appliedInstruction,
  timestamp,
  onClose,
  onCloneStyle
}: RenderConfigCardProps) {
  const [justCloned, setJustCloned] = useState(false);
  const interiorStyleInfo = INTERIOR_STYLES.find((s) => s.id === config.interiorStyle);
  const paletteInfo = COLOR_PALETTE_SCHEMES.find((p) => p.id === config.colorPalette);
  const isLubensLocked = isLubensArroyoCalidades(config);

  const livingFloor = FLOORING_LIVING_OPTIONS.find((f) => f.id === config.flooringLiving);
  const kitchenFloor = KITCHEN_FLOORING_OPTIONS.find((k) => k.id === config.flooringKitchen);
  const kitchenGres = KITCHEN_GRES_COLORS.find((g) => g.id === config.kitchenGresColor);
  const countertop = KITCHEN_COUNTERTOP_OPTIONS.find((c) => c.id === config.kitchenCountertop);
  const bathFloor = BATHROOM_GRES_60X60_TONES.find((b) => b.id === config.flooringBathroomGres60);
  const terraceFloor = TERRACE_FLOORING_OPTIONS.find((t) => t.id === config.flooringTerrace);
  const windowType = WINDOW_TYPE_OPTIONS.find((w) => w.id === config.windowType);
  const windowFinish = WINDOW_FRAME_OPTIONS.find((f) => f.id === config.windowFrames);
  const doorFinish = DOOR_FINISH_OPTIONS.find((d) => d.id === config.doorFinish);
  const interiorWall = WALL_COLOR_OPTIONS.find((w) => w.id === config.interiorWallColor);
  const exteriorWall = WALL_COLOR_OPTIONS.find((w) => w.id === config.exteriorWallColor);

  const formattedTime = timestamp
    ? new Date(timestamp).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
    : null;

  const isKitchenGres =
    config.flooringKitchen === 'gres_porcelanico_cocina' ||
    config.flooringKitchen === 'porcelain_gres_kitchen';

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className="bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl shadow-xl w-80 max-w-[calc(100vw-2.5rem)] max-h-[calc(100vh-11rem)] overflow-y-auto text-slate-800 font-sans animate-fadeIn select-text"
    >
      {/* Cabecera */}
      <div className="px-4 py-3 bg-[#0B253A] text-white rounded-t-2xl flex items-center justify-between gap-2 sticky top-0 z-10">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[16px] text-amber-300">tune</span>
            <h4 className="text-xs font-bold tracking-tight truncate">
              Configuración del render {versionNumber ? `v${versionNumber}` : ''}
            </h4>
          </div>
          {(usedEngine || formattedTime || seed) && (
            <p className="text-[10px] text-slate-300 mt-0.5 truncate">
              {[
                usedEngine ? usedEngine.replace('gemini-', '') : null,
                seed ? `Semilla #${seed}` : null,
                formattedTime
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
          title="Cerrar ficha de configuración"
        >
          <span className="material-symbols-outlined text-[16px]">close</span>
        </button>
      </div>

      <div className="p-3.5 space-y-3 text-[11px]">
        {appliedInstruction && appliedInstruction !== 'Render inicial' && (
          <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-950">
            <span className="font-bold block text-[10px] uppercase tracking-wider text-amber-700">
              Ajuste aplicado
            </span>
            <span className="leading-snug">{appliedInstruction}</span>
          </div>
        )}

        {/* Bloque Estilo */}
        <div className="space-y-2">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Estilo
          </p>

          <div className="grid grid-cols-1 gap-1.5 bg-slate-50 border border-slate-200/80 rounded-xl p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Estilo de dibujo</span>
              <span className="font-bold text-slate-900 text-right">
                {CAMERA_LABELS[config.cameraAngle] || config.cameraAngle}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Interiorismo</span>
              <div className="flex items-center gap-1.5 min-w-0">
                {interiorStyleInfo?.palette && (
                  <div className="flex h-2.5 w-7 rounded-xs overflow-hidden border border-slate-200 shrink-0">
                    {interiorStyleInfo.palette.slice(0, 4).map((c, i) => (
                      <div key={i} style={{ backgroundColor: c }} className="flex-1 h-full" />
                    ))}
                  </div>
                )}
                <span className="font-bold text-slate-900 truncate">
                  {interiorStyleInfo?.label || config.interiorStyle}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Gama de color</span>
              <div className="flex items-center gap-1.5 min-w-0">
                {paletteInfo?.colors && (
                  <div className="flex h-2.5 w-7 rounded-xs overflow-hidden border border-slate-200 shrink-0">
                    {paletteInfo.colors.slice(0, 4).map((c, i) => (
                      <div key={i} style={{ backgroundColor: c }} className="flex-1 h-full" />
                    ))}
                  </div>
                )}
                <span className="font-bold text-slate-900 truncate">
                  {paletteInfo?.label || config.colorPalette}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Luz y sombras</span>
              <span className="font-semibold text-slate-800 text-right">
                {LIGHTING_LABELS[config.lighting] || config.lighting} ·{' '}
                {config.furnitureShadows === false ? 'Sin sombras' : 'Con sombras'}
              </span>
            </div>
          </div>
        </div>

        {/* Bloque Calidades */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Calidades
            </p>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 ${
                isLubensLocked
                  ? 'bg-[#0B253A] text-amber-200'
                  : 'bg-blue-50 text-blue-700 border border-blue-200'
              }`}
            >
              <span className="material-symbols-outlined text-[11px]">
                {isLubensLocked ? 'lock' : 'tune'}
              </span>
              {isLubensLocked ? 'Lubens Arroyo (Blindada)' : 'Elección libre'}
            </span>
          </div>

          {isLubensLocked ? (
            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-2.5 space-y-1.5">
              <Row label="Salón y dormitorios" value="Tarima flotante tipo roble" />
              <Row
                label="Cocina"
                value="Tarima roble (abierta) / Gres gris 60x60 (cerrada) · Muebles blancos · Encimera gris claro (igual en isla/península) · Vitro, fregadero y perfil frigorífico"
              />
              <Row
                label="Baños y aseos"
                value="Gres gris medio 60x60 · Paredes blancas · Solo ducha blanca (sin bañera) · Mampara fija/corredera · Sanitarios blancos · Lavabo 1 seno con mueble"
              />
              <Row
                label="Terraza"
                value="Gres gris oscuro 60x60 · Cristal seguridad 1,2 m con perfil de aluminio"
              />
              <Row label="Ventanas" value="Gris antracita oscilobatiente (1 fija + 1 móvil)" />
              <Row label="Puertas y armarios" value="Lacado blanco (paso y armarios)" />
              <Row label="Muros ext. e int." value="Azul oscuro (#0B253A)" />
            </div>
          ) : (
            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-2.5 space-y-1.5">
              <Row label="Salón y dormitorios" value={livingFloor?.label || config.flooringLiving} />
              <Row
                label="Cocina"
                value={`${kitchenFloor?.label || config.flooringKitchen}${
                  isKitchenGres && kitchenGres ? ` (${kitchenGres.label})` : ''
                }`}
              />
              {countertop && <Row label="Encimera" value={countertop.label} />}
              <Row label="Baños (60x60)" value={bathFloor?.label || config.flooringBathroomGres60} />
              <Row
                label="Terraza"
                value={`${terraceFloor?.label || config.flooringTerrace} · Cristal con perfil de acero`}
              />
              <Row
                label="Ventanas"
                value={`${windowType?.label || config.windowType} · ${windowFinish?.label || config.windowFrames}`}
              />
              <Row label="Puertas y armarios" value={doorFinish?.label || config.doorFinish} />
              <Row
                label="Muros (Int. / Ext.)"
                value={`${interiorWall?.label || config.interiorWallColor} / ${exteriorWall?.label || config.exteriorWallColor}`}
              />
            </div>
          )}
        </div>

        {/* Botón Clonar este estilo */}
        {onCloneStyle && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => {
                onCloneStyle(config);
                setJustCloned(true);
                setTimeout(() => setJustCloned(false), 2000);
              }}
              className={`w-full py-2.5 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-xs ${
                justCloned
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[#0B253A] hover:bg-slate-900 text-white'
              }`}
              title="Copiar este estilo, interiorismo, gama de color y calidades para aplicarlo a cualquier plano o lote"
            >
              <span className="material-symbols-outlined text-[16px]">
                {justCloned ? 'check_circle' : 'content_copy'}
              </span>
              <span>{justCloned ? '¡Estilo clonado!' : 'Clonar este estilo'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-2 leading-snug">
      <span className="text-slate-500 shrink-0">{label}</span>
      <span className="font-semibold text-slate-900 text-right">{value}</span>
    </div>
  );
}
