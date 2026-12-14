import React, { useState, useEffect } from 'react';
import { PromotionPlan, PresetConfig, RenderConfig } from '../types';
import { BatchFailedItem } from '../services/batchRenderPipeline';
import { enforceLubensArroyoCalidades, isLubensArroyoCalidades } from '../constants';
import { extractStyleProfileConfig } from '../services/styleProfileHelper';

export interface BatchRenderResultItem {
  planId: string;
  planName: string;
  portal?: string;
  unitIdentifier?: string;
  base64: string;
  mimeType: string;
}

interface BatchFurnishModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedPlans: PromotionPlan[];
  presets: PresetConfig[];
  currentConfig: RenderConfig;
  referenceRender?: { base64: string; mimeType: string } | null;
  onStartBatch: (
    plans: PromotionPlan[],
    targetConfig: RenderConfig,
    useReferenceStyle: boolean,
    explicitReferenceImage?: { base64: string; mimeType: string } | null
  ) => void;
  onCancelBatch?: () => void;
  onRetryFailed?: () => void;
  isProcessing: boolean;
  progress: { current: number; total: number; currentPlanName: string; status: string } | null;
  completedResults?: BatchRenderResultItem[] | null;
  failedItems?: BatchFailedItem[];
  batchError?: string | null;
  onDownloadZip?: () => void;
}

export function BatchFurnishModal({
  isOpen,
  onClose,
  selectedPlans,
  presets,
  currentConfig,
  referenceRender,
  onStartBatch,
  onCancelBatch,
  onRetryFailed,
  isProcessing,
  progress,
  completedResults,
  failedItems = [],
  batchError,
  onDownloadZip
}: BatchFurnishModalProps) {
  const [selectedPresetId, setSelectedPresetId] = useState<string>('current');
  const [useReferenceStyle, setUseReferenceStyle] = useState<boolean>(Boolean(referenceRender));
  const [useLubensArroyoCalidades, setUseLubensArroyoCalidades] = useState<boolean>(
    isLubensArroyoCalidades(currentConfig)
  );

  useEffect(() => {
    if (isOpen && !isProcessing && (!completedResults || completedResults.length === 0)) {
      setSelectedPresetId('current');
      setUseReferenceStyle(Boolean(referenceRender));
      setUseLubensArroyoCalidades(isLubensArroyoCalidades(currentConfig));
    }
  }, [isOpen, referenceRender, isProcessing, completedResults, currentConfig]);

  if (!isOpen) return null;

  const selectedPreset = selectedPresetId !== 'current'
    ? presets.find((p) => p.id === selectedPresetId) || null
    : null;
  const effectiveReferenceRender = selectedPresetId === 'current'
    ? referenceRender
    : selectedPreset?.styleReferenceImage || null;

  const handleSelectPreset = (id: string) => {
    setSelectedPresetId(id);
    if (id === 'current') {
      setUseLubensArroyoCalidades(isLubensArroyoCalidades(currentConfig));
      setUseReferenceStyle(Boolean(referenceRender));
      return;
    }
    const found = presets.find((p) => p.id === id);
    if (found) {
      setUseLubensArroyoCalidades(isLubensArroyoCalidades(found.config));
      setUseReferenceStyle(Boolean(found.styleReferenceImage));
    } else {
      setUseReferenceStyle(false);
    }
  };

  const handleStart = () => {
    let chosenConfig: RenderConfig = extractStyleProfileConfig(currentConfig);
    let refToUse = referenceRender || null;

    if (selectedPresetId !== 'current' && selectedPreset) {
      chosenConfig = {
        ...extractStyleProfileConfig(selectedPreset.config),
        aspectRatio: currentConfig.aspectRatio || selectedPreset.config.aspectRatio,
        ...(selectedPreset.usedEngine && (!selectedPreset.config.renderEngine || selectedPreset.config.renderEngine === 'auto')
          ? { renderEngine: selectedPreset.usedEngine }
          : {})
      };
      refToUse = selectedPreset.styleReferenceImage || null;
    }

    chosenConfig = useLubensArroyoCalidades
      ? enforceLubensArroyoCalidades(chosenConfig)
      : { ...chosenConfig, calidadesMode: 'libre' };

    const activeRef = useReferenceStyle && refToUse ? refToUse : null;
    onStartBatch(selectedPlans, chosenConfig, Boolean(activeRef), activeRef);
  };

  const percentage = progress && progress.total > 0
    ? Math.round((progress.current / progress.total) * 100)
    : 0;

  const isCompleted = !isProcessing && ((completedResults && completedResults.length > 0) || failedItems.length > 0 || Boolean(batchError));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-fadeIn font-sans">
      <div className="relative w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden text-slate-800">
        {/* Cabecera */}
        <div className="bg-[#0F2338] text-white p-6 relative">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
              isCompleted
                ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                : 'bg-amber-500/20 text-amber-400 border-amber-500/30'
            }`}>
              <span className="material-symbols-outlined text-[24px]">
                {isCompleted ? 'task_alt' : 'auto_awesome_motion'}
              </span>
            </div>
            <div>
              <h3 className="text-lg font-bold tracking-tight">
                {isCompleted
                  ? failedItems.length > 0
                    ? 'Lote Finalizado con Avisos'
                    : '¡Lote Completado con Éxito!'
                  : 'Amueblamiento Masivo con IA'}
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                {isCompleted
                  ? `Completados: ${completedResults?.length || 0} · Fallidos: ${failedItems.length}`
                  : `Genera los renders amueblados para ${selectedPlans.length} plano(s) en lote.`}
              </p>
            </div>
          </div>
          {!isProcessing && (
            <button
              onClick={onClose}
              className="absolute top-5 right-5 text-slate-400 hover:text-white p-1 rounded-lg transition cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]">close</span>
            </button>
          )}
        </div>

        {/* Contenido */}
        <div className="p-6 space-y-5">
          {/* 1. Vista de Completado */}
          {isCompleted ? (
            <div className="space-y-4 py-2">
              {batchError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 font-medium">
                  {batchError}
                </div>
              )}

              {(completedResults?.length || 0) > 0 && (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-center space-y-1.5">
                  <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 mb-1">
                    <span className="material-symbols-outlined text-[28px]">check_circle</span>
                  </div>
                  <h4 className="text-sm font-bold text-emerald-900">
                    {completedResults!.length} planos amueblados y guardados en Supabase
                  </h4>
                  <p className="text-xs text-emerald-700 max-w-sm mx-auto">
                    Todos los renders se generaron con el mismo motor, proporción unificada y fondo blanco puro.
                  </p>
                </div>
              )}

              {failedItems.length > 0 && (
                <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-900">
                      {failedItems.length} plano(s) con error o cancelados
                    </span>
                    {onRetryFailed && (
                      <button
                        type="button"
                        onClick={onRetryFailed}
                        className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-[11px] font-bold transition cursor-pointer flex items-center gap-1"
                      >
                        <span className="material-symbols-outlined text-[14px]">refresh</span>
                        <span>Reintentar fallidos ({failedItems.length})</span>
                      </button>
                    )}
                  </div>
                  <ul className="max-h-28 overflow-y-auto space-y-1 text-[11px] text-amber-900/90">
                    {failedItems.map((f, idx) => (
                      <li key={f.plan.id || idx} className="truncate" title={f.error}>
                        • <strong>{f.planName}</strong>: {f.error}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Botón principal de Descarga ZIP */}
              {(completedResults?.length || 0) > 0 && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={onDownloadZip}
                    className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-bold shadow-md transition flex items-center justify-center gap-2.5 cursor-pointer active:scale-98"
                  >
                    <span className="material-symbols-outlined text-[22px]">folder_zip</span>
                    <span>Descargar Archivo .ZIP ({completedResults!.length} planos)</span>
                  </button>
                </div>
              )}

              {/* Botón Cerrar */}
              <div className="pt-2 flex justify-end border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-xl transition cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          ) : isProcessing && progress ? (
            /* 2. Vista en Proceso */
            <div className="space-y-4 py-4">
              <div className="flex justify-between items-center text-xs font-semibold">
                <span className="text-slate-700 flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-blue-600 animate-spin text-[16px]">progress_activity</span>
                  Procesando: <strong className="text-slate-900 truncate max-w-[200px]">{progress.currentPlanName}</strong>
                </span>
                <span className="text-blue-600 font-bold">{progress.current} de {progress.total} ({percentage}%)</span>
              </div>

              {/* Barra de progreso */}
              <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                <div
                  className="h-full bg-gradient-to-r from-blue-600 to-indigo-600 transition-all duration-300 ease-out"
                  style={{ width: `${percentage}%` }}
                />
              </div>

              <p className="text-[11px] text-slate-500 text-center italic">
                {progress.status}
              </p>

              {onCancelBatch && (
                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    onClick={onCancelBatch}
                    className="px-4 py-1.5 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl transition cursor-pointer"
                  >
                    Cancelar lote
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* 3. Vista de Configuración Previa */
            <>
              {/* Resumen de selección */}
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-slate-800 block">Planos seleccionados</span>
                  <span className="text-[11px] text-slate-500">
                    Se procesarán en lote aplicando el mismo diseño
                  </span>
                </div>
                <span className="px-3 py-1 bg-[#0F2338] text-white text-xs font-bold rounded-lg shadow-2xs">
                  {selectedPlans.length} planos
                </span>
              </div>

              {/* Selector de Estilo / Preset */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-800 block">
                  Estilo de amueblado para todo el lote
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-1">
                  <button
                    type="button"
                    onClick={() => handleSelectPreset('current')}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                      selectedPresetId === 'current'
                        ? 'bg-blue-50 border-blue-600 ring-2 ring-blue-600/20'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <span className="text-xs font-bold text-slate-900">Configuración Actual</span>
                    <span className="text-[10px] text-slate-500 mt-1 truncate">
                      {currentConfig.interiorStyle?.replace(/_/g, ' ') || 'Estilo personalizado'}
                    </span>
                  </button>

                  {presets.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset.id)}
                      className={`p-3 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                        selectedPresetId === preset.id
                          ? 'bg-blue-50 border-blue-600 ring-2 ring-blue-600/20'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <span className="text-xs font-bold text-slate-900">{preset.name}</span>
                      <span className="text-[10px] text-slate-500 mt-1 capitalize truncate">
                        {preset.config.interiorStyle?.replace(/_/g, ' ')}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Selector de Calidades para el lote */}
              <label className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center gap-3 cursor-pointer hover:bg-slate-100/70 transition">
                <input
                  type="checkbox"
                  checked={useLubensArroyoCalidades}
                  onChange={(e) => setUseLubensArroyoCalidades(e.target.checked)}
                  className="w-4 h-4 accent-[#0B253A] rounded shrink-0 cursor-pointer"
                />
                <div className="min-w-0 flex-1">
                  <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[14px] text-[#0B253A]">lock</span>
                    <span>Aplicar Calidades Lubens Arroyo (Blindada)</span>
                  </span>
                  <span className="text-[10px] text-slate-500 block leading-tight mt-0.5">
                    Si se desmarca, el lote usará las calidades de elección libre del estilo seleccionado.
                  </span>
                </div>
              </label>

              {/* Anclaje Visual de Estilo Unificado */}
              {effectiveReferenceRender ? (
                <label className="p-3 rounded-xl border border-blue-200 bg-blue-50/70 flex items-center gap-3 cursor-pointer hover:bg-blue-50 transition">
                  <input
                    type="checkbox"
                    checked={useReferenceStyle}
                    onChange={(e) => setUseReferenceStyle(e.target.checked)}
                    className="w-4 h-4 accent-blue-600 rounded shrink-0 cursor-pointer"
                  />
                  <div className="w-12 h-10 rounded-lg bg-white border border-blue-200 overflow-hidden shrink-0">
                    <img
                      src={`data:${effectiveReferenceRender.mimeType};base64,${effectiveReferenceRender.base64}`}
                      alt="Render maestro"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="text-xs font-bold text-blue-950 block">
                      {selectedPresetId === 'current'
                        ? 'Usar render en pantalla como Referencia Maestra'
                        : 'Usar referencia visual del perfil guardado'}
                    </span>
                    <span className="text-[10px] text-blue-700 block leading-tight mt-0.5">
                      Fuerza a los {selectedPlans.length} planos a calcar exactamente los colores, muros, suelos y estilo de mobiliario de esta imagen.
                    </span>
                  </div>
                </label>
              ) : (
                <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/70 flex items-start gap-2.5">
                  <span className="material-symbols-outlined text-[18px] text-emerald-600 shrink-0 mt-0.5">lock</span>
                  <div className="text-[11px] text-emerald-900 leading-snug">
                    <strong>Consistencia de estilo activada:</strong> El primer plano generado quedará fijado automáticamente como <em>Referencia Maestra</em> visual y de motor para unificar todos los demás planos del lote.
                  </div>
                </div>
              )}

              {/* Botones de acción */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleStart}
                  disabled={selectedPlans.length === 0}
                  className="px-5 py-2.5 bg-[#0F2338] hover:bg-slate-900 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-md transition flex items-center gap-2 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[17px] text-amber-400">auto_awesome</span>
                  <span>Iniciar Amueblamiento ({selectedPlans.length})</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
