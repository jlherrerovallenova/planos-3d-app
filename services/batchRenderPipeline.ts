/**
 * batchRenderPipeline.ts
 * Pipeline determinista en 3 fases para amueblamiento por lotes (10–20+ planos):
 * 1. Preprocesado y normalización homogénea de entradas (concurrencia limitada = 2).
 * 2. Bloqueo estricto de modelo único + Referencia Maestra (styleAnchor) consistente.
 * 3. Cola con concurrencia limitada (= 2), Retry-After/jitter, AbortController,
 *    validación de salida (Quality Gate) y reporte explícito de éxitos/fallos.
 */

import { PromotionPlan, RenderConfig, RoomMarker } from '../types';
import { cleanBase64Data } from './downloadHelper';
import { fetchPlanFileAsObject, saveRenderToPlan } from './promotionService';
import { convertPdfToImage } from './pdfConverter';
import {
  autoTrimWhitespace,
  cropImageToBoundingBox,
  ensurePlanSafetyPadding,
  isSignificantCrop
} from './planCropper';
import { analyzeBlueprintRooms } from './planAnalyzer';
import { sortRoomMarkers } from './roomSorter';
import { buildArchitecturalPrompt, appendPromptVariation } from './promptBuilder';
import { calibrateStyleConfigFromRender, STYLE_PROFILE_SCHEMA_VERSION } from './styleProfileHelper';
import { normalizeRenderBackgroundToWhite } from './backgroundNormalizer';
import { callGeminiGenerateContent, downscaleImageForApi } from './geminiClient';

export interface BatchSucceededItem {
  planId: string;
  planName: string;
  portal: string;
  unitIdentifier?: string;
  base64: string;
  mimeType: string;
}

export interface BatchFailedItem {
  plan: PromotionPlan;
  planName: string;
  error: string;
}

export interface BatchPipelineProgress {
  current: number;
  total: number;
  currentPlanName: string;
  status: string;
  phase: 'preparing' | 'master' | 'rendering';
}

export interface BatchPipelineResult {
  succeeded: BatchSucceededItem[];
  failed: BatchFailedItem[];
  styleAnchor: { base64: string; mimeType: string } | null;
  lockedModel: string;
  lotAspectRatio: '16:9' | '4:3' | '1:1' | '3:4';
  cancelled: boolean;
}

const DEFAULT_BATCH_MODEL = 'gemini-3-pro-image';

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('No se pudo leer el archivo como Data URL'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('Error leyendo archivo'));
    reader.readAsDataURL(blob);
  });
}

function detectAspectFromDataUrl(dataUrl: string): Promise<'16:9' | '4:3' | '1:1' | '3:4'> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (w > 0 && h > 0) {
        const ratio = w / h;
        if (ratio >= 1.45) return resolve('16:9');
        if (ratio >= 1.15) return resolve('4:3');
        if (ratio >= 0.85) return resolve('1:1');
        return resolve('3:4');
      }
      resolve('16:9');
    };
    img.onerror = () => resolve('16:9');
    img.src = dataUrl;
  });
}

/**
 * Normaliza la imagen de entrada centrándola en un lienzo blanco puro (#FFFFFF)
 * con el aspectRatio unificado del lote y un margen uniforme, evitando escalas dispares.
 */
async function normalizeInputToLotCanvas(
  dataUrl: string,
  targetRatio: '16:9' | '4:3' | '1:1' | '3:4',
  paddingPct = 8
): Promise<{ base64: string; mimeType: string }> {
  const ratioMap: Record<'16:9' | '4:3' | '1:1' | '3:4', number> = {
    '16:9': 16 / 9,
    '4:3': 4 / 3,
    '1:1': 1,
    '3:4': 3 / 4
  };

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const targetAspect = ratioMap[targetRatio] || 16 / 9;
        const maxLongSide = 1664;
        const outW = targetAspect >= 1 ? maxLongSide : Math.round(maxLongSide * targetAspect);
        const outH = targetAspect >= 1 ? Math.round(maxLongSide / targetAspect) : maxLongSide;

        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const { cleanBase64, mimeType } = cleanBase64Data(dataUrl);
          resolve({ base64: cleanBase64, mimeType });
          return;
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, outW, outH);

        const safeFactor = 1 - (paddingPct * 2) / 100;
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        const scale = Math.min((outW * safeFactor) / iw, (outH * safeFactor) / ih);
        const drawW = iw * scale;
        const drawH = ih * scale;
        ctx.drawImage(img, (outW - drawW) / 2, (outH - drawH) / 2, drawW, drawH);

        const outDataUrl = canvas.toDataURL('image/png', 1.0);
        const { cleanBase64 } = cleanBase64Data(outDataUrl);
        resolve({ base64: cleanBase64, mimeType: 'image/png' });
      } catch {
        const { cleanBase64, mimeType } = cleanBase64Data(dataUrl);
        resolve({ base64: cleanBase64, mimeType });
      }
    };
    img.onerror = () => {
      const { cleanBase64, mimeType } = cleanBase64Data(dataUrl);
      resolve({ base64: cleanBase64, mimeType });
    };
    img.src = dataUrl;
  });
}

/**
 * Quality Gate de salida: verifica que la imagen generada no esté vacía ni sea monocroma
 * y normaliza el fondo exterior a blanco puro (#FFFFFF) con márgenes consistentes.
 */
async function validateAndNormalizeRenderOutput(
  base64: string,
  mimeType: string
): Promise<{ valid: boolean; base64: string; mimeType: string; reason?: string }> {
  const { cleanBase64, mimeType: detectedMime } = cleanBase64Data(base64);
  const effectiveMime = mimeType || detectedMime || 'image/png';

  const checkResult = await new Promise<{ ok: boolean; reason?: string }>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (w < 256 || h < 256) {
        resolve({ ok: false, reason: `Resolución inválida (${w}x${h})` });
        return;
      }

      const canvas = document.createElement('canvas');
      const sw = 64;
      const sh = 64;
      canvas.width = sw;
      canvas.height = sh;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ ok: true });
        return;
      }
      ctx.drawImage(img, 0, 0, sw, sh);
      const data = ctx.getImageData(0, 0, sw, sh).data;
      let minLuma = 255;
      let maxLuma = 0;
      let nonWhitePixels = 0;
      for (let i = 0; i < data.length; i += 4) {
        const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        if (luma < minLuma) minLuma = luma;
        if (luma > maxLuma) maxLuma = luma;
        if (luma < 240) nonWhitePixels++;
      }
      if (maxLuma - minLuma < 12 || nonWhitePixels < 15) {
        resolve({ ok: false, reason: 'Imagen generada vacía o sin contraste arquitectónico' });
        return;
      }
      resolve({ ok: true });
    };
    img.onerror = () => resolve({ ok: false, reason: 'Imagen corrupta o ilegible' });
    img.src = `data:${effectiveMime};base64,${cleanBase64}`;
  });

  if (!checkResult.ok) {
    return { valid: false, base64: cleanBase64, mimeType: effectiveMime, reason: checkResult.reason };
  }

  // 1. Fondo blanco puro (#FFFFFF)
  const whitened = await normalizeRenderBackgroundToWhite(cleanBase64, effectiveMime);
  // 2. Recorte y margen uniforme (7.5%) para consistencia visual en todas las fichas del lote
  try {
    const dataUrl = `data:${whitened.mimeType};base64,${whitened.base64}`;
    const trimmed = await autoTrimWhitespace(dataUrl, [], 7.5);
    const padCheck = await ensurePlanSafetyPadding(trimmed.trimmedDataUrl || dataUrl, 7.5);
    const finalUrl = padCheck.wasPadded ? padCheck.paddedDataUrl : (trimmed.trimmedDataUrl || dataUrl);
    const finalClean = cleanBase64Data(finalUrl);
    const finalWhitened = await normalizeRenderBackgroundToWhite(finalClean.cleanBase64, finalClean.mimeType || 'image/png');
    return { valid: true, base64: finalWhitened.base64, mimeType: finalWhitened.mimeType };
  } catch {
    return { valid: true, base64: whitened.base64, mimeType: whitened.mimeType };
  }
}

async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
  signal?: AbortSignal,
  staggerMs = 450
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async (_, workerIdx) => {
    if (workerIdx > 0 && staggerMs > 0) {
      await new Promise((r) => setTimeout(r, workerIdx * staggerMs));
    }
    while (cursor < items.length) {
      if (signal?.aborted) {
        throw new DOMException('Lote cancelado', 'AbortError');
      }
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  });

  await Promise.all(workers);
  return results;
}

interface PreparedPlanItem {
  plan: PromotionPlan;
  rawDataUrl: string;
  planMarkers: RoomMarker[];
  detectedAspect: '16:9' | '4:3' | '1:1' | '3:4';
}

export async function runDeterministicBatchPipeline({
  plansToProcess,
  targetConfig,
  systemInstruction,
  initialStyleAnchor,
  lockedModelOverride,
  lotAspectRatioOverride,
  onProgress,
  onItemSucceeded,
  signal
}: {
  plansToProcess: PromotionPlan[];
  targetConfig: RenderConfig;
  systemInstruction: string;
  initialStyleAnchor?: { base64: string; mimeType: string } | null;
  lockedModelOverride?: string;
  lotAspectRatioOverride?: '16:9' | '4:3' | '1:1' | '3:4';
  onProgress: (p: BatchPipelineProgress) => void;
  onItemSucceeded?: (item: BatchSucceededItem) => void;
  signal?: AbortSignal;
}): Promise<BatchPipelineResult> {
  const total = plansToProcess.length;
  const effectiveSeed = typeof targetConfig.seed === 'number' && targetConfig.seed > 0 ? targetConfig.seed : 42;
  const effectiveTemperature =
    typeof targetConfig.generationTemperature === 'number' ? targetConfig.generationTemperature : 0.02;

  // Bloqueo estricto de motor único: NUNCA cambiar de familia de modelo a mitad de lote
  const lockedModel =
    lockedModelOverride ||
    (targetConfig.renderEngine && targetConfig.renderEngine !== 'auto'
      ? targetConfig.renderEngine
      : DEFAULT_BATCH_MODEL);

  let styleAnchor: { base64: string; mimeType: string } | null = initialStyleAnchor
    ? await downscaleImageForApi(initialStyleAnchor.base64, initialStyleAnchor.mimeType, 1400, 'image/jpeg', 0.9)
    : null;
  let masterConfig: RenderConfig = { ...targetConfig };

  if (styleAnchor && (!masterConfig.styleDnaPrompt || masterConfig.styleDnaVersion !== STYLE_PROFILE_SCHEMA_VERSION)) {
    masterConfig = await calibrateStyleConfigFromRender(
      styleAnchor.base64,
      styleAnchor.mimeType,
      masterConfig,
      signal
    );
  }

  const succeeded: BatchSucceededItem[] = [];
  const failed: BatchFailedItem[] = [];

  if (total === 0) {
    return {
      succeeded,
      failed,
      styleAnchor,
      lockedModel,
      lotAspectRatio: lotAspectRatioOverride || targetConfig.aspectRatio || '16:9',
      cancelled: false
    };
  }

  // FASE 1: Preprocesado determinista de todos los planos (concurrencia = 2)
  let preparedDone = 0;
  const preparedOrNull = await runWithConcurrency<PromotionPlan, PreparedPlanItem | null>(
    plansToProcess,
    2,
    async (plan, idx) => {
      try {
        onProgress({
          current: Math.min(total, preparedDone + 1),
          total,
          currentPlanName: plan.original_filename,
          status: `Preparando y limpiando plano ${idx + 1} de ${total}...`,
          phase: 'preparing'
        });

        const file = await fetchPlanFileAsObject(plan);
        let rawDataUrl = '';
        let base64 = '';
        let mimeType = 'image/png';

        if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
          const pdfImg = await convertPdfToImage(file, 1);
          const cleaned = cleanBase64Data(pdfImg.base64);
          base64 = cleaned.cleanBase64;
          mimeType = 'image/png';
          rawDataUrl = pdfImg.dataUrl || `data:image/png;base64,${base64}`;
        } else {
          rawDataUrl = await readBlobAsDataUrl(file);
          const cleaned = cleanBase64Data(rawDataUrl);
          base64 = cleaned.cleanBase64;
          mimeType = file.type || cleaned.mimeType || 'image/png';
        }

        // Análisis determinista (modelo fijo gemini-2.5-flash, temperature=0)
        let planMarkers: RoomMarker[] =
          Array.isArray(plan.metadata?.roomMarkers) && plan.metadata.roomMarkers.length > 0
            ? plan.metadata.roomMarkers
            : [];

        try {
          const analysis = await analyzeBlueprintRooms(base64, mimeType, {
            lockModel: 'gemini-2.5-flash',
            signal
          });
          if (analysis.cleanedImageBase64) {
            base64 = analysis.cleanedImageBase64;
            rawDataUrl = `data:image/png;base64,${base64}`;
          }
          if (analysis.blueprintBoundingBox && isSignificantCrop(analysis.blueprintBoundingBox)) {
            const cropRes = await cropImageToBoundingBox(rawDataUrl, analysis.blueprintBoundingBox, 6.0);
            rawDataUrl = cropRes.croppedDataUrl;
            base64 = cropRes.cleanBase64;
          } else {
            const trimRes = await autoTrimWhitespace(rawDataUrl, planMarkers, 7.0);
            if (trimRes.wasTrimmed) {
              rawDataUrl = trimRes.trimmedDataUrl;
              const cln = cleanBase64Data(rawDataUrl);
              base64 = cln.cleanBase64;
            }
          }
          if (planMarkers.length === 0 && analysis.rooms && analysis.rooms.length > 0) {
            planMarkers = sortRoomMarkers(analysis.rooms);
          }
        } catch (analysisErr) {
          if (signal?.aborted) throw analysisErr;
          console.warn(`Análisis/recorte omitido en ${plan.original_filename}:`, analysisErr);
        }

        const detectedAspect = await detectAspectFromDataUrl(rawDataUrl);
        preparedDone++;
        return { plan, rawDataUrl, planMarkers, detectedAspect };
      } catch (err: any) {
        if (signal?.aborted) throw err;
        preparedDone++;
        failed.push({
          plan,
          planName: plan.original_filename,
          error: err?.message || 'Error cargando o preparando el plano'
        });
        return null;
      }
    },
    signal,
    250
  );

  const preparedItems = preparedOrNull.filter((p): p is PreparedPlanItem => Boolean(p));
  if (preparedItems.length === 0) {
    return {
      succeeded,
      failed,
      styleAnchor,
      lockedModel,
      lotAspectRatio: lotAspectRatioOverride || targetConfig.aspectRatio || '16:9',
      cancelled: Boolean(signal?.aborted)
    };
  }

  // Fijar un único aspectRatio homogéneo para TODO el lote (elimina deriva de escala/cámara)
  const lotAspectRatio: '16:9' | '4:3' | '1:1' | '3:4' =
    lotAspectRatioOverride || targetConfig.aspectRatio || preparedItems[0].detectedAspect || '16:9';

  const renderSinglePreparedItem = async (
    item: PreparedPlanItem
  ): Promise<{ ok: boolean; rendered?: { base64: string; mimeType: string }; error?: string }> => {
    const normalizedInput = await normalizeInputToLotCanvas(item.rawDataUrl, lotAspectRatio, 8);
    const apiReadyInput = await downscaleImageForApi(
      normalizedInput.base64,
      normalizedInput.mimeType,
      1664,
      'image/png'
    );

    const hasOpenKitchen = item.planMarkers.some((r) =>
      /sal[oó]n.*cocina|cocina.*sal[oó]n|estancia.*cocina|cocina\s*abierta|cocina\s*americana/i.test(r.name)
    );

    const perPlanConfig: RenderConfig = {
      ...masterConfig,
      aspectRatio: lotAspectRatio,
      roomMarkers: item.planMarkers,
      ...(hasOpenKitchen ? { flooringKitchen: 'matching_living_oak' } : {})
    };

    const promptToSend = appendPromptVariation(buildArchitecturalPrompt(perPlanConfig), false);

    // Enviar ÚNICAMENTE la imagen del plano destino para impedir contaminación geométrica entre viviendas
    const parts: any[] = [
      {
        inlineData: {
          mimeType: apiReadyInput.mimeType,
          data: apiReadyInput.base64
        }
      },
      { text: promptToSend }
    ];

    const response = await callGeminiGenerateContent({
      model: lockedModel,
      payload: {
        systemInstruction: {
          parts: [{ text: systemInstruction }]
        },
        contents: [{ parts }],
        generationConfig: {
          temperature: effectiveTemperature,
          seed: effectiveSeed,
          responseModalities: ['TEXT', 'IMAGE'],
          imageConfig: { aspectRatio: lotAspectRatio, imageSize: '2K' }
        }
      },
      signal,
      timeoutMs: 58_000,
      maxRetries: 4
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      return { ok: false, error: `HTTP ${response.status}: ${errText.slice(0, 180) || response.statusText}` };
    }

    const data = await response.json();
    const imgPart = data.candidates?.[0]?.content?.parts?.find(
      (p: any) => p.inlineData && p.inlineData.data
    );
    if (!imgPart?.inlineData?.data) {
      return { ok: false, error: 'El modelo no devolvió imagen válida (solo texto o respuesta vacía)' };
    }

    const validated = await validateAndNormalizeRenderOutput(
      imgPart.inlineData.data,
      imgPart.inlineData.mimeType || 'image/jpeg'
    );
    if (!validated.valid) {
      return { ok: false, error: validated.reason || 'Validación de salida fallida' };
    }

    const finalRender = { base64: validated.base64, mimeType: validated.mimeType };

    await saveRenderToPlan({
      planId: item.plan.id,
      promotionId: item.plan.promotion_id,
      renderBase64: finalRender.base64,
      mimeType: finalRender.mimeType,
      roomMarkers: item.planMarkers,
      config: {
        ...perPlanConfig,
        usedEngine: lockedModel,
        seed: effectiveSeed
      }
    });

    return { ok: true, rendered: finalRender };
  };

  let renderedProgressCount = 0;

  // FASE 2: Si no hay styleAnchor previo, generar el plano #1 como Referencia Maestra antes del resto
  let remainingItems = preparedItems;
  if (!styleAnchor && preparedItems.length > 0) {
    let anchorAcquired = false;
    let firstIdx = 0;

    while (!anchorAcquired && firstIdx < preparedItems.length) {
      if (signal?.aborted) break;
      const masterCandidate = preparedItems[firstIdx];
      renderedProgressCount++;
      onProgress({
        current: renderedProgressCount,
        total,
        currentPlanName: masterCandidate.plan.original_filename,
        status: `Generando Referencia Maestra (#${firstIdx + 1}/${total}) con ${lockedModel}...`,
        phase: 'master'
      });

      try {
        const res = await renderSinglePreparedItem(masterCandidate);
        if (res.ok && res.rendered) {
          styleAnchor = await downscaleImageForApi(
            res.rendered.base64,
            res.rendered.mimeType,
            1400,
            'image/jpeg',
            0.9
          );
          if (!masterConfig.styleDnaPrompt || masterConfig.styleDnaVersion !== STYLE_PROFILE_SCHEMA_VERSION) {
            masterConfig = await calibrateStyleConfigFromRender(
              res.rendered.base64,
              res.rendered.mimeType,
              masterConfig,
              signal
            );
          }
          const itemResult: BatchSucceededItem = {
            planId: masterCandidate.plan.id,
            planName: masterCandidate.plan.original_filename || `plano_${firstIdx + 1}`,
            portal: masterCandidate.plan.portal,
            unitIdentifier: masterCandidate.plan.unit_identifier,
            base64: res.rendered.base64,
            mimeType: res.rendered.mimeType
          };
          succeeded.push(itemResult);
          onItemSucceeded?.(itemResult);
          anchorAcquired = true;
        } else {
          failed.push({
            plan: masterCandidate.plan,
            planName: masterCandidate.plan.original_filename,
            error: res.error || 'Fallo generando Referencia Maestra'
          });
        }
      } catch (err: any) {
        if (signal?.aborted) {
          return { succeeded, failed, styleAnchor, lockedModel, lotAspectRatio, cancelled: true };
        }
        failed.push({
          plan: masterCandidate.plan,
          planName: masterCandidate.plan.original_filename,
          error: err?.message || 'Error generando Referencia Maestra'
        });
      }
      firstIdx++;
    }

    remainingItems = preparedItems.slice(firstIdx);
  }

  // FASE 3: Procesar el resto del lote en cola con concurrencia controlada (= 2) y anclaje unificado
  if (remainingItems.length > 0 && !signal?.aborted) {
    try {
      await runWithConcurrency(
        remainingItems,
        2,
        async (item) => {
          renderedProgressCount++;
          onProgress({
            current: Math.min(total, renderedProgressCount),
            total,
            currentPlanName: item.plan.original_filename,
            status: `Renderizando con Estilo Maestro unificado (${Math.min(total, renderedProgressCount)}/${total})...`,
            phase: 'rendering'
          });

          try {
            const res = await renderSinglePreparedItem(item);
            if (res.ok && res.rendered) {
              const itemResult: BatchSucceededItem = {
                planId: item.plan.id,
                planName: item.plan.original_filename || `plano_${item.plan.id}`,
                portal: item.plan.portal,
                unitIdentifier: item.plan.unit_identifier,
                base64: res.rendered.base64,
                mimeType: res.rendered.mimeType
              };
              succeeded.push(itemResult);
              onItemSucceeded?.(itemResult);
            } else {
              failed.push({
                plan: item.plan,
                planName: item.plan.original_filename,
                error: res.error || 'Error renderizando el plano'
              });
            }
          } catch (err: any) {
            if (signal?.aborted) throw err;
            failed.push({
              plan: item.plan,
              planName: item.plan.original_filename,
              error: err?.message || 'Error inesperado durante el renderizado'
            });
          }
        },
        signal,
        550
      );
    } catch (err: any) {
      if (!signal?.aborted) {
        console.error('Error en cola de renderizado:', err);
      }
    }
  }

  return {
    succeeded,
    failed,
    styleAnchor,
    lockedModel,
    lotAspectRatio,
    cancelled: Boolean(signal?.aborted)
  };
}
