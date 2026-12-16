import React, { useRef } from 'react';
import { RoomMarker, BrochureTemplate, PlanOrientation } from '../../types';
import { PLAN_ORIENTATIONS } from '../../services/orientationHelper';
import { parseNavyBrochureTitles, formatPlanUnitIdentifier } from '../../services/navyTitleHelper';

interface TabFichaProps {
  projectTitle: string;
  onChangeProjectTitle: (val: string) => void;
  unitIdentifier: string;
  onChangeUnitIdentifier: (val: string) => void;
  hasCloudPlan?: boolean;
  cloudPortal?: string;
  cloudUnitIdentifier?: string;
  cloudTypology?: string;
  onChangeCloudPlanFields?: (fields: { portal: string; unitIdentifier: string; typology: string }) => void;
  onSaveCloudPlanFields?: () => Promise<void>;
  isSavingCloudPlanFields?: boolean;
  cloudPlanFieldsDirty?: boolean;
  orientation?: PlanOrientation | '';
  onChangeOrientation?: (val: PlanOrientation | undefined) => void;
  locationPlanSrc?: string | null;
  onUploadLocationPlan?: (file: File) => void;
  onClearLocationPlan?: () => void;
  isLoadingLocationPlan?: boolean;
  brochureTemplate?: BrochureTemplate;
  onChangeBrochureTemplate?: (val: BrochureTemplate) => void;
  brochurePlanScale?: number;
  onChangeBrochurePlanScale?: (val: number) => void;
  promotionLogo?: string | null;
  onChangePromotionLogo?: (val: string | null) => void;
  promotorLogo?: string | null;
  onChangePromotorLogo?: (val: string | null) => void;
  commercialAgencyLogo?: string | null;
  onChangeCommercialAgencyLogo?: (val: string | null) => void;
  agencyPhone?: string | null;
  onChangeAgencyPhone?: (val: string | null) => void;
  onExportPDF: () => void;
  onExportPNG: () => void;
  onExportProjectZip: () => void;
  roomMarkers: RoomMarker[];
}

export function TabFicha({
  projectTitle,
  onChangeProjectTitle,
  unitIdentifier,
  onChangeUnitIdentifier,
  hasCloudPlan = false,
  cloudPortal = '',
  cloudUnitIdentifier = '',
  cloudTypology = '',
  onChangeCloudPlanFields,
  onSaveCloudPlanFields,
  isSavingCloudPlanFields = false,
  cloudPlanFieldsDirty = false,
  orientation = '',
  onChangeOrientation,
  locationPlanSrc,
  onUploadLocationPlan,
  onClearLocationPlan,
  isLoadingLocationPlan = false,
  brochureTemplate = 'lubens_navy_sidebar',
  onChangeBrochureTemplate,
  brochurePlanScale = 1.25,
  onChangeBrochurePlanScale,
  promotionLogo,
  onChangePromotionLogo,
  promotorLogo,
  onChangePromotorLogo,
  commercialAgencyLogo,
  onChangeCommercialAgencyLogo,
  agencyPhone,
  onChangeAgencyPhone,
  onExportPDF,
  onExportPNG,
  onExportProjectZip,
  roomMarkers
}: TabFichaProps) {
  const locationFileRef = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col gap-5 p-5 overflow-y-auto max-h-full font-sans text-slate-800">
      {/* Encabezado */}
      <div>
        <h2 className="text-xl font-bold tracking-tight text-slate-900">Ficha</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Ficha comercial, cuadro de superficies y exportación.
        </p>
      </div>

      {/* Selector de Plantilla de Diseño */}
      <div className="space-y-2">
        <label className="text-xs font-bold text-slate-800 flex items-center justify-between">
          <span>Modelo de Ficha Comercial</span>
          <span className="text-[10px] text-blue-600 font-semibold uppercase">Poppins</span>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onChangeBrochureTemplate && onChangeBrochureTemplate('lubens_navy_sidebar')}
            className={`p-3 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
              brochureTemplate === 'lubens_navy_sidebar'
                ? 'bg-blue-50/60 border-blue-600 ring-2 ring-blue-600/20'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between w-full mb-1">
              <span className="w-3 h-3 rounded-full bg-[#0F2338]"></span>
              {brochureTemplate === 'lubens_navy_sidebar' && (
                <span className="material-symbols-outlined text-blue-600 text-[16px]">check_circle</span>
              )}
            </div>
            <div className="text-xs font-bold text-slate-900 leading-tight">Azul Marino</div>
            <div className="text-[10px] text-slate-500 mt-0.5">Columna lateral oscura (Lubens)</div>
          </button>

          <button
            type="button"
            onClick={() => onChangeBrochureTemplate && onChangeBrochureTemplate('lubens_arroyo_white')}
            className={`p-3 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
              brochureTemplate === 'lubens_arroyo_white'
                ? 'bg-blue-50/60 border-blue-600 ring-2 ring-blue-600/20'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between w-full mb-1">
              <span className="w-3 h-3 rounded-full bg-slate-200 border border-slate-400"></span>
              {brochureTemplate === 'lubens_arroyo_white' && (
                <span className="material-symbols-outlined text-blue-600 text-[16px]">check_circle</span>
              )}
            </div>
            <div className="text-xs font-bold text-slate-900 leading-tight">Clásica Blanca</div>
            <div className="text-[10px] text-slate-500 mt-0.5">Fondo blanco total y línea divisoria</div>
          </button>
        </div>
      </div>

      {/* Control de Tamaño / Escala del Plano en la Ficha */}
      <div className="space-y-2.5 pt-2 border-t border-slate-100">
        <div className="flex items-center justify-between">
          <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[16px] text-blue-600">aspect_ratio</span>
            <span>Tamaño del plano en la ficha</span>
          </label>
          <span className="text-xs font-black text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
            {Math.round(brochurePlanScale * 100)}%
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-[10px] font-bold text-slate-400">80%</span>
          <input
            type="range"
            min={0.8}
            max={1.6}
            step={0.05}
            value={brochurePlanScale}
            onChange={(e) => onChangeBrochurePlanScale && onChangeBrochurePlanScale(parseFloat(e.target.value))}
            className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded cursor-pointer"
          />
          <span className="text-[10px] font-bold text-slate-400">160%</span>
        </div>

        {/* Botones de tamaño rápido */}
        <div className="grid grid-cols-4 gap-1.5 pt-1">
          {[
            { label: 'Normal', scale: 1.0 },
            { label: 'Medio', scale: 1.15 },
            { label: 'Grande', scale: 1.3 },
            { label: 'Máximo', scale: 1.5 }
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => onChangeBrochurePlanScale && onChangeBrochurePlanScale(preset.scale)}
              className={`py-1 text-[11px] font-bold rounded-lg border transition cursor-pointer ${
                Math.abs(brochurePlanScale - preset.scale) < 0.03
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Datos del Proyecto & Tipología */}
      <div className="space-y-3 pt-2 border-t border-slate-100">
        <label className="text-xs font-bold text-slate-800 block">
          Datos de la vivienda
        </label>

        <div>
          <span className="text-[11px] font-semibold text-slate-500 block mb-1">
            Nombre de la promoción
          </span>
          <input
            type="text"
            value={projectTitle}
            onChange={(e) => onChangeProjectTitle(e.target.value)}
            className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-blue-600 shadow-2xs"
            placeholder="Ej. Residencial · 140 viviendas"
          />
        </div>

        {hasCloudPlan && onChangeCloudPlanFields ? (
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="text-[11px] font-semibold text-slate-500 block mb-1">
                  Portal
                </span>
                <input
                  type="text"
                  value={cloudPortal}
                  onChange={(e) =>
                    onChangeCloudPlanFields({
                      portal: e.target.value,
                      unitIdentifier: cloudUnitIdentifier,
                      typology: cloudTypology
                    })
                  }
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-blue-600 shadow-2xs"
                  placeholder="Ej. Portal 12"
                />
              </div>
              <div>
                <span className="text-[11px] font-semibold text-slate-500 block mb-1">
                  Vivienda / Letra
                </span>
                <input
                  type="text"
                  value={cloudUnitIdentifier}
                  onChange={(e) =>
                    onChangeCloudPlanFields({
                      portal: cloudPortal,
                      unitIdentifier: e.target.value,
                      typology: cloudTypology
                    })
                  }
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-blue-600 shadow-2xs"
                  placeholder="Ej. Letra D"
                />
              </div>
            </div>

            <div>
              <span className="text-[11px] font-semibold text-slate-500 block mb-1">
                Tipología
              </span>
              <input
                type="text"
                value={cloudTypology}
                onChange={(e) =>
                  onChangeCloudPlanFields({
                    portal: cloudPortal,
                    unitIdentifier: cloudUnitIdentifier,
                    typology: e.target.value
                  })
                }
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-blue-600 shadow-2xs"
                placeholder="Ej. 3 Dormitorios Tipo A"
              />
            </div>

            {onSaveCloudPlanFields && (
              <button
                type="button"
                onClick={onSaveCloudPlanFields}
                disabled={isSavingCloudPlanFields}
                className={`w-full py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                  cloudPlanFieldsDirty
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">
                  {isSavingCloudPlanFields ? 'progress_activity' : 'save'}
                </span>
                <span>
                  {isSavingCloudPlanFields
                    ? 'Guardando en Supabase...'
                    : cloudPlanFieldsDirty
                    ? 'Guardar cambios de vivienda en Supabase'
                    : 'Guardar datos en Supabase'}
                </span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {(() => {
              const parsed = parseNavyBrochureTitles(unitIdentifier);
              return (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-[11px] font-semibold text-slate-500 block mb-1">
                      Portal / Línea 1
                    </span>
                    <input
                      type="text"
                      value={parsed.line1}
                      onChange={(e) =>
                        onChangeUnitIdentifier(
                          formatPlanUnitIdentifier(e.target.value, parsed.line2)
                        )
                      }
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-blue-600 shadow-2xs"
                      placeholder="Ej. Portal 12"
                    />
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold text-slate-500 block mb-1">
                      Vivienda / Letra
                    </span>
                    <input
                      type="text"
                      value={parsed.line2}
                      onChange={(e) =>
                        onChangeUnitIdentifier(
                          formatPlanUnitIdentifier(parsed.line1, e.target.value)
                        )
                      }
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-blue-600 shadow-2xs"
                      placeholder="Ej. Letra D"
                    />
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        <div>
          <span className="text-[11px] font-semibold text-slate-500 block mb-1">
            Orientación de la vivienda
          </span>
          <select
            value={orientation || ''}
            onChange={(e) =>
              onChangeOrientation &&
              onChangeOrientation((e.target.value || undefined) as PlanOrientation | undefined)
            }
            className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-blue-600 shadow-2xs cursor-pointer"
          >
            <option value="">Sin especificar</option>
            {PLAN_ORIENTATIONS.map((ori) => (
              <option key={ori.value} value={ori.value}>
                {ori.label} ({ori.shortLabel})
              </option>
            ))}
          </select>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-semibold text-slate-500">
              Plano con sombra de ubicación (PDF/Img)
            </span>
            {locationPlanSrc && onClearLocationPlan && (
              <button
                type="button"
                onClick={onClearLocationPlan}
                className="text-[10px] font-bold text-rose-600 hover:text-rose-700 cursor-pointer"
              >
                Quitar
              </button>
            )}
          </div>
          <input
            ref={locationFileRef}
            type="file"
            accept=".pdf,application/pdf,image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f && onUploadLocationPlan) onUploadLocationPlan(f);
              e.target.value = '';
            }}
            className="hidden"
          />
          {isLoadingLocationPlan ? (
            <div className="w-full py-3 px-3 rounded-xl border border-slate-200 bg-slate-50 text-[11px] text-slate-500 flex items-center justify-center gap-2">
              <span className="material-symbols-outlined animate-spin text-[16px]">progress_activity</span>
              <span>Procesando plano de ubicación...</span>
            </div>
          ) : locationPlanSrc ? (
            <div className="rounded-xl border border-slate-200 bg-white p-2 flex items-center gap-2.5">
              <img
                src={locationPlanSrc}
                alt="Ubicación en planta"
                className="h-12 w-16 object-contain bg-slate-50 rounded border border-slate-100 shrink-0"
              />
              <button
                type="button"
                onClick={() => locationFileRef.current?.click()}
                className="flex-1 py-1.5 px-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-bold text-slate-700 transition cursor-pointer"
              >
                Cambiar PDF / Imagen
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => locationFileRef.current?.click()}
              className="w-full py-2 px-3 rounded-xl border border-dashed border-slate-300 hover:border-blue-500 hover:bg-blue-50/40 text-[11px] font-semibold text-slate-600 flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px] text-blue-600">upload_file</span>
              <span>Subir PDF con sombra de vivienda</span>
            </button>
          )}
        </div>
      </div>

      {/* Identidad de marca y logos */}
      <div className="space-y-3 pt-2 border-t border-slate-100">
        <label className="text-xs font-bold text-slate-800 block">
          Identidad y contacto
        </label>

        <div>
          <span className="text-[11px] font-semibold text-slate-500 block mb-1">
            Teléfono de comercialización
          </span>
          <input
            type="text"
            value={agencyPhone || ''}
            onChange={(e) => onChangeAgencyPhone && onChangeAgencyPhone(e.target.value)}
            className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-blue-600 shadow-2xs"
            placeholder="Ej. 983 34 21 32"
          />
        </div>
      </div>

      {/* Botones de Exportación */}
      <div className="space-y-2.5 pt-3 border-t border-slate-100">
        <label className="text-xs font-bold text-slate-800 block">
          Descargas y exportación
        </label>

        <button
          onClick={onExportPDF}
          className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold shadow-xs transition flex items-center justify-center gap-2 cursor-pointer"
        >
          <span className="material-symbols-outlined text-[17px]">picture_as_pdf</span>
          <span>Descargar Ficha PDF Comercial</span>
        </button>

        <button
          onClick={onExportPNG}
          className="w-full py-2.5 px-4 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 rounded-xl text-xs font-bold shadow-2xs transition flex items-center justify-center gap-2 cursor-pointer"
        >
          <span className="material-symbols-outlined text-[17px]">image</span>
          <span>Descargar Ficha en Imagen PNG</span>
        </button>

        <button
          onClick={onExportProjectZip}
          className="w-full py-2 px-4 bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 rounded-xl text-xs font-semibold shadow-2xs transition flex items-center justify-center gap-2 cursor-pointer"
        >
          <span className="material-symbols-outlined text-[17px]">archive</span>
          <span>Exportar Todo (.ZIP)</span>
        </button>
      </div>
    </div>
  );
}
