import { supabase, BUCKET_NAME, isSupabaseConfigured } from './supabaseClient';
import { Promotion, PromotionPlan, BatchUploadPlanItem, PlanOrientation } from '../types';
import { convertLocationPlanBlobToDataUrl } from './orientationHelper';
import { formatPlanUnitIdentifier } from './navyTitleHelper';

/**
 * Obtiene la lista completa de promociones ordenadas por fecha reciente.
 */
export async function getPromotions(): Promise<Promotion[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('promotions')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error al obtener promociones:', error);
    throw error;
  }
  return data || [];
}

/**
 * Crea una nueva promoción en Supabase.
 */
export async function createPromotion(params: {
  name: string;
  description?: string;
  address?: string;
  developer_name?: string;
  agency_name?: string;
}): Promise<Promotion> {
  if (!supabase) throw new Error('Supabase no está configurado');

  const { data, error } = await supabase
    .from('promotions')
    .insert([
      {
        name: params.name.trim(),
        description: params.description?.trim() || null,
        address: params.address?.trim() || null,
        developer_name: params.developer_name?.trim() || null,
        agency_name: params.agency_name?.trim() || null
      }
    ])
    .select()
    .single();

  if (error) {
    console.error('Error al crear promoción:', error);
    throw error;
  }
  return data;
}

/**
 * Elimina una promoción y todos sus planos asociados.
 */
async function deletePromotion(promotionId: string): Promise<void> {
  if (!supabase) return;

  // 1. Obtener lista de archivos para borrarlos de Storage
  const { data: plans } = await supabase
    .from('plans')
    .select('file_path')
    .eq('promotion_id', promotionId);

  if (plans && plans.length > 0) {
    const paths = plans.map(p => p.file_path);
    await supabase.storage.from(BUCKET_NAME).remove(paths);
  }

  // 2. Eliminar registro de la tabla (cascade borrará los planes en DB)
  const { error } = await supabase
    .from('promotions')
    .delete()
    .eq('id', promotionId);

  if (error) {
    console.error('Error al eliminar promoción:', error);
    throw error;
  }
}

function extractStoragePathFromUrl(url?: string, explicitPath?: string): string | null {
  if (explicitPath) return explicitPath;
  if (!url) return null;
  for (const kind of ['public', 'sign']) {
    const marker = `/object/${kind}/${BUCKET_NAME}/`;
    const idx = url.indexOf(marker);
    if (idx !== -1) {
      return decodeURIComponent(url.slice(idx + marker.length).split('?')[0]);
    }
  }
  return null;
}

async function signRenderEntries(
  entries: Array<{ id: string; url: string; filePath?: string; createdAt: string; style?: string }>
): Promise<Array<{ id: string; url: string; filePath?: string; createdAt: string; style?: string }>> {
  if (!supabase || entries.length === 0) return entries;
  const pathsSet = new Set<string>();
  for (const r of entries) {
    const p = extractStoragePathFromUrl(r.url, r.filePath);
    if (p) pathsSet.add(p);
  }
  const paths = Array.from(pathsSet);
  if (paths.length === 0) return entries;

  try {
    const signedMap = new Map<string, string>();
    for (let i = 0; i < paths.length; i += 100) {
      const chunk = paths.slice(i, i + 100);
      const { data: signedList, error } = await supabase.storage.from(BUCKET_NAME).createSignedUrls(chunk, 3600);
      if (!error && Array.isArray(signedList)) {
        for (const entry of signedList) {
          if (entry.path && entry.signedUrl) signedMap.set(entry.path, entry.signedUrl);
        }
      }
    }
    if (signedMap.size === 0) return entries;
    return entries.map((r) => {
      const p = extractStoragePathFromUrl(r.url, r.filePath);
      const signedUrl = p ? signedMap.get(p) : undefined;
      return signedUrl ? { ...r, filePath: r.filePath || p || undefined, url: signedUrl } : r;
    });
  } catch {
    return entries;
  }
}

/**
 * Obtiene todos los planos de una promoción específica, resolviendo URLs firmadas
 * para que las miniaturas funcionen aunque el bucket sea privado (public = false).
 */
export async function getPlansByPromotion(promotionId: string): Promise<PromotionPlan[]> {
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('plans')
    .select('*')
    .eq('promotion_id', promotionId)
    .order('portal', { ascending: true })
    .order('typology', { ascending: true })
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error al obtener planos de la promoción:', error);
    throw error;
  }

  const plans = data || [];
  if (plans.length === 0) return plans;

  try {
    const pathsSet = new Set<string>();
    for (const p of plans) {
      const planPath = extractStoragePathFromUrl(p.storage_url, p.file_path);
      if (planPath) pathsSet.add(planPath);
      const renderPath = extractStoragePathFromUrl(p.metadata?.renderUrl, p.metadata?.renderFilePath);
      if (renderPath) pathsSet.add(renderPath);
    }

    const allPaths = Array.from(pathsSet);
    if (allPaths.length > 0) {
      const signedMap = new Map<string, string>();
      // Firmar en lotes de 100 rutas
      for (let i = 0; i < allPaths.length; i += 100) {
        const chunk = allPaths.slice(i, i + 100);
        const { data: signedList, error: signErr } = await supabase.storage
          .from(BUCKET_NAME)
          .createSignedUrls(chunk, 3600);
        if (!signErr && Array.isArray(signedList)) {
          for (const entry of signedList) {
            if (entry.path && entry.signedUrl) {
              signedMap.set(entry.path, entry.signedUrl);
            }
          }
        }
      }

      if (signedMap.size > 0) {
        return plans.map((p) => {
          const planPath = extractStoragePathFromUrl(p.storage_url, p.file_path);
          const renderPath = extractStoragePathFromUrl(p.metadata?.renderUrl, p.metadata?.renderFilePath);
          const signedPlanUrl = planPath ? signedMap.get(planPath) : undefined;
          const signedRenderUrl = renderPath ? signedMap.get(renderPath) : undefined;

          if (!signedPlanUrl && !signedRenderUrl) return p;

          return {
            ...p,
            ...(signedPlanUrl ? { storage_url: signedPlanUrl } : {}),
            ...(signedRenderUrl
              ? {
                  metadata: {
                    ...(p.metadata || {}),
                    renderUrl: signedRenderUrl
                  }
                }
              : {})
          };
        });
      }
    }
  } catch (signCatchErr) {
    console.warn('No se pudieron firmar URLs de miniaturas (se usan URLs base):', signCatchErr);
  }

  return plans;
}

/**
 * Obtiene un plano actualizado por ID directamente desde Supabase (con su metadata más reciente).
 */
export async function getPlanById(planId: string): Promise<PromotionPlan | null> {
  if (!supabase || !planId) return null;

  const { data, error } = await supabase
    .from('plans')
    .select('*')
    .eq('id', planId)
    .maybeSingle();

  if (error) {
    console.warn('Error refrescando plano desde Supabase:', error);
    return null;
  }
  if (!data) return null;

  const meta = data.metadata || {};
  if (Array.isArray(meta.renders) && meta.renders.length > 0) {
    const signedRenders = await signRenderEntries(meta.renders);
    return {
      ...data,
      metadata: {
        ...meta,
        renderUrl: signedRenders[0]?.url || meta.renderUrl,
        renders: signedRenders
      }
    };
  }
  if (meta.renderUrl) {
    const signedSingle = await signRenderEntries([
      {
        id: 'render_1',
        url: meta.renderUrl,
        filePath: meta.renderFilePath,
        createdAt: meta.renderedAt || new Date().toISOString()
      }
    ]);
    return {
      ...data,
      metadata: {
        ...meta,
        renderUrl: signedSingle[0]?.url || meta.renderUrl
      }
    };
  }

  return data;
}

function sanitizeConfigForMetadata(rawConfig: any): any {
  if (!rawConfig || typeof rawConfig !== 'object') return {};
  const cleaned = { ...rawConfig };
  // Evitar duplicar roomMarkers dentro de config (la fuente única es metadata.roomMarkers)
  delete cleaned.roomMarkers;
  // Evitar almacenar enormes strings base64 de logotipos o imágenes en cada fila JSONB
  for (const key of Object.keys(cleaned)) {
    const val = cleaned[key];
    if (typeof val === 'string' && val.startsWith('data:image/') && val.length > 2048) {
      delete cleaned[key];
    }
  }
  return cleaned;
}

/**
 * Sube un archivo físico a Supabase Storage y devuelve la ruta y la URL pública.
 */
async function uploadPlanToStorage(
  promotionId: string,
  file: File
): Promise<{ filePath: string; publicUrl: string }> {
  if (!supabase) throw new Error('Supabase no está configurado');

  // Limpiar nombre de archivo para evitar caracteres extraños en URL
  const sanitizedName = file.name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_');

  const timestamp = Date.now();
  const filePath = `${promotionId}/${timestamp}_${sanitizedName}`;

  const { error: uploadError } = await supabase.storage
    .from(BUCKET_NAME)
    .upload(filePath, file, {
      cacheControl: '3600',
      upsert: true,
      contentType: file.type || 'application/octet-stream'
    });

  if (uploadError) {
    console.error('Error al subir a Supabase Storage:', uploadError);
    throw uploadError;
  }

  const { data: urlData } = supabase.storage
    .from(BUCKET_NAME)
    .getPublicUrl(filePath);

  return {
    filePath,
    publicUrl: urlData.publicUrl
  };
}

/**
 * Registra un plano en la base de datos de Supabase.
 */
async function createPlanRecord(planData: {
  promotion_id: string;
  portal: string;
  typology: string;
  unit_identifier?: string;
  original_filename: string;
  file_path: string;
  storage_url: string;
  mime_type: string;
  file_size: number;
}): Promise<PromotionPlan> {
  if (!supabase) throw new Error('Supabase no está configurado');

  const { data, error } = await supabase
    .from('plans')
    .insert([
      {
        promotion_id: planData.promotion_id,
        portal: planData.portal.trim() || 'Portal 1',
        typology: planData.typology.trim() || 'Tipo General',
        unit_identifier: planData.unit_identifier?.trim() || null,
        original_filename: planData.original_filename,
        file_path: planData.file_path,
        storage_url: planData.storage_url,
        mime_type: planData.mime_type,
        file_size: planData.file_size
      }
    ])
    .select()
    .single();

  if (error) {
    console.error('Error al registrar plano en base de datos:', error);
    throw error;
  }

  return data;
}

/**
 * Elimina un plano individual de la base de datos y todos sus archivos asociados en Storage.
 */
export async function deletePlan(planId: string, filePath: string): Promise<void> {
  if (!supabase) return;

  const pathsToRemove = new Set<string>();
  if (filePath) pathsToRemove.add(filePath);

  try {
    const { data: currentPlan } = await supabase
      .from('plans')
      .select('location_plan_file_path, metadata')
      .eq('id', planId)
      .maybeSingle();

    if (currentPlan?.location_plan_file_path) {
      pathsToRemove.add(currentPlan.location_plan_file_path);
    }
    const meta = currentPlan?.metadata || {};
    const mainRenderPath = extractStoragePathFromUrl(meta.renderUrl, meta.renderFilePath);
    if (mainRenderPath) pathsToRemove.add(mainRenderPath);
    if (Array.isArray(meta.renders)) {
      for (const r of meta.renders) {
        const rp = extractStoragePathFromUrl(r?.url, r?.filePath);
        if (rp) pathsToRemove.add(rp);
      }
    }
  } catch (lookupErr) {
    console.warn('No se pudieron listar archivos asociados al plano antes de borrar:', lookupErr);
  }

  if (pathsToRemove.size > 0) {
    try {
      await supabase.storage.from(BUCKET_NAME).remove(Array.from(pathsToRemove));
    } catch (err) {
      console.warn('No se pudo borrar archivo físico de storage:', err);
    }
  }

  const { error } = await supabase
    .from('plans')
    .delete()
    .eq('id', planId);

  if (error) {
    console.error('Error al eliminar registro de plano:', error);
    throw error;
  }
}

/**
 * Elimina TODOS los renders almacenados de un plano (Storage + metadata),
 * conservando intacto el plano base y sus estancias en Supabase.
 */
export async function deleteAllPlanRenders(planId: string): Promise<PromotionPlan | null> {
  if (!supabase) throw new Error('Supabase no está configurado');

  const { data: currentPlan, error: fetchError } = await supabase
    .from('plans')
    .select('*')
    .eq('id', planId)
    .single();

  if (fetchError) {
    console.error('Error obteniendo plano para borrar renders:', fetchError);
    throw fetchError;
  }

  const existingMeta = currentPlan?.metadata || {};
  const pathsToRemove = new Set<string>();
  const mainRenderPath = extractStoragePathFromUrl(existingMeta.renderUrl, existingMeta.renderFilePath);
  if (mainRenderPath) pathsToRemove.add(mainRenderPath);

  if (Array.isArray(existingMeta.renders)) {
    for (const r of existingMeta.renders) {
      const rp = extractStoragePathFromUrl(r?.url, r?.filePath);
      if (rp) pathsToRemove.add(rp);
    }
  }

  if (pathsToRemove.size > 0) {
    try {
      await supabase.storage.from(BUCKET_NAME).remove(Array.from(pathsToRemove));
    } catch (storageErr) {
      console.warn('Advertencia borrando renders en Storage:', storageErr);
    }
  }

  const newMeta: Record<string, any> = { ...existingMeta, hasRender: false };
  delete newMeta.renderUrl;
  delete newMeta.renderFilePath;
  delete newMeta.renders;
  delete newMeta.renderedAt;

  const { data: updatedPlan, error: updateError } = await supabase
    .from('plans')
    .update({ metadata: newMeta })
    .eq('id', planId)
    .select('*')
    .maybeSingle();

  if (updateError) {
    console.error('Error limpiando metadatos de renders:', updateError);
    throw updateError;
  }
  if (!updatedPlan) {
    throw new Error('Supabase no permitió actualizar el plano. Revisa las políticas RLS.');
  }

  return updatedPlan;
}

/**
 * Elimina una o varias versiones renderizadas almacenadas de un plano.
 * Si quedan otras versiones, promueve la siguiente como render principal.
 */
export async function deleteMultipleRendersFromPlan(
  planId: string,
  targets: Array<{ id?: string; url: string; filePath?: string }>
): Promise<{
  updatedPlan: PromotionPlan | null;
  remainingRenders: Array<{ id: string; url: string; filePath?: string; createdAt: string; style?: string }>;
}> {
  if (!supabase) throw new Error('Supabase no está configurado');
  if (targets.length === 0) {
    const current = await getPlanById(planId);
    const list = Array.isArray(current?.metadata?.renders) ? current!.metadata.renders : [];
    return { updatedPlan: current, remainingRenders: list };
  }

  const { data: currentPlan, error: fetchError } = await supabase
    .from('plans')
    .select('*')
    .eq('id', planId)
    .single();

  if (fetchError) {
    console.error('Error obteniendo plano para borrar versión de render:', fetchError);
    throw fetchError;
  }

  const existingMeta = currentPlan?.metadata || {};
  const pathsToRemove = new Set<string>();
  const targetIds = new Set<string>();
  const targetUrls = new Set<string>();

  for (const t of targets) {
    const p = extractStoragePathFromUrl(t.url, t.filePath);
    if (p) pathsToRemove.add(p);
    if (t.id) targetIds.add(t.id);
    if (t.url) targetUrls.add(t.url);
  }

  if (pathsToRemove.size > 0) {
    try {
      await supabase.storage.from(BUCKET_NAME).remove(Array.from(pathsToRemove));
    } catch (storageErr) {
      console.warn('Advertencia borrando render(s) en Storage:', storageErr);
    }
  }

  const currentRenders: Array<any> = Array.isArray(existingMeta.renders)
    ? existingMeta.renders
    : existingMeta.renderUrl
    ? [
        {
          id: 'render_1',
          url: existingMeta.renderUrl,
          filePath: existingMeta.renderFilePath,
          createdAt: existingMeta.renderedAt || new Date().toISOString()
        }
      ]
    : [];

  const remainingRaw = currentRenders.filter((r) => {
    const rPath = extractStoragePathFromUrl(r?.url, r?.filePath);
    if (rPath && pathsToRemove.has(rPath)) return false;
    if (r?.id && targetIds.has(r.id)) return false;
    if (r?.url && targetUrls.has(r.url)) return false;
    return true;
  });

  const newMeta: Record<string, any> = { ...existingMeta };
  if (remainingRaw.length > 0) {
    newMeta.hasRender = true;
    newMeta.renderUrl = remainingRaw[0].url;
    newMeta.renderFilePath = remainingRaw[0].filePath;
    newMeta.renderedAt = remainingRaw[0].createdAt || new Date().toISOString();
    newMeta.renders = remainingRaw;
  } else {
    newMeta.hasRender = false;
    delete newMeta.renderUrl;
    delete newMeta.renderFilePath;
    delete newMeta.renders;
    delete newMeta.renderedAt;
  }

  const { data: updatedPlan, error: updateError } = await supabase
    .from('plans')
    .update({ metadata: newMeta })
    .eq('id', planId)
    .select('*')
    .maybeSingle();

  if (updateError) {
    console.error('Error actualizando renders tras borrado:', updateError);
    throw updateError;
  }
  if (!updatedPlan) {
    throw new Error('Supabase no permitió actualizar el plano. Revisa las políticas RLS.');
  }

  const remainingRenders = await signRenderEntries(remainingRaw);
  return { updatedPlan, remainingRenders };
}

/**
 * Elimina una única versión renderizada almacenada de un plano.
 */
export async function deleteSinglePlanRender(
  planId: string,
  target: { id?: string; url: string; filePath?: string }
): Promise<{
  updatedPlan: PromotionPlan | null;
  remainingRenders: Array<{ id: string; url: string; filePath?: string; createdAt: string; style?: string }>;
}> {
  return deleteMultipleRendersFromPlan(planId, [target]);
}

/**
 * Elimina en lote todos los renders almacenados de múltiples planos seleccionados.
 */
export async function deleteBulkPlanRenders(
  planIds: string[]
): Promise<{ deletedPlanIds: string[]; failedCount: number }> {
  const deletedPlanIds: string[] = [];
  let failedCount = 0;

  for (const id of planIds) {
    try {
      await deleteAllPlanRenders(id);
      deletedPlanIds.push(id);
    } catch (err) {
      console.error(`Error borrando renders del plano ${id}:`, err);
      failedCount++;
    }
  }

  return { deletedPlanIds, failedCount };
}

/**
 * Ejecuta la subida de un lote completo de planos con actualización en vivo.
 */
export async function processBatchUpload(
  promotionId: string,
  items: BatchUploadPlanItem[],
  onUpdateItem: (id: string, updates: Partial<BatchUploadPlanItem>) => void
): Promise<{ successCount: number; errorCount: number }> {
  let successCount = 0;
  let errorCount = 0;

  for (const item of items) {
    if (item.status === 'completed') {
      successCount++;
      continue;
    }

    try {
      onUpdateItem(item.id, { status: 'uploading', progress: 30 });

      // 1. Subida a Supabase Storage
      const { filePath, publicUrl } = await uploadPlanToStorage(promotionId, item.file);
      onUpdateItem(item.id, { progress: 75 });

      // 2. Registro en tabla plans
      await createPlanRecord({
        promotion_id: promotionId,
        portal: item.portal,
        typology: item.typology,
        unit_identifier: item.unit_identifier,
        original_filename: item.file.name,
        file_path: filePath,
        storage_url: publicUrl,
        mime_type: item.file.type || 'image/png',
        file_size: item.file.size
      });

      onUpdateItem(item.id, { status: 'completed', progress: 100 });
      successCount++;
    } catch (err: any) {
      console.error(`Error subiendo ${item.file.name}:`, err);
      onUpdateItem(item.id, {
        status: 'error',
        error: err.message || 'Error en subida',
        progress: 0
      });
      errorCount++;
    }
  }

  return { successCount, errorCount };
}

/**
 * Descarga el archivo de un plano de forma segura (usando Supabase Storage autenticado o fallback a storage_url)
 * y lo convierte en un File para cargarlo en el visor.
 */
export async function fetchPlanFileAsObject(plan: PromotionPlan): Promise<File> {
  // 1. Intento primario con cliente Supabase (evita problemas de CORS en URLs públicas y soporta buckets privados)
  if (supabase && plan.file_path) {
    try {
      const { data: blob, error } = await supabase.storage.from(BUCKET_NAME).download(plan.file_path);
      if (!error && blob) {
        return new File([blob], plan.original_filename, { type: plan.mime_type || blob.type || 'image/png' });
      }
    } catch (storageErr) {
      console.warn('Fallo en descarga directa desde storage, intentando vía URL pública:', storageErr);
    }
  }

  // 2. Fallback a fetch por URL pública
  const response = await fetch(plan.storage_url);
  if (!response.ok) {
    throw new Error(`Error al descargar plano: ${response.statusText}`);
  }
  const blob = await response.blob();
  return new File([blob], plan.original_filename, { type: plan.mime_type || blob.type || 'image/png' });
}

/**
 * Descarga un render guardado de forma segura (Storage autenticado si hay filePath, o URL pública).
 */
export async function fetchRenderBlob(renderUrl: string, renderFilePath?: string): Promise<Blob> {
  const effectivePath = extractStoragePathFromUrl(renderUrl, renderFilePath);
  if (supabase && effectivePath) {
    try {
      const { data: blob, error } = await supabase.storage.from(BUCKET_NAME).download(effectivePath);
      if (!error && blob) {
        return blob;
      }
    } catch (storageErr) {
      console.warn('Fallo en descarga directa del render desde storage, intentando vía URL pública:', storageErr);
    }
  }

  const response = await fetch(renderUrl);
  if (!response.ok) {
    throw new Error(`Error al descargar render: ${response.statusText}`);
  }
  return response.blob();
}

/**
 * Guarda el render amueblado y la configuración asociada a un plano existente en Supabase.
 */
export async function saveRenderToPlan({
  planId,
  promotionId,
  renderBase64,
  mimeType = 'image/png',
  roomMarkers,
  config
}: {
  planId: string;
  promotionId: string;
  renderBase64: string;
  mimeType?: string;
  roomMarkers?: any[];
  config?: any;
}): Promise<{
  renderUrl: string;
  renderFilePath: string;
  signedRenderUrl?: string;
  savedEntry: { id: string; url: string; filePath: string; createdAt: string; style: string; config?: any };
}> {
  if (!supabase) throw new Error('Supabase no está configurado');

  // Convertir base64 a Blob
  const byteCharacters = atob(renderBase64.replace(/^data:[^;]+;base64,/, ''));
  const byteNumbers = new Array(byteCharacters.length);
  for (let i = 0; i < byteCharacters.length; i++) {
    byteNumbers[i] = byteCharacters.charCodeAt(i);
  }
  const byteArray = new Uint8Array(byteNumbers);
  const blob = new Blob([byteArray], { type: mimeType });

  const ext = mimeType.includes('jpeg') || mimeType.includes('jpg')
    ? 'jpg'
    : mimeType.includes('webp')
    ? 'webp'
    : 'png';

  // Ruta en storage: promociones/<promo_id>/renders/<plan_id>_render_<ts>.<ext>
  const nowTs = Date.now();
  const renderFilePath = `promociones/${promotionId}/renders/${planId}_render_${nowTs}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(BUCKET_NAME)
    .upload(renderFilePath, blob, {
      contentType: mimeType,
      upsert: true
    });

  if (uploadError) {
    console.error('Error subiendo render a storage:', uploadError);
    throw uploadError;
  }

  const { data: urlData } = supabase.storage
    .from(BUCKET_NAME)
    .getPublicUrl(renderFilePath);

  const renderUrl = urlData.publicUrl;

  // Actualizar metadatos del plano en la tabla 'plans'
  const { data: currentPlan, error: fetchError } = await supabase
    .from('plans')
    .select('metadata')
    .eq('id', planId)
    .single();

  if (fetchError) {
    console.error('Error leyendo metadatos actuales del plano antes de guardar render:', fetchError);
    throw fetchError;
  }

  const existingMeta = currentPlan?.metadata || {};
  const previousRenders = Array.isArray(existingMeta.renders) ? existingMeta.renders : [];
  const sanitizedConfig = sanitizeConfigForMetadata(config || existingMeta.config || {});
  const effectiveMarkers =
    Array.isArray(roomMarkers) && roomMarkers.length > 0
      ? roomMarkers
      : Array.isArray(existingMeta.roomMarkers)
      ? existingMeta.roomMarkers
      : [];

  const createdAt = new Date().toISOString();
  const newRenderEntry = {
    id: `render_${nowTs}`,
    url: renderUrl,
    filePath: renderFilePath,
    createdAt,
    config: sanitizedConfig,
    style: config?.interiorStyle || 'Contemporáneo'
  };

  const newMeta = {
    ...existingMeta,
    hasRender: true,
    renderUrl, // Último render activo por defecto
    renderFilePath,
    renders: [newRenderEntry, ...previousRenders], // Historial de todos los renders guardados
    roomMarkers: effectiveMarkers,
    config: sanitizedConfig,
    renderedAt: createdAt
  };

  const { data: updatedRow, error: updateError } = await supabase
    .from('plans')
    .update({ metadata: newMeta })
    .eq('id', planId)
    .select('id')
    .maybeSingle();

  if (updateError) {
    console.error('Error actualizando metadatos del plano:', updateError);
    throw updateError;
  }
  if (!updatedRow) {
    throw new Error('Supabase no permitió actualizar el plano (0 filas modificadas). Revisa las políticas RLS de UPDATE en la tabla plans.');
  }

  const [signedEntry] = await signRenderEntries([newRenderEntry]);
  const effectiveSignedUrl = signedEntry?.url || renderUrl;
  return {
    renderUrl,
    renderFilePath,
    signedRenderUrl: effectiveSignedUrl,
    savedEntry: {
      ...newRenderEntry,
      url: effectiveSignedUrl
    }
  };
}

/**
 * Guarda o actualiza las estancias, superficies y configuración de un plano en Supabase
 * sin necesidad de tener un render amueblado generado.
 */
export async function savePlanRoomsAndConfig(params: {
  planId: string;
  roomMarkers: any[];
  config?: any;
}): Promise<void> {
  if (!supabase) throw new Error('Supabase no está configurado');

  const { data: currentPlan, error: fetchError } = await supabase
    .from('plans')
    .select('metadata')
    .eq('id', params.planId)
    .single();

  if (fetchError) {
    console.error('Error obteniendo plano para guardar estancias:', fetchError);
    throw fetchError;
  }

  const existingMeta = currentPlan?.metadata || {};
  const sanitizedConfig = sanitizeConfigForMetadata(params.config || existingMeta.config || {});
  const cleanMarkers = Array.isArray(params.roomMarkers) ? params.roomMarkers : [];
  const totalUseful = cleanMarkers.reduce(
    (sum: number, m: any) => sum + (typeof m?.areaSqMeters === 'number' && !isNaN(m.areaSqMeters) ? m.areaSqMeters : 0),
    0
  );

  const newMeta = {
    ...existingMeta,
    roomMarkers: cleanMarkers,
    config: sanitizedConfig,
    updatedAt: new Date().toISOString()
  };

  const updatePayload: Record<string, any> = {
    metadata: newMeta,
    ...(totalUseful > 0 ? { useful_area: Math.round(totalUseful * 100) / 100 } : {}),
    ...(params.config && 'orientation' in params.config
      ? { orientation: params.config.orientation || null }
      : {})
  };

  let { data: updatedRow, error: updateError } = await supabase
    .from('plans')
    .update(updatePayload)
    .eq('id', params.planId)
    .select('id, metadata')
    .maybeSingle();

  // Si la columna orientation aún no existe en Supabase (SQL pendiente), reintentar sin ella
  if (updateError && 'orientation' in updatePayload && String(updateError.message || '').includes('orientation')) {
    const fallbackPayload = { ...updatePayload };
    delete fallbackPayload.orientation;
    const retry = await supabase
      .from('plans')
      .update(fallbackPayload)
      .eq('id', params.planId)
      .select('id, metadata')
      .maybeSingle();
    updatedRow = retry.data;
    updateError = retry.error;
  }

  if (updateError) {
    console.error('Error al actualizar estancias en base de datos:', updateError);
    throw updateError;
  }
  if (!updatedRow) {
    throw new Error('No se pudieron guardar las estancias en Supabase (0 filas actualizadas). Verifica la política RLS de UPDATE en public.plans.');
  }
}

/**
 * Actualiza los datos identificativos (portal, letra/vivienda, tipología),
 * la orientación y/o el plano de planta con sombra asociado a una vivienda.
 */
export async function updatePlanLocationAndOrientation(params: {
  planId: string;
  promotionId: string;
  portal?: string;
  unit_identifier?: string | null;
  typology?: string;
  orientation?: PlanOrientation | null;
  locationFile?: File | null;
  reuseLocationPlan?: {
    filename: string;
    filePath: string;
    storageUrl: string;
    mimeType: string;
  } | null;
  clearLocationPlan?: boolean;
}): Promise<PromotionPlan> {
  if (!supabase) throw new Error('Supabase no está configurado');

  const updates: Record<string, any> = {};

  if (params.portal !== undefined) {
    updates.portal = params.portal.trim() || 'Portal 1';
  }
  if (params.unit_identifier !== undefined) {
    const trimmedUnit = params.unit_identifier ? params.unit_identifier.trim() : '';
    updates.unit_identifier = trimmedUnit || null;
  }
  if (params.typology !== undefined) {
    updates.typology = params.typology.trim() || 'Vivienda Tipo';
  }

  if (params.orientation !== undefined) {
    updates.orientation = params.orientation || null;
  }

  if (params.clearLocationPlan) {
    updates.location_plan_filename = null;
    updates.location_plan_file_path = null;
    updates.location_plan_storage_url = null;
    updates.location_plan_mime_type = null;
  } else if (params.locationFile) {
    const sanitizedName = params.locationFile.name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9._-]/g, '_');
    const filePath = `${params.promotionId}/location-plans/${Date.now()}_${sanitizedName}`;
    const mimeType =
      params.locationFile.type ||
      (sanitizedName.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/png');

    const { error: uploadError } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(filePath, params.locationFile, {
        cacheControl: '3600',
        upsert: true,
        contentType: mimeType
      });

    if (uploadError) {
      console.error('Error subiendo plano de ubicación a Storage:', uploadError);
      throw uploadError;
    }

    const { data: urlData } = supabase.storage.from(BUCKET_NAME).getPublicUrl(filePath);

    updates.location_plan_filename = params.locationFile.name;
    updates.location_plan_file_path = filePath;
    updates.location_plan_storage_url = urlData.publicUrl;
    updates.location_plan_mime_type = mimeType;
  } else if (params.reuseLocationPlan) {
    updates.location_plan_filename = params.reuseLocationPlan.filename;
    updates.location_plan_file_path = params.reuseLocationPlan.filePath;
    updates.location_plan_storage_url = params.reuseLocationPlan.storageUrl;
    updates.location_plan_mime_type = params.reuseLocationPlan.mimeType;
  }

  if (params.portal !== undefined || params.unit_identifier !== undefined || params.typology !== undefined) {
    try {
      const { data: currentRow } = await supabase
        .from('plans')
        .select('portal, unit_identifier, typology, metadata')
        .eq('id', params.planId)
        .maybeSingle();

      if (currentRow?.metadata && typeof currentRow.metadata === 'object' && currentRow.metadata.config) {
        const nextPortal = updates.portal !== undefined ? updates.portal : currentRow.portal;
        const nextUnit = 'unit_identifier' in updates ? updates.unit_identifier : currentRow.unit_identifier;
        const nextTypology = updates.typology !== undefined ? updates.typology : currentRow.typology;
        const formattedId = formatPlanUnitIdentifier(nextPortal, nextUnit, nextTypology);
        updates.metadata = {
          ...currentRow.metadata,
          config: {
            ...currentRow.metadata.config,
            unitIdentifier: formattedId
          }
        };
      }
    } catch (metaErr) {
      console.warn('No se pudo sincronizar unitIdentifier en metadata.config:', metaErr);
    }
  }

  const { data: updatedPlan, error: updateError } = await supabase
    .from('plans')
    .update(updates)
    .eq('id', params.planId)
    .select('*')
    .maybeSingle();

  if (updateError) {
    const msg = String(updateError.message || '');
    if (msg.includes('column') && (msg.includes('orientation') || msg.includes('location_plan_'))) {
      throw new Error(
        'Faltan las columnas en Supabase. Ejecuta primero el SQL de migración (orientation y location_plan_*) en tu SQL Editor de Supabase.'
      );
    }
    throw updateError;
  }

  if (!updatedPlan) {
    throw new Error('Supabase no permitió actualizar la vivienda (0 filas modificadas). Revisa las políticas RLS.');
  }

  return updatedPlan;
}

/**
 * Descarga el plano de ubicación con sombra (PDF o imagen) de una vivienda
 * y lo convierte a un Data URL PNG recortado y listo para la ficha.
 */
export async function fetchLocationPlanDataUrl(plan: {
  location_plan_file_path?: string | null;
  location_plan_storage_url?: string | null;
  location_plan_mime_type?: string | null;
  location_plan_filename?: string | null;
}): Promise<string | null> {
  const filePath = plan.location_plan_file_path;
  const storageUrl = plan.location_plan_storage_url;
  if (!filePath && !storageUrl) return null;

  let blob: Blob | null = null;
  if (supabase && filePath) {
    try {
      const { data, error } = await supabase.storage.from(BUCKET_NAME).download(filePath);
      if (!error && data) {
        blob = data;
      }
    } catch (err) {
      console.warn('Error descargando plano de ubicación desde storage, usando URL pública:', err);
    }
  }

  if (!blob && storageUrl) {
    const resp = await fetch(storageUrl);
    if (!resp.ok) {
      throw new Error(`No se pudo descargar el plano de ubicación (${resp.status})`);
    }
    blob = await resp.blob();
  }

  if (!blob) return null;

  return convertLocationPlanBlobToDataUrl(
    blob,
    plan.location_plan_mime_type,
    plan.location_plan_filename
  );
}


