import React, { useState, useEffect } from 'react';
import { Promotion, PromotionPlan } from '../types';
import {
  getPromotions,
  getPlansByPromotion,
  deletePlan,
  fetchPlanFileAsObject
} from '../services/promotionService';
import { isSupabaseConfigured } from '../services/supabaseClient';

interface PromotionPlansGalleryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectPlan: (file: File, planInfo: PromotionPlan, promotionName: string) => void;
  onOpenBatchUpload: () => void;
  onOpenBatchFurnish?: (plans: PromotionPlan[]) => void;
  activePromotionId?: string;
}

export function PromotionPlansGalleryModal({
  isOpen,
  onClose,
  onSelectPlan,
  onOpenBatchUpload,
  onOpenBatchFurnish,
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

            <button
              onClick={handleLaunchBatchFurnish}
              disabled={selectedPlanIds.size === 0}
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
                      </div>

                      {/* Botón borrar (solo si no está en modo selección) */}
                      {!isSelectionMode && (
                        <button
                          type="button"
                          onClick={e => handleDeletePlan(e, plan)}
                          className="absolute top-2 right-2 p-1.5 rounded-lg bg-white/90 hover:bg-rose-600 text-slate-500 hover:text-white border border-stone-200 shadow-xs transition-colors opacity-0 group-hover:opacity-100"
                          title="Eliminar plano"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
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

                      <div className="mt-3 pt-2 border-t border-stone-100 flex items-center justify-between text-[10px] text-slate-500">
                        <span>
                          {plan.file_size ? `${(plan.file_size / 1024).toFixed(0)} KB` : ''}
                        </span>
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
      </div>
    </div>
  );
}
