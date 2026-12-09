import React, { useState, useEffect } from 'react';
import { Promotion, PromotionPlan } from '../../types';
import { getPromotions, getPlansByPromotion, deleteAllPlanRenders } from '../../services/promotionService';
import { isSupabaseConfigured } from '../../services/supabaseClient';

interface TabAmuebladosProps {
  onSelectPlan: (plan: PromotionPlan, promoName: string) => void;
  activePlanId?: string;
  activePromotionId?: string;
  onOpenGallery: () => void;
  onRenderDeleted?: (planId: string) => void;
  refreshTrigger?: number;
}

export function TabAmueblados({
  onSelectPlan,
  activePlanId,
  activePromotionId,
  onOpenGallery,
  onRenderDeleted,
  refreshTrigger = 0
}: TabAmuebladosProps) {
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [selectedPromoId, setSelectedPromoId] = useState<string>(activePromotionId || '');
  const [furnishedPlans, setFurnishedPlans] = useState<PromotionPlan[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [deletingPlanId, setDeletingPlanId] = useState<string | null>(null);
  const [filterPortal, setFilterPortal] = useState<string>('all');
  const [search, setSearch] = useState<string>('');

  useEffect(() => {
    if (isSupabaseConfigured) {
      loadPromotions();
    }
  }, []);

  useEffect(() => {
    if (activePromotionId && activePromotionId !== selectedPromoId) {
      setSelectedPromoId(activePromotionId);
    }
  }, [activePromotionId]);

  useEffect(() => {
    if (selectedPromoId) {
      loadFurnishedPlans(selectedPromoId);
    } else {
      setFurnishedPlans([]);
    }
  }, [selectedPromoId, refreshTrigger]);

  const loadPromotions = async () => {
    try {
      const data = await getPromotions();
      setPromotions(data);
      if (data.length > 0 && !selectedPromoId) {
        setSelectedPromoId(data[0].id);
      }
    } catch (err) {
      console.error('Error cargando promociones:', err);
    }
  };

  const loadFurnishedPlans = async (promoId: string) => {
    setIsLoading(true);
    try {
      const data = await getPlansByPromotion(promoId);
      // Filtrar estrictamente solo aquellos que ya tienen render generado
      const withRenders = data.filter(
        (p) => Boolean(p.metadata?.renderUrl) || (Array.isArray(p.metadata?.renders) && p.metadata.renders.length > 0)
      );
      setFurnishedPlans(withRenders);
    } catch (err) {
      console.error('Error cargando amueblados:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeleteStoredRender = async (e: React.MouseEvent, plan: PromotionPlan) => {
    e.stopPropagation();
    if (deletingPlanId) return;
    const rendersCount = Array.isArray(plan.metadata?.renders) ? plan.metadata.renders.length : 1;
    const msg =
      rendersCount > 1
        ? `¿Eliminar los ${rendersCount} renders guardados de "${plan.original_filename}"? El plano base seguirá disponible en la galería.`
        : `¿Eliminar el render guardado de "${plan.original_filename}"? El plano base seguirá disponible en la galería.`;
    if (!confirm(msg)) return;

    setDeletingPlanId(plan.id);
    try {
      await deleteAllPlanRenders(plan.id);
      setFurnishedPlans((prev) => prev.filter((p) => p.id !== plan.id));
      onRenderDeleted?.(plan.id);
    } catch (err: any) {
      alert(`Error al borrar el render guardado: ${err?.message || 'Error desconocido'}`);
    } finally {
      setDeletingPlanId(null);
    }
  };

  const currentPromo = promotions.find((p) => p.id === selectedPromoId);
  const portals = Array.from(new Set(furnishedPlans.map((p) => p.portal))).filter(Boolean);

  const filtered = furnishedPlans.filter((p) => {
    if (filterPortal !== 'all' && p.portal !== filterPortal) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const matchName = p.original_filename.toLowerCase().includes(q);
      const matchUnit = p.unit_identifier?.toLowerCase().includes(q);
      const matchPortal = p.portal?.toLowerCase().includes(q);
      return matchName || matchUnit || matchPortal;
    }
    return true;
  });

  return (
    <div className="flex flex-col h-full bg-white font-sans text-slate-800">
      {/* Encabezado */}
      <div className="p-4 border-b border-slate-200 bg-slate-50/50">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">view_quilt</span>
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 leading-tight">Planos Amueblados</h2>
              <p className="text-[11px] text-slate-500">Colección de renders generados con IA</p>
            </div>
          </div>
          <button
            onClick={() => loadFurnishedPlans(selectedPromoId)}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg transition cursor-pointer"
            title="Refrescar lista"
          >
            <span className="material-symbols-outlined text-[18px]">refresh</span>
          </button>
        </div>

        {/* Selector de Promoción */}
        <div className="mt-3">
          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
            Promoción
          </label>
          <select
            value={selectedPromoId}
            onChange={(e) => setSelectedPromoId(e.target.value)}
            className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 outline-none shadow-2xs"
          >
            {promotions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {/* Filtros rápidos: Portal y Búsqueda */}
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <div>
            <select
              value={filterPortal}
              onChange={(e) => setFilterPortal(e.target.value)}
              className="w-full px-2 py-1 bg-white border border-slate-300 rounded-lg text-[11px] text-slate-700 focus:ring-1 focus:ring-blue-500 outline-none"
            >
              <option value="all">Todos los portales</option>
              {portals.map((port) => (
                <option key={port} value={port}>
                  {port}
                </option>
              ))}
            </select>
          </div>
          <div>
            <input
              type="text"
              placeholder="Buscar..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full px-2 py-1 bg-white border border-slate-300 rounded-lg text-[11px] text-slate-700 focus:ring-1 focus:ring-blue-500 outline-none"
            />
          </div>
        </div>
      </div>

      {/* Lista de planos amueblados */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {isLoading ? (
          <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-2">
            <span className="material-symbols-outlined animate-spin text-[24px] text-emerald-600">
              progress_activity
            </span>
            <span className="text-xs">Cargando planos amueblados...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 px-4 text-center">
            <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-2">
              <span className="material-symbols-outlined text-[24px]">collections</span>
            </div>
            <h4 className="text-xs font-bold text-slate-700">No hay amueblados en esta vista</h4>
            <p className="text-[11px] text-slate-400 mt-1">
              {furnishedPlans.length === 0
                ? 'Esta promoción aún no tiene planos renderizados o guardados.'
                : 'Ningún plano coincide con el filtro.'}
            </p>
            <button
              onClick={onOpenGallery}
              className="mt-3 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-xs font-semibold transition cursor-pointer"
            >
              Abrir Galería de Planos
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-1">
              {filtered.length} {filtered.length === 1 ? 'plano amueblado' : 'planos amueblados'}
            </div>

            {filtered.map((plan) => {
              const isActive = activePlanId === plan.id;
              const renderUrl = plan.metadata?.renderUrl;
              const rendersCount = Array.isArray(plan.metadata?.renders) ? plan.metadata.renders.length : 1;

              return (
                <div
                  key={plan.id}
                  onClick={() => onSelectPlan(plan, currentPromo?.name || '')}
                  className={`group relative p-2.5 rounded-xl border transition-all cursor-pointer flex gap-3 items-center ${
                    isActive
                      ? 'bg-emerald-50/70 border-emerald-500 shadow-xs ring-1 ring-emerald-500/30'
                      : 'bg-white border-slate-200/90 hover:border-emerald-400 hover:shadow-xs'
                  }`}
                >
                  {/* Miniatura del render */}
                  <div className="w-16 h-16 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0 relative flex items-center justify-center">
                    {renderUrl ? (
                      <img
                        src={renderUrl}
                        alt={plan.original_filename}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                        loading="lazy"
                      />
                    ) : (
                      <span className="material-symbols-outlined text-slate-400 text-[20px]">
                        image
                      </span>
                    )}

                    {rendersCount > 1 && (
                      <span className="absolute bottom-0.5 right-0.5 px-1 py-0.2 bg-black/70 text-white text-[9px] font-bold rounded">
                        +{rendersCount}
                      </span>
                    )}
                  </div>

                  {/* Información */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span className="px-1.5 py-0.2 rounded bg-slate-900 text-white text-[10px] font-bold">
                        {plan.portal}
                      </span>
                      {plan.unit_identifier && (
                        <span className="px-1.5 py-0.2 rounded bg-sky-100 text-sky-800 text-[10px] font-bold">
                          {plan.unit_identifier}
                        </span>
                      )}
                    </div>

                    <div className="text-xs font-bold text-slate-800 truncate" title={plan.original_filename}>
                      {plan.original_filename}
                    </div>

                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {plan.typology || 'Vivienda'}
                    </div>

                    <div className="mt-1 flex items-center justify-between text-[10px]">
                      <span className="text-emerald-700 font-semibold flex items-center gap-0.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        Amueblado IA
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => handleDeleteStoredRender(e, plan)}
                          disabled={deletingPlanId === plan.id}
                          className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer disabled:opacity-50"
                          title="Borrar render(s) guardado(s) de este plano"
                        >
                          <span className="material-symbols-outlined text-[15px]">
                            {deletingPlanId === plan.id ? 'progress_activity' : 'delete'}
                          </span>
                        </button>
                        <span className="text-blue-600 font-bold group-hover:translate-x-0.5 transition-transform">
                          Ver ➔
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Pie con botón de acceso a la Galería completa */}
      <div className="p-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs">
        <button
          onClick={onOpenGallery}
          className="w-full py-2 bg-[#0F2C59] hover:bg-[#16385e] text-white font-bold rounded-xl flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer"
        >
          <span className="material-symbols-outlined text-[17px]">grid_view</span>
          <span>Ver Galería Completa</span>
        </button>
      </div>
    </div>
  );
}
