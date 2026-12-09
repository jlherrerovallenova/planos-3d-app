import React, { useState, useEffect } from 'react';

export interface SavedRenderVersionItem {
  id: string;
  url: string;
  filePath?: string;
  createdAt: string;
  style?: string;
}

interface SavedRendersModalProps {
  isOpen: boolean;
  onClose: () => void;
  planTitle: string;
  renders: SavedRenderVersionItem[];
  activeRenderUrl: string;
  onSelectRender: (url: string) => void;
  onDeleteVersions: (targets: SavedRenderVersionItem[]) => Promise<void>;
  isDeleting: boolean;
}

export function SavedRendersModal({
  isOpen,
  onClose,
  planTitle,
  renders,
  activeRenderUrl,
  onSelectRender,
  onDeleteVersions,
  isDeleting
}: SavedRendersModalProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (isOpen) {
      setSelectedIds(new Set());
    }
  }, [isOpen, renders.length]);

  if (!isOpen) return null;

  const getItemKey = (item: SavedRenderVersionItem, idx: number) => item.id || item.url || String(idx);

  const toggleSelect = (key: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const allKeys = renders.map((r, i) => getItemKey(r, i));
  const areAllSelected = renders.length > 0 && allKeys.every((k) => selectedIds.has(k));

  const handleToggleAll = () => {
    if (areAllSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(allKeys));
    }
  };

  const handleDeleteSelected = async () => {
    const targets = renders.filter((r, i) => selectedIds.has(getItemKey(r, i)));
    if (targets.length === 0 || isDeleting) return;
    if (
      !confirm(
        `¿Eliminar ${targets.length} versión(es) renderizada(s) de "${planTitle}"? Esta acción no se puede deshacer.`
      )
    ) {
      return;
    }
    await onDeleteVersions(targets);
    setSelectedIds(new Set());
  };

  const handleDeleteOne = async (e: React.MouseEvent, item: SavedRenderVersionItem, versionNum: number) => {
    e.stopPropagation();
    if (isDeleting) return;
    if (!confirm(`¿Eliminar Versión ${versionNum} (${item.style || 'Render'}) de Supabase?`)) return;
    await onDeleteVersions([item]);
  };

  const formatDate = (iso: string) => {
    try {
      const d = new Date(iso);
      if (isNaN(d.getTime())) return '';
      return d.toLocaleString('es-ES', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return '';
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn font-sans"
      onClick={() => !isDeleting && onClose()}
    >
      <div
        className="relative w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh] text-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera */}
        <div className="bg-[#0F2338] text-white px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px] text-amber-300">photo_library</span>
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold truncate">
                Renders guardados ({renders.length})
              </h3>
              <p className="text-xs text-slate-300 truncate">{planTitle}</p>
            </div>
          </div>

          <button
            type="button"
            disabled={isDeleting}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {/* Barra de acciones */}
        {renders.length > 0 && (
          <div className="px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleToggleAll}
                disabled={isDeleting}
                className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg font-semibold text-slate-700 transition cursor-pointer"
              >
                {areAllSelected ? 'Deseleccionar todos' : 'Seleccionar todos'}
              </button>
              {selectedIds.size > 0 && (
                <span className="font-bold text-slate-700">
                  {selectedIds.size} seleccionado(s)
                </span>
              )}
            </div>

            {selectedIds.size > 0 && (
              <button
                type="button"
                onClick={handleDeleteSelected}
                disabled={isDeleting}
                className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white rounded-xl font-bold shadow-xs transition flex items-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">
                  {isDeleting ? 'progress_activity' : 'delete'}
                </span>
                <span>
                  {isDeleting ? 'Eliminando...' : `Eliminar seleccionados (${selectedIds.size})`}
                </span>
              </button>
            )}
          </div>
        )}

        {/* Cuadrícula de versiones */}
        <div className="flex-1 overflow-y-auto p-6 bg-[#FAF8F5]">
          {renders.length === 0 ? (
            <div className="py-16 text-center text-slate-500 text-sm">
              Este plano ya no tiene renders almacenados en la nube.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {renders.map((item, idx) => {
                const versionNum = renders.length - idx;
                const key = getItemKey(item, idx);
                const isSelected = selectedIds.has(key);
                const isActive = item.url === activeRenderUrl;

                return (
                  <div
                    key={key}
                    onClick={() => {
                      onSelectRender(item.url);
                      onClose();
                    }}
                    className={`group relative bg-white rounded-xl overflow-hidden shadow-xs hover:shadow-md transition-all cursor-pointer flex flex-col border ${
                      isSelected
                        ? 'border-rose-500 ring-2 ring-rose-500/25'
                        : isActive
                        ? 'border-emerald-500 ring-2 ring-emerald-500/20'
                        : 'border-slate-200 hover:border-[#0F2338]'
                    }`}
                  >
                    {/* Miniatura */}
                    <div className="relative aspect-video bg-white border-b border-slate-100 overflow-hidden flex items-center justify-center">
                      <img
                        src={item.url}
                        alt={`Versión ${versionNum}`}
                        className="w-full h-full object-contain group-hover:scale-103 transition-transform duration-200"
                        loading="lazy"
                      />

                      {/* Checkbox de selección */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSelect(key);
                        }}
                        className={`absolute top-2 left-2 w-6 h-6 rounded-md flex items-center justify-center transition shadow-xs cursor-pointer ${
                          isSelected
                            ? 'bg-rose-600 text-white border-2 border-white'
                            : 'bg-white/95 text-transparent border-2 border-slate-400 hover:border-rose-500'
                        }`}
                        title="Seleccionar para borrado múltiple"
                      >
                        <span className="material-symbols-outlined text-[16px] font-bold">check</span>
                      </button>

                      {/* Badge activo */}
                      {isActive && (
                        <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-bold shadow-xs">
                          En pantalla
                        </span>
                      )}

                      {/* Botón borrar individual */}
                      <button
                        type="button"
                        onClick={(e) => handleDeleteOne(e, item, versionNum)}
                        disabled={isDeleting}
                        className="absolute top-2 right-2 p-1.5 rounded-lg bg-white/95 hover:bg-rose-600 text-slate-600 hover:text-white border border-slate-200 shadow-xs transition cursor-pointer disabled:opacity-50"
                        title={`Eliminar Versión ${versionNum}`}
                      >
                        <span className="material-symbols-outlined text-[16px] block leading-none">delete</span>
                      </button>
                    </div>

                    {/* Info */}
                    <div className="p-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                          <span>Versión {versionNum}</span>
                          {item.style && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold truncate max-w-[135px]">
                              {item.style}
                            </span>
                          )}
                        </div>
                        {item.createdAt && (
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {formatDate(item.createdAt)}
                          </div>
                        )}
                      </div>

                      <span className="text-[11px] font-bold text-[#0F2338] shrink-0 group-hover:translate-x-0.5 transition-transform">
                        Cargar ➔
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Pie */}
        <div className="px-6 py-3 border-t border-slate-200 bg-white flex justify-end">
          <button
            type="button"
            disabled={isDeleting}
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-xl transition cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
