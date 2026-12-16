import React, { useState, useEffect, useRef } from 'react';
import { Promotion, PromotionPlan, PlanOrientation } from '../types';
import {
  getPromotions,
  getPlansByPromotion,
  deletePlan,
  deleteAllPlanRenders,
  deleteBulkPlanRenders,
  fetchPlanFileAsObject,
  updatePlanLocationAndOrientation,
  fetchLocationPlanDataUrl
} from '../services/promotionService';
import { isSupabaseConfigured } from '../services/supabaseClient';
import { PLAN_ORIENTATIONS, getOrientationInfo, convertLocationPlanBlobToDataUrl } from '../services/orientationHelper';

interface PromotionPlansGalleryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectPlan: (file: File, planInfo: PromotionPlan, promotionName: string) => void;
  onOpenBatchUpload: () => void;
  onOpenBatchFurnish?: (plans: PromotionPlan[]) => void;
  onPlanUpdated?: (updatedPlan: PromotionPlan) => void;
  onRendersDeleted?: (deletedPlanIds: string[]) => void;
  activePromotionId?: string;
}

export function PromotionPlansGalleryModal({
  isOpen,
  onClose,
  onSelectPlan,
  onOpenBatchUpload,
  onOpenBatchFurnish,
  onPlanUpdated,
  onRendersDeleted,
  activePromotionId
}: PromotionPlansGalleryModalProps) {
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [selectedPromoId, setSelectedPromoId] = useState<string>(activePromotionId || '');
  const [plans, setPlans] = useState<PromotionPlan[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [loadingPlanId, setLoadingPlanId] = useState<string | null>(null);
  const [selectedPortalFilter, setSelectedPortalFilter] = useState<string>('all');
  const [selectedTypologyFilter, setSelectedTypologyFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [onlyFurnishedFilter, setOnlyFurnishedFilter] = useState<boolean>(false);
  const [isSelectionMode, setIsSelectionMode] = useState<boolean>(false);
  const [selectedPlanIds, setSelectedPlanIds] = useState<Set<string>>(new Set());
  const [deletingRendersPlanId, setDeletingRendersPlanId] = useState<string | null>(null);
  const [isDeletingBulkRenders, setIsDeletingBulkRenders] = useState<boolean>(false);

  // Estado del editor individual de Datos de Vivienda, Ubicación (PDF planta con sombra) + Orientación
  const [editingPlan, setEditingPlan] = useState<PromotionPlan | null>(null);
  const [editPortal, setEditPortal] = useState<string>('');
  const [editUnitIdentifier, setEditUnitIdentifier] = useState<string>('');
  const [editTypology, setEditTypology] = useState<string>('');
  const [editOrientation, setEditOrientation] = useState<PlanOrientation | ''>('');
  const [editLocationFile, setEditLocationFile] = useState<File | null>(null);
  const [editReusePlan, setEditReusePlan] = useState<{
    filename: string;
    filePath: string;
    storageUrl: string;
    mimeType: string;
  } | null>(null);
  const [editClearLocation, setEditClearLocation] = useState<boolean>(false);
  const [editPreviewDataUrl, setEditPreviewDataUrl] = useState<string | null>(null);
  const [isLoadingEditPreview, setIsLoadingEditPreview] = useState<boolean>(false);
  const [isSavingLocationMeta, setIsSavingLocationMeta] = useState<boolean>(false);
  const [editError, setEditError] = useState<string | null>(null);
  const locationFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen && isSupabaseConfigured) {
      setSelectedPortalFilter('all');
      setSelectedTypologyFilter('all');
      setSearchQuery('');
      setOnlyFurnishedFilter(false);
      setIsSelectionMode(false);
      setSelectedPlanIds(new Set());
      loadPromotions();
      if (selectedPromoId) {
        loadPlans(selectedPromoId);
      }
    }
  }, [isOpen]);

  useEffect(() => {
    if (selectedPromoId) {
      loadPlans(selectedPromoId);
    } else {
      setPlans([]);
    }
  }, [selectedPromoId]);

  const loadPromotions = async () => {
    try {
      const data = await getPromotions();
      setPromotions(data);
      if (data.length > 0 && !selectedPromoId) {
        setSelectedPromoId(data[0].id);
      }
    } catch (err) {
      console.error('Error al cargar promociones:', err);
    }
  };

  const loadPlans = async (promoId: string) => {
    setIsLoading(true);
    try {
      const data = await getPlansByPromotion(promoId);
      setPlans(data);
    } catch (err) {
      console.error('Error al cargar planos:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSelectPlan = async (plan: PromotionPlan) => {
    if (isSelectionMode) {
      toggleSelectPlan(plan.id);
      return;
    }
    try {
      setLoadingPlanId(plan.id);
      const file = await fetchPlanFileAsObject(plan);
      const promo = promotions.find(p => p.id === plan.promotion_id);
      onSelectPlan(file, plan, promo ? promo.name : '');
      onClose();
    } catch (err: any) {
      alert(`Error al cargar el plano: ${err.message || 'Error desconocido'}`);
    } finally {
      setLoadingPlanId(null);
    }
  };

  const toggleSelectPlan = (planId: string) => {
    setSelectedPlanIds(prev => {
      const next = new Set(prev);
      if (next.has(planId)) {
        next.delete(planId);
      } else {
        next.add(planId);
      }
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    const allFilteredIds = filteredPlans.map(p => p.id);
    const areAllSelected = allFilteredIds.every(id => selectedPlanIds.has(id));
    if (areAllSelected) {
      setSelectedPlanIds(prev => {
        const next = new Set(prev);
        allFilteredIds.forEach(id => next.delete(id));
        return next;
      });
    } else {
      setSelectedPlanIds(prev => {
        const next = new Set(prev);
        allFilteredIds.forEach(id => next.add(id));
        return next;
      });
    }
  };

  const handleLaunchBatchFurnish = () => {
    const selectedPlansList = plans.filter(p => selectedPlanIds.has(p.id));
    if (selectedPlansList.length === 0) return;
    if (onOpenBatchFurnish) {
      onOpenBatchFurnish(selectedPlansList);
    }
  };

  const handleDeletePlan = async (e: React.MouseEvent, plan: PromotionPlan) => {
    e.stopPropagation();
    if (!confirm(`¿Eliminar plano "${plan.original_filename}"?`)) return;

    try {
      await deletePlan(plan.id, plan.file_path);
      setPlans(prev => prev.filter(p => p.id !== plan.id));
    } catch (err: any) {
      alert(`Error al eliminar plano: ${err.message || 'Error'}`);
    }
  };

  const clearRendersInLocalPlans = (targetIds: Set<string>) => {
    setPlans(prev =>
      prev.map(p => {
        if (!targetIds.has(p.id)) return p;
        const cleanedMeta: Record<string, any> = { ...(p.metadata || {}), hasRender: false };
        delete cleanedMeta.renderUrl;
        delete cleanedMeta.renderFilePath;
        delete cleanedMeta.renders;
        delete cleanedMeta.renderedAt;
        return { ...p, metadata: cleanedMeta };
      })
    );
  };

  const handleDeletePlanRenders = async (e: React.MouseEvent, plan: PromotionPlan) => {
    e.stopPropagation();
    if (deletingRendersPlanId) return;
    const rendersCount = Array.isArray(plan.metadata?.renders) ? plan.metadata.renders.length : 1;
    const msg =
      rendersCount > 1
        ? `¿Borrar los ${rendersCount} renders almacenados de "${plan.original_filename}"? El plano base se mantendrá.`
        : `¿Borrar el render almacenado de "${plan.original_filename}"? El plano base se mantendrá.`;
    if (!confirm(msg)) return;

    setDeletingRendersPlanId(plan.id);
    try {
      await deleteAllPlanRenders(plan.id);
      clearRendersInLocalPlans(new Set([plan.id]));
      onRendersDeleted?.([plan.id]);
    } catch (err: any) {
      alert(`Error al borrar render(s): ${err.message || 'Error desconocido'}`);
    } finally {
      setDeletingRendersPlanId(null);
    }
  };

  const selectedFurnishedPlanIds = plans
    .filter(
      p =>
        selectedPlanIds.has(p.id) &&
        (Boolean(p.metadata?.renderUrl) || (Array.isArray(p.metadata?.renders) && p.metadata.renders.length > 0))
    )
    .map(p => p.id);

  const handleDeleteSelectedRenders = async () => {
    if (selectedFurnishedPlanIds.length === 0 || isDeletingBulkRenders) return;
    if (
      !confirm(
        `¿Borrar los renders almacenados de ${selectedFurnishedPlanIds.length} plano(s) seleccionado(s)? Los planos base se conservarán.`
      )
    ) {
      return;
    }

    setIsDeletingBulkRenders(true);
    try {
      const { deletedPlanIds, failedCount } = await deleteBulkPlanRenders(selectedFurnishedPlanIds);
      if (deletedPlanIds.length > 0) {
        clearRendersInLocalPlans(new Set(deletedPlanIds));
        onRendersDeleted?.(deletedPlanIds);
      }
      setSelectedPlanIds(new Set());
      if (failedCount > 0) {
        alert(`Se borraron renders de ${deletedPlanIds.length} planos, pero fallaron ${failedCount}.`);
      }
    } catch (err: any) {
      alert(`Error al borrar renders seleccionados: ${err.message || 'Error'}`);
    } finally {
      setIsDeletingBulkRenders(false);
    }
  };

  const handleOpenLocationEditor = async (e: React.MouseEvent, plan: PromotionPlan) => {
    e.stopPropagation();
    setEditingPlan(plan);
    setEditPortal(plan.portal || 'Portal 1');
    setEditUnitIdentifier(plan.unit_identifier || '');
    setEditTypology(plan.typology || '');
    setEditOrientation((plan.orientation as PlanOrientation) || '');
    setEditLocationFile(null);
    setEditReusePlan(null);
    setEditClearLocation(false);
    setEditPreviewDataUrl(null);
    setEditError(null);

    if (plan.location_plan_storage_url || plan.location_plan_file_path) {
      setIsLoadingEditPreview(true);
      try {
        const previewUrl = await fetchLocationPlanDataUrl(plan);
        setEditPreviewDataUrl(previewUrl);
      } catch (err: any) {
        console.warn('No se pudo previsualizar plano de ubicación actual:', err);
      } finally {
        setIsLoadingEditPreview(false);
      }
    }
  };

  const handleLocationFileChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setEditLocationFile(file);
    setEditReusePlan(null);
    setEditClearLocation(false);
    setEditError(null);
    setIsLoadingEditPreview(true);
    try {
      const dataUrl = await convertLocationPlanBlobToDataUrl(file, file.type, file.name);
      setEditPreviewDataUrl(dataUrl);
    } catch (err: any) {
      setEditError(`No se pudo previsualizar el archivo: ${err.message || 'Formato no soportado'}`);
    } finally {
      setIsLoadingEditPreview(false);
      e.target.value = '';
    }
  };

  const handleSelectExistingLocationPlan = async (ref: {
    filename: string;
    filePath: string;
    storageUrl: string;
    mimeType: string;
  }) => {
    setEditLocationFile(null);
    setEditReusePlan(ref);
    setEditClearLocation(false);
    setEditError(null);
    setIsLoadingEditPreview(true);
    try {
      const previewUrl = await fetchLocationPlanDataUrl({
        location_plan_filename: ref.filename,
        location_plan_file_path: ref.filePath,
        location_plan_storage_url: ref.storageUrl,
        location_plan_mime_type: ref.mimeType
      });
      setEditPreviewDataUrl(previewUrl);
    } catch {
      setEditPreviewDataUrl(null);
    } finally {
      setIsLoadingEditPreview(false);
    }
  };

  const handleSaveLocationAndOrientation = async () => {
    if (!editingPlan) return;
    setIsSavingLocationMeta(true);
    setEditError(null);
    try {
      const updated = await updatePlanLocationAndOrientation({
        planId: editingPlan.id,
        promotionId: editingPlan.promotion_id,
        portal: editPortal,
        unit_identifier: editUnitIdentifier,
        typology: editTypology,
        orientation: editOrientation || null,
        locationFile: editLocationFile,
        reuseLocationPlan: editReusePlan,
        clearLocationPlan: editClearLocation
      });
      setPlans(prev =>
        prev.map(p =>
          p.id === updated.id
            ? {
                ...p,
                ...updated,
                // Conservar URLs firmadas activas de miniaturas si ya estaban resueltas
                storage_url: p.storage_url || updated.storage_url,
                metadata: p.metadata || updated.metadata
              }
            : p
        )
      );
      if (onPlanUpdated) {
        onPlanUpdated(updated);
      }
      setEditingPlan(null);
    } catch (err: any) {
      setEditError(err.message || 'Error al guardar orientación y ubicación.');
    } finally {
      setIsSavingLocationMeta(false);
    }
  };

  // Lista única de planos de ubicación ya subidos en esta promoción para reutilización rápida
  const reusableLocationPlans = Array.from(
    new Map(
      plans
        .filter(p => p.location_plan_file_path && p.location_plan_storage_url)
        .map(p => [
          p.location_plan_file_path!,
          {
            filename: p.location_plan_filename || 'ubicacion.pdf',
            filePath: p.location_plan_file_path!,
            storageUrl: p.location_plan_storage_url!,
            mimeType: p.location_plan_mime_type || 'application/pdf'
          }
        ])
    ).values()
  );

  // Filtrado
  const portalsList = Array.from(new Set(plans.map(p => p.portal))).filter(Boolean);
  const typologiesList = Array.from(new Set(plans.map(p => p.typology))).filter(Boolean);

  const filteredPlans = plans.filter(p => {
    if (onlyFurnishedFilter) {
      const hasR = Boolean(p.metadata?.renderUrl) || (Array.isArray(p.metadata?.renders) && p.metadata.renders.length > 0);
      if (!hasR) return false;
    }
    if (selectedPortalFilter !== 'all' && p.portal !== selectedPortalFilter) return false;
    if (selectedTypologyFilter !== 'all' && p.typology !== selectedTypologyFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = p.original_filename.toLowerCase().includes(q);
      const matchUnit = p.unit_identifier?.toLowerCase().includes(q);
      const matchPortal = p.portal.toLowerCase().includes(q);
      const matchTypology = p.typology.toLowerCase().includes(q);
      return matchName || matchUnit || matchPortal || matchTypology;
    }
    return true;
  });

  const furnishedCount = plans.filter(p => Boolean(p.metadata?.renderUrl) || (Array.isArray(p.metadata?.renders) && p.metadata.renders.length > 0)).length;

  const activePromo = promotions.find(p => p.id === selectedPromoId);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-xs animate-fadeIn">
      <div className="relative w-full max-w-6xl bg-white border border-stone-200 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] text-slate-800">
        {/* Encabezado Claro */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-stone-200 bg-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0F2C59] flex items-center justify-center text-white shadow-sm">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
                Planos de Promociones Inmobiliarias
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-medium">
                  Biblioteca Supabase
                </span>
              </h2>
              <p className="text-xs text-slate-500">
                Selecciona cualquier plano almacenado en la nube para renderizarlo en 3D o editarlo.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {plans.length > 0 && (
              <button
                onClick={() => {
                  setIsSelectionMode(!isSelectionMode);
                  if (isSelectionMode) setSelectedPlanIds(new Set());
                }}
                className={`px-3 py-2 rounded-xl text-xs font-semibold shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer border ${
                  isSelectionMode
                    ? 'bg-amber-500 hover:bg-amber-600 text-white border-amber-600'
                    : 'bg-stone-100 hover:bg-stone-200 text-slate-700 border-stone-300'
                }`}
                title="Seleccionar varios planos para aplicarles el mismo amueblado"
              >
                <span className="material-symbols-outlined text-[16px]">
                  {isSelectionMode ? 'check_box' : 'checklist'}
                </span>
                <span>{isSelectionMode ? 'Salir de Selección' : 'Selección Múltiple'}</span>
              </button>
            )}
            <button
              onClick={() => {
                onClose();
                onOpenBatchUpload();
              }}
              className="px-3.5 py-2 bg-[#0F2C59] hover:bg-[#16385e] text-white rounded-xl text-xs font-semibold shadow-sm flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
              </svg>
              <span>+ Subida Masiva</span>
            </button>
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-stone-100 rounded-lg transition-colors cursor-pointer"
              title="Cerrar ventana"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Pestañas de Vista Rápida: Todos vs Solo Amueblados */}
        <div className="px-6 py-2 bg-white border-b border-stone-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setOnlyFurnishedFilter(false)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                !onlyFurnishedFilter
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-stone-100'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">folder_open</span>
              <span>Todos los planos ({plans.length})</span>
            </button>
            <button
              onClick={() => setOnlyFurnishedFilter(true)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                onlyFurnishedFilter
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">auto_awesome</span>
              <span>Solo Planos Amueblados ({furnishedCount})</span>
            </button>
          </div>
          {onlyFurnishedFilter && (
            <span className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              Mostrando solo los planos que ya tienen render generado
            </span>
          )}
        </div>

        {/* Barra de Filtros Clara */}
        <div className="p-4 bg-stone-50 border-b border-stone-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Selector de Promoción */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">Promoción</label>
            <select
              value={selectedPromoId}
              onChange={e => setSelectedPromoId(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-stone-300 rounded-lg text-slate-800 text-xs focus:ring-2 focus:ring-[#0F2C59]/20 focus:border-[#0F2C59] outline-none shadow-2xs"
            >
              {promotions.length === 0 ? (
                <option value="">(Sin promociones)</option>
              ) : (
                promotions.map(p => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))
              )}
            </select>
          </div>

          {/* Filtro Portal */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">Portal</label>
            <select
              value={selectedPortalFilter}
              onChange={e => setSelectedPortalFilter(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-stone-300 rounded-lg text-slate-800 text-xs focus:ring-2 focus:ring-[#0F2C59]/20 focus:border-[#0F2C59] outline-none shadow-2xs"
            >
              <option value="all">Todos los portales</option>
              {portalsList.map(port => (
                <option key={port} value={port}>{port}</option>
              ))}
            </select>
          </div>

          {/* Filtro Tipología */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">Tipología</label>
            <select
              value={selectedTypologyFilter}
              onChange={e => setSelectedTypologyFilter(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-stone-300 rounded-lg text-slate-800 text-xs focus:ring-2 focus:ring-[#0F2C59]/20 focus:border-[#0F2C59] outline-none shadow-2xs"
            >
              <option value="all">Todas las tipologías</option>
              {typologiesList.map(tip => (
                <option key={tip} value={tip}>{tip}</option>
              ))}
            </select>
          </div>

          {/* Buscador de texto */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">Buscar</label>
            <input
              type="text"
              placeholder="Buscar por vivienda, nombre..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-stone-300 rounded-lg text-slate-800 text-xs focus:ring-2 focus:ring-[#0F2C59]/20 focus:border-[#0F2C59] outline-none shadow-2xs"
            />
          </div>
        </div>

        {/* Barra contextual cuando la selección múltiple está activa */}
        {isSelectionMode && (
          <div className="px-6 py-2.5 bg-amber-50 border-b border-amber-200/80 flex items-center justify-between text-xs animate-fadeIn">
            <div className="flex items-center gap-3">
              <span className="font-bold text-amber-900 flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[18px] text-amber-600">checklist</span>
                Modo selección activa:
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-amber-200 text-amber-900 font-bold">
                {selectedPlanIds.size} de {filteredPlans.length} seleccionados
              </span>
              <button
                onClick={handleSelectAllFiltered}
                className="text-amber-800 hover:text-amber-950 font-semibold underline cursor-pointer ml-1"
              >
                {filteredPlans.length > 0 && filteredPlans.every(p => selectedPlanIds.has(p.id))
                  ? 'Deseleccionar todos'
                  : 'Seleccionar todos los visibles'}
              </button>
            </div>

            <div className="flex items-center gap-2">
              {selectedFurnishedPlanIds.length > 0 && (
                <button
                  type="button"
                  onClick={handleDeleteSelectedRenders}
                  disabled={isDeletingBulkRenders}
                  className="px-3.5 py-1.5 rounded-xl font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white"
                  title="Eliminar únicamente los renders generados de los planos seleccionados"
                >
                  <span className="material-symbols-outlined text-[16px]">
                    {isDeletingBulkRenders ? 'progress_activity' : 'layers_clear'}
                  </span>
                  <span>
                    {isDeletingBulkRenders
                      ? 'Borrando...'
                      : `Borrar renders (${selectedFurnishedPlanIds.length})`}
                  </span>
                </button>
              )}

              <button
                onClick={handleLaunchBatchFurnish}
                disabled={selectedPlanIds.size === 0 || isDeletingBulkRenders}
                className={`px-4 py-1.5 rounded-xl font-bold flex items-center gap-2 shadow-xs transition-all cursor-pointer ${
                  selectedPlanIds.size > 0
                    ? 'bg-amber-600 hover:bg-amber-700 text-white shadow-amber-600/20 hover:scale-[1.02]'
                    : 'bg-stone-200 text-stone-400 cursor-not-allowed'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">auto_awesome</span>
                <span>Amueblar {selectedPlanIds.size} seleccionados con IA</span>
              </button>
            </div>
          </div>
        )}

        {/* Galería de Planos Clara */}
        <div className="flex-1 overflow-y-auto p-6 bg-[#FAF8F5]">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-20 text-slate-500 space-y-3">
              <svg className="w-8 h-8 animate-spin text-[#0F2C59]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
              </svg>
              <p className="text-sm font-medium">Cargando planos de la promoción...</p>
            </div>
          ) : filteredPlans.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-white border border-stone-200 text-slate-400 flex items-center justify-center shadow-xs">
                <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 13h6m-3-3v6m5 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-800">No se han encontrado planos</h3>
                <p className="text-xs text-slate-500 mt-1 max-w-sm">
                  {plans.length === 0
                    ? `La promoción "${activePromo?.name || ''}" aún no tiene planos subidos.`
                    : 'Ningún plano coincide con los filtros seleccionados.'}
                </p>
              </div>
              {plans.length > 0 && (selectedPortalFilter !== 'all' || selectedTypologyFilter !== 'all' || searchQuery.trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPortalFilter('all');
                    setSelectedTypologyFilter('all');
                    setSearchQuery('');
                  }}
                  className="px-4 py-2 bg-stone-200 hover:bg-stone-300 text-slate-800 rounded-xl text-xs font-semibold transition cursor-pointer"
                >
                  Restablecer filtros y ver todos ({plans.length} planos)
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {filteredPlans.map(plan => {
                const isPdf = plan.original_filename.toLowerCase().endsWith('.pdf');
                const isCurrentLoading = loadingPlanId === plan.id;
                const isSelected = selectedPlanIds.has(plan.id);

                return (
                  <div
                    key={plan.id}
                    onClick={() => !isCurrentLoading && handleSelectPlan(plan)}
                    className={`group relative bg-white rounded-xl overflow-hidden shadow-xs hover:shadow-md cursor-pointer transition-all flex flex-col ${
                      isSelected
                        ? 'border-2 border-amber-500 ring-2 ring-amber-500/20'
                        : 'border border-stone-200 hover:border-[#0F2C59]'
                    }`}
                  >
                    {/* Contenedor de previsualización */}
                    <div className="relative aspect-video bg-stone-100 overflow-hidden flex items-center justify-center border-b border-stone-200">
                      {plan.metadata?.renderUrl ? (
                        <img
                          src={plan.metadata.renderUrl}
                          alt={`Amueblado - ${plan.original_filename}`}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          loading="lazy"
                        />
                      ) : isPdf ? (
                        <div className="flex flex-col items-center justify-center text-slate-400 group-hover:text-rose-600 transition-colors">
                          <svg className="w-10 h-10 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                          </svg>
                          <span className="text-[10px] font-bold tracking-wider">PLANO PDF</span>
                        </div>
                      ) : (
                        <img
                          src={plan.storage_url}
                          alt={plan.original_filename}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          loading="lazy"
                        />
                      )}

                      {/* Checkbox de selección múltiple */}
                      {isSelectionMode && (
                        <div className="absolute top-2 right-2 z-10">
                          <div
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleSelectPlan(plan.id);
                            }}
                            className={`w-6 h-6 rounded-md flex items-center justify-center transition-all cursor-pointer shadow-sm ${
                              isSelected
                                ? 'bg-amber-500 text-white border-2 border-white'
                                : 'bg-white/90 text-transparent border-2 border-slate-400 hover:border-amber-500'
                            }`}
                          >
                            <span className="material-symbols-outlined text-[18px] font-bold">check</span>
                          </div>
                        </div>
                      )}

                      {/* Badges superiores */}
                      <div className="absolute top-2 left-2 flex flex-wrap gap-1">
                        <span className="px-2 py-0.5 rounded-md bg-white/95 text-[10px] font-bold text-[#0F2C59] border border-stone-200 shadow-2xs backdrop-blur-xs">
                          {plan.portal}
                        </span>
                        {plan.unit_identifier && (
                          <span className="px-2 py-0.5 rounded-md bg-white/95 text-[10px] font-bold text-sky-800 border border-stone-200 shadow-2xs backdrop-blur-xs">
                            {plan.unit_identifier}
                          </span>
                        )}
                        {plan.metadata?.hasRender && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-[10px] font-bold text-white shadow-2xs flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-white"></span>
                            {Array.isArray(plan.metadata?.renders) && plan.metadata.renders.length > 1
                              ? `${plan.metadata.renders.length} Renders`
                              : 'Amueblado'}
                          </span>
                        )}
                        {plan.orientation && (
                          <span
                            className="px-2 py-0.5 rounded-md bg-[#0F2338] text-[10px] font-bold text-white shadow-2xs"
                            title={`Orientación: ${getOrientationInfo(plan.orientation)?.label || plan.orientation}`}
                          >
                            {getOrientationInfo(plan.orientation)?.shortLabel || plan.orientation}
                          </span>
                        )}
                        {plan.location_plan_storage_url && (
                          <span
                            className="px-2 py-0.5 rounded-md bg-teal-600 text-[10px] font-bold text-white shadow-2xs"
                            title={`Ubicación asociada: ${plan.location_plan_filename || 'PDF'}`}
                          >
                            Planta ✓
                          </span>
                        )}
                      </div>

                      {/* Botones de borrado (render guardado vs plano completo) cuando no está en selección múltiple */}
                      {!isSelectionMode && (
                        <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          {(Boolean(plan.metadata?.renderUrl) ||
                            (Array.isArray(plan.metadata?.renders) && plan.metadata.renders.length > 0)) && (
                            <button
                              type="button"
                              onClick={e => handleDeletePlanRenders(e, plan)}
                              disabled={deletingRendersPlanId === plan.id}
                              className="p-1.5 rounded-lg bg-white/95 hover:bg-amber-600 text-amber-700 hover:text-white border border-amber-200 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                              title="Borrar solo render(s) guardado(s) (conserva el plano base)"
                            >
                              <span className="material-symbols-outlined text-[14px] block leading-none">
                                {deletingRendersPlanId === plan.id ? 'progress_activity' : 'layers_clear'}
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={e => handleDeletePlan(e, plan)}
                            className="p-1.5 rounded-lg bg-white/95 hover:bg-rose-600 text-slate-500 hover:text-white border border-stone-200 shadow-xs transition-colors cursor-pointer"
                            title="Eliminar plano completo de la promoción"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        </div>
                      )}

                      {/* Indicador de carga al hacer clic */}
                      {isCurrentLoading && (
                        <div className="absolute inset-0 bg-white/90 backdrop-blur-xs flex flex-col items-center justify-center text-[#0F2C59] gap-2">
                          <svg className="w-6 h-6 animate-spin text-[#0F2C59]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
                          </svg>
                          <span className="text-xs font-semibold">Abriendo en lienzo...</span>
                        </div>
                      )}
                    </div>

                    {/* Metadatos inferiores */}
                    <div className="p-3 flex-1 flex flex-col justify-between">
                      <div>
                        <div className="text-xs font-bold text-slate-900 truncate" title={plan.original_filename}>
                          {plan.original_filename}
                        </div>
                        <div className="text-[11px] text-amber-700 font-semibold mt-0.5 truncate">
                          {plan.typology}
                        </div>
                      </div>

                      <div className="mt-3 pt-2 border-t border-stone-100 flex items-center justify-between gap-2 text-[10px] text-slate-500">
                        {!isSelectionMode ? (
                          <button
                            type="button"
                            onClick={(e) => handleOpenLocationEditor(e, plan)}
                            className={`px-2 py-1 rounded-md font-bold transition flex items-center gap-1 cursor-pointer border ${
                              plan.location_plan_storage_url || plan.orientation
                                ? 'bg-sky-50 text-[#0F2338] border-sky-200 hover:bg-sky-100'
                                : 'bg-stone-50 text-slate-600 border-stone-200 hover:bg-stone-100 hover:text-[#0F2338]'
                            }`}
                            title="Editar datos de vivienda (portal, letra, tipología), orientación y ubicación"
                          >
                            <span className="material-symbols-outlined text-[13px]">edit</span>
                            <span>{plan.location_plan_storage_url || plan.orientation ? 'Editar datos / ubic.' : 'Editar datos'}</span>
                          </button>
                        ) : (
                          <span>
                            {plan.file_size ? `${(plan.file_size / 1024).toFixed(0)} KB` : ''}
                          </span>
                        )}
                        <span className={`font-bold transition-transform flex items-center gap-1 ${
                          isSelectionMode
                            ? isSelected ? 'text-amber-600' : 'text-slate-400'
                            : 'text-[#0F2C59] group-hover:translate-x-0.5'
                        }`}>
                          {isSelectionMode ? (isSelected ? '✓ Seleccionado' : 'Hacer clic para marcar') : 'Cargar plano ➔'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Pie */}
        <div className="flex items-center justify-between px-6 py-3.5 border-t border-stone-200 bg-white text-xs text-slate-500">
          <span>Mostrando {filteredPlans.length} de {plans.length} planos en "{activePromo?.name || 'Promoción'}"</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-slate-600 hover:text-slate-900 hover:bg-stone-100 rounded-lg font-medium transition cursor-pointer"
          >
            Cerrar
          </button>
        </div>

        {/* Sub-modal para asociar Plano de Planta con Sombra (PDF) y Orientación */}
        {editingPlan && (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
            onClick={() => !isSavingLocationMeta && setEditingPlan(null)}
          >
            <div
              className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-6 py-4 bg-[#0F2338] text-white flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold">Editar Datos de Vivienda y Ubicación</h3>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {editPortal || editingPlan.portal} {editUnitIdentifier ? `· ${editUnitIdentifier}` : ''} · {editingPlan.original_filename}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isSavingLocationMeta}
                  onClick={() => setEditingPlan(null)}
                  className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px]">close</span>
                </button>
              </div>

              <div className="p-6 overflow-y-auto space-y-5">
                {editError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                    {editError}
                  </div>
                )}

                {/* Datos identificativos de la vivienda */}
                <div className="space-y-2.5">
                  <label className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                    1. Datos identificativos de la vivienda
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <span className="text-[11px] font-semibold text-slate-500 block mb-1">Portal</span>
                      <input
                        type="text"
                        value={editPortal}
                        onChange={(e) => setEditPortal(e.target.value)}
                        placeholder="Ej. Portal 12"
                        className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-[#0F2338]/20 focus:border-[#0F2338] outline-none"
                      />
                    </div>
                    <div>
                      <span className="text-[11px] font-semibold text-slate-500 block mb-1">Vivienda / Letra</span>
                      <input
                        type="text"
                        value={editUnitIdentifier}
                        onChange={(e) => setEditUnitIdentifier(e.target.value)}
                        placeholder="Ej. Letra D"
                        className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-[#0F2338]/20 focus:border-[#0F2338] outline-none"
                      />
                    </div>
                    <div>
                      <span className="text-[11px] font-semibold text-slate-500 block mb-1">Tipología</span>
                      <input
                        type="text"
                        value={editTypology}
                        onChange={(e) => setEditTypology(e.target.value)}
                        placeholder="Ej. 3 Dormitorios"
                        className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-[#0F2338]/20 focus:border-[#0F2338] outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Selector de Orientación */}
                <div className="space-y-2 pt-2 border-t border-stone-200">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                      2. Orientación de la vivienda
                    </label>
                    {editOrientation && (
                      <button
                        type="button"
                        onClick={() => setEditOrientation('')}
                        className="text-[11px] font-semibold text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        Limpiar
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {PLAN_ORIENTATIONS.map((ori) => {
                      const active = editOrientation === ori.value;
                      return (
                        <button
                          key={ori.value}
                          type="button"
                          onClick={() => setEditOrientation(ori.value)}
                          className={`px-3 py-2 rounded-xl border text-xs font-bold transition flex items-center justify-between cursor-pointer ${
                            active
                              ? 'bg-[#0F2338] text-white border-[#0F2338] shadow-sm'
                              : 'bg-white text-slate-700 border-stone-200 hover:border-[#0F2338]/50 hover:bg-stone-50'
                          }`}
                        >
                          <span>{ori.label}</span>
                          <span className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded ${
                            active ? 'bg-white/15 text-white' : 'bg-stone-100 text-slate-500'
                          }`}>
                            {ori.shortLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Subida / Asociación de PDF de Planta con Sombra */}
                <div className="space-y-3 pt-2 border-t border-stone-200">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                      3. Plano de planta con sombra de la vivienda (PDF o Imagen)
                    </label>
                    {(editPreviewDataUrl || editingPlan.location_plan_storage_url) && !editClearLocation && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditLocationFile(null);
                          setEditReusePlan(null);
                          setEditClearLocation(true);
                          setEditPreviewDataUrl(null);
                        }}
                        className="text-[11px] font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
                      >
                        Quitar plano asociado
                      </button>
                    )}
                  </div>

                  <input
                    ref={locationFileInputRef}
                    type="file"
                    accept=".pdf,application/pdf,image/png,image/jpeg,image/webp"
                    onChange={handleLocationFileChosen}
                    className="hidden"
                  />

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
                    <button
                      type="button"
                      onClick={() => locationFileInputRef.current?.click()}
                      className="flex flex-col items-center justify-center p-5 rounded-xl border-2 border-dashed border-stone-300 hover:border-[#0F2338] hover:bg-sky-50/40 transition text-center gap-2 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[32px] text-[#0F2338]">upload_file</span>
                      <div className="text-xs font-bold text-slate-800">
                        {editLocationFile
                          ? `Archivo seleccionado: ${editLocationFile.name}`
                          : 'Subir PDF o imagen de ubicación'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Acepta tus PDF con la vivienda sombreada (página 1)
                      </div>
                    </button>

                    <div className="rounded-xl border border-stone-200 bg-stone-50 flex items-center justify-center p-3 min-h-[140px] relative overflow-hidden">
                      {isLoadingEditPreview ? (
                        <div className="flex flex-col items-center gap-1.5 text-slate-500 text-xs">
                          <span className="material-symbols-outlined animate-spin text-[22px]">progress_activity</span>
                          <span>Procesando vista previa del PDF...</span>
                        </div>
                      ) : editPreviewDataUrl ? (
                        <img
                          src={editPreviewDataUrl}
                          alt="Vista previa plano con sombra"
                          className="max-h-[150px] max-w-full object-contain mix-blend-multiply"
                        />
                      ) : (
                        <span className="text-xs text-slate-400 text-center px-4">
                          Sin plano de ubicación asociado todavía
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Reutilizar PDF ya subido a otro plano de la promoción */}
                  {reusableLocationPlans.length > 0 && (
                    <div className="pt-1">
                      <span className="text-[11px] font-semibold text-slate-500 block mb-1.5">
                        O reutilizar un PDF ya subido en esta promoción:
                      </span>
                      <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                        {reusableLocationPlans.map((ref) => {
                          const isCurrent =
                            !editLocationFile &&
                            !editClearLocation &&
                            ((editReusePlan && editReusePlan.filePath === ref.filePath) ||
                              (!editReusePlan && editingPlan.location_plan_file_path === ref.filePath));
                          return (
                            <button
                              key={ref.filePath}
                              type="button"
                              onClick={() => handleSelectExistingLocationPlan(ref)}
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition truncate max-w-[230px] cursor-pointer ${
                                isCurrent
                                  ? 'bg-teal-600 text-white border-teal-600'
                                  : 'bg-white text-slate-700 border-stone-200 hover:border-teal-500'
                              }`}
                              title={ref.filename}
                            >
                              {ref.filename}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="px-6 py-4 bg-stone-50 border-t border-stone-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isSavingLocationMeta}
                  onClick={() => setEditingPlan(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-stone-200/70 transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isSavingLocationMeta}
                  onClick={handleSaveLocationAndOrientation}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-[#0F2338] hover:bg-[#1a3656] text-white shadow-sm transition flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {isSavingLocationMeta ? (
                    <>
                      <span className="material-symbols-outlined animate-spin text-[16px]">progress_activity</span>
                      <span>Guardando...</span>
                    </>
                  ) : (
                    <>
                      <span className="material-symbols-outlined text-[16px]">save</span>
                      <span>Guardar en Supabase</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
