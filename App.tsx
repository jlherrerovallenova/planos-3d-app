import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  RenderConfig,
  RenderEngine,
  PresetConfig,
  RenderHistoryItem,
  RoomMarker,
  RoomCategory,
  DefectMark,
  InteriorScene,
  PromotionPlan,
  FurnitureItem
} from './types';
import { generateDefaultFurnitureForRooms, compositePlanWithFurniture } from './services/furnitureManager';
import {
  DEFAULT_PRESETS,
  SAMPLE_PLANS,
  INTERIOR_STYLES,
  isLubensArroyoCalidades
} from './constants';
import {
  buildArchitecturalPrompt,
  buildTargetedCorrectionPrompt,
  parseTargetedRoomFromText,
  buildFirstPersonInteriorPrompt,
  createFloorPlanWithViewpointMarker,
  appendPromptVariation
} from './services/promptBuilder';

import { DEFAULT_PROMOTION_LOGO } from './services/defaultPromotionLogo';
import { DEFAULT_AGENCY_LOGO } from './services/defaultAgencyLogo';
import { DEFAULT_PROMUEVE_LOGO } from './services/defaultPromueveLogo';
// Components PlanCanvasPreview y StyleSelector retirados para optimización de bundle
import { LeftRail, ActiveSidebarTab } from './components/sidebar/LeftRail';
import { TabPlano } from './components/sidebar/TabPlano';
import { TabAmueblados } from './components/sidebar/TabAmueblados';
import { TabEstancias } from './components/sidebar/TabEstancias';
import { TabEstilo } from './components/sidebar/TabEstilo';
import { TabCalidades } from './components/sidebar/TabCalidades';
import { TabAmueblar } from './components/sidebar/TabAmueblar';
import { TabFicha } from './components/sidebar/TabFicha';
import { ClaudeCanvas, CanvasViewMode } from './components/ClaudeCanvas';
import { IntroModal } from './components/IntroModal';
import { ProjectExportModal } from './components/ProjectExportModal';
import { InteriorSceneModal } from './components/InteriorSceneModal';
import { BatchUploadModal } from './components/BatchUploadModal';
import { PromotionPlansGalleryModal } from './components/PromotionPlansGalleryModal';
import { BatchFurnishModal, BatchRenderResultItem } from './components/BatchFurnishModal';
import { SavedRendersModal, SavedRenderVersionItem } from './components/SavedRendersModal';
import { AuthModal } from './components/AuthModal';
import { isSupabaseConfigured, supabase } from './services/supabaseClient';
import {
  saveRenderToPlan,
  savePlanRoomsAndConfig,
  fetchPlanFileAsObject,
  fetchRenderBlob,
  getPlanById,
  fetchLocationPlanDataUrl,
  updatePlanLocationAndOrientation,
  deleteMultipleRendersFromPlan
} from './services/promotionService';
import { convertLocationPlanBlobToDataUrl } from './services/orientationHelper';
import { formatPlanUnitIdentifier } from './services/navyTitleHelper';

import { safeDownloadFile, cleanBase64Data, downloadJsonConfig, exportCommercialBrochureImage, exportCommercialBrochurePDF, exportBatchFurnishedZip, BatchRenderImageItem } from './services/downloadHelper';
import { analyzeBlueprintRooms } from './services/planAnalyzer';
import { sortRoomMarkers } from './services/roomSorter';
import { eraseTextAtCoordinate } from './services/planTextEraser';
import { generateBinaryMaskFromDefect } from './services/maskHelper';
import { convertPdfToImage } from './services/pdfConverter';
import {
  cropImageToBoundingBox,
  remapMarkersToCrop,
  isSignificantCrop,
  autoTrimWhitespace,
  ensurePlanSafetyPadding
} from './services/planCropper';
import { normalizeRenderBackgroundToWhite } from './services/backgroundNormalizer';
import { callGeminiGenerateContent, downscaleImageForApi } from './services/geminiClient';
import { runDeterministicBatchPipeline, BatchFailedItem } from './services/batchRenderPipeline';
import {
  stripLargeLogosForStorage,
  normalizeCalidadesModeConfig,
  extractStyleProfileConfig,
  applyStyleProfileToCurrentConfig,
  createStyleReferenceThumbnail,
  calibrateStyleConfigFromRender,
  STYLE_PROFILE_SCHEMA_VERSION,
  persistCustomPresetsSafely
} from './services/styleProfileHelper';

function rehydrateConfigLogos(cfg: RenderConfig): RenderConfig {
  return {
    ...cfg,
    promotionLogo: cfg.promotionLogo || DEFAULT_PROMOTION_LOGO,
    promotorLogo: cfg.promotorLogo || DEFAULT_PROMUEVE_LOGO,
    commercialAgencyLogo: cfg.commercialAgencyLogo || DEFAULT_AGENCY_LOGO
  };
}

const ARCHITECTURAL_SYSTEM_INSTRUCTION =
  `You are an elite architectural delineator and technical drafting engine. Your supreme directive is 100% geometric and structural fidelity to the reference blueprint. Never move, delete, or hallucinate walls, partitions, doors, or windows. Render clean architectural presentation graphics with pristine floor materials and photorealistic furniture only. Absolute prohibition of printed text, numbers, room titles, dimensions, or graphic tables. CRITICAL FRAMING & PURE WHITE BACKGROUND MANDATE (ALL STYLES WITHOUT EXCEPTION): The ENTIRE floor plan and all its perimeter walls must be 100% fully contained within the frame with generous margins, and the ENTIRE exterior background outside the apartment perimeter walls MUST ALWAYS be 100% solid pure white (#FFFFFF / RGB 255,255,255) — NEVER off-white, cream, beige, alabaster, grey, dark, or studio-tinted, regardless of interior style, palette, or 2D/3D camera angle. OPEN KITCHEN MANDATE: If the kitchen is open-plan or integrated with the living room, it MUST ALWAYS have the exact same continuous flooring as the living room with zero material transitions. KITCHEN UPPER-CABINET BAN: NEVER draw or render upper wall-mounted kitchen cabinets or hanging cupboards above countertops (keep the wall above the counter bare and the full countertop depth visible from above); in Lubens Arroyo kitchens, render ONLY low white base units with bare light grey countertop (#D1D5DB), matching island/peninsula countertop (if present), cooktop (vitrocerámica), sink (fregadero), and refrigerator (frigorífico). SHOWER TRAY MANDATE: In all bathrooms, shower trays and bathtubs MUST ALWAYS be rendered in SOLID PURE WHITE (#FFFFFF). NEVER paint the shower tray with the bathroom floor tile texture or color. The shower tray is always a solid clean white rectangle with high contrast against the bathroom floor. TERRACE ENCLOSURE RULE: Whenever a terrace or balcony exists, it MUST ALWAYS be enclosed with clear tempered safety glass and a sleek metal profile (1.2m glass + aluminum profile in Lubens Arroyo style, or steel profile in other styles) — strictly NO vertical bars (barrotes), balusters, or masonry parapets.`;

const DETERMINISTIC_RENDER_MODELS = [
  'gemini-3-pro-image',
  'gemini-3.1-flash-image',
  'gemini-2.5-flash-image'
];

function detectBestAspectRatio(dataUrl: string): Promise<'16:9' | '4:3' | '1:1' | '3:4'> {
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

const DEFAULT_IMAGE_MODELS = [
  'gemini-3.1-flash-image',
  'gemini-3-pro-image',
  'gemini-2.5-flash-image',
  'gemini-3.1-flash-image-preview',
  'gemini-3-pro-image-preview',
  'gemini-2.0-flash-exp',
  'gemini-3.1-flash-lite-image'
];

function App() {

  // 1. Título y Configuración de renderizado
  const [projectTitle, setProjectTitle] = useState<string>('Proyecto residencial de 140 viviendas');
  const [presets, setPresets] = useState<PresetConfig[]>(() => {
    try {
      const saved = localStorage.getItem('planos3d_custom_presets');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const defaultIds = new Set(DEFAULT_PRESETS.map((dp) => dp.id));
          const userCustomPresets = parsed
            .filter((p: PresetConfig) => !defaultIds.has(p.id))
            .map((p: PresetConfig) => ({
              ...p,
              config: normalizeCalidadesModeConfig(rehydrateConfigLogos(p.config))
            }));
          return [...DEFAULT_PRESETS, ...userCustomPresets];
        }
      }
    } catch {}
    return DEFAULT_PRESETS;
  });
  const [activePresetId, setActivePresetId] = useState<string | null>(() => {
    try {
      const migrated = localStorage.getItem('planos3d_lubens_v160_migrated');
      const stored = localStorage.getItem('planos3d_active_preset_id');
      if (!migrated) {
        localStorage.setItem('planos3d_lubens_v160_migrated', '1');
        if (!stored || stored === 'preset_estilo_vectorial_nira' || stored.startsWith('preset_clone_')) {
          localStorage.setItem('planos3d_active_preset_id', DEFAULT_PRESETS[0].id);
          localStorage.setItem('planos3d_default_config', JSON.stringify(stripLargeLogosForStorage(DEFAULT_PRESETS[0].config)));
          return DEFAULT_PRESETS[0].id;
        }
      }
      return stored || DEFAULT_PRESETS[0].id;
    } catch {
      return DEFAULT_PRESETS[0].id;
    }
  });
  const [config, setConfig] = useState<RenderConfig>(() => {
    try {
      const saved = localStorage.getItem('planos3d_default_config');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          const normalized = normalizeCalidadesModeConfig(rehydrateConfigLogos(parsed));
          try {
            localStorage.setItem('planos3d_default_config', JSON.stringify(stripLargeLogosForStorage(normalized)));
          } catch {}
          return normalized;
        }
      }
    } catch {}
    return DEFAULT_PRESETS[0].config;
  });

  // Persistir presets personalizados y preset activo en localStorage (sin saturar cuota)
  useEffect(() => {
    persistCustomPresetsSafely(presets);
  }, [presets]);

  useEffect(() => {
    try {
      if (activePresetId) {
        localStorage.setItem('planos3d_active_preset_id', activePresetId);
      }
    } catch {}
  }, [activePresetId]);

  // 2. Estados de Imagen y Canvas
  const [sourceImage, setSourceImage] = useState<{
    base64: string;
    mimeType: string;
    name?: string;
    mediaId?: string;
  } | null>(null);

  // Referencia sincronizada al sourceImage para garantizar acceso a la versión más reciente limpia de textos
  const latestSourceImageRef = useRef(sourceImage);
  useEffect(() => {
    latestSourceImageRef.current = sourceImage;
  }, [sourceImage]);

  // Imagen original sin recortar (permite alternar entre plano aislado y original)
  const originalSourceImageRef = useRef<{
    base64: string;
    mimeType: string;
    name?: string;
    mediaId?: string;
  } | null>(null);
  // Versión sin limpiar (con textos y cotas) para poder alternar con el borrado quirúrgico
  const uncleanedSourceImageRef = useRef<{
    base64: string;
    mimeType: string;
    name?: string;
    mediaId?: string;
  } | null>(null);
  // Versión con borrado quirúrgico preservando muros y mobiliario
  const cleanedSourceImageRef = useRef<{
    base64: string;
    mimeType: string;
    name?: string;
    mediaId?: string;
  } | null>(null);
  const [isTextCleaned, setIsTextCleaned] = useState<boolean>(false);
  const [isPlanIsolated, setIsPlanIsolated] = useState<boolean>(false);
  const detectedBlueprintBoxRef = useRef<[number, number, number, number] | null>(null);

  const [renderedResult, setRenderedResult] = useState<{
    base64: string;
    mimeType: string;
  } | null>(null);

  // 3. Marcadores y Pines
  const [activeMarkerId, setActiveMarkerId] = useState<string | null>(null);
  const [isPinningMode, setIsPinningMode] = useState<boolean>(false);
  const [isAnalyzingPlan, setIsAnalyzingPlan] = useState<boolean>(false);
  const isAnalyzingPlanRef = useRef<boolean>(false);
  const activePlanAnalysisPromiseRef = useRef<Promise<any> | null>(null);

  // 4. Estados de Generación y Descarga
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [generationSuccessMessage, setGenerationSuccessMessage] = useState<string | null>(null);
  const [downloadStatus, setDownloadStatus] = useState<'idle' | 'downloading' | 'done'>('idle');

  // 5. Historial y Modales
  const [history, setHistory] = useState<RenderHistoryItem[]>([]);
  const [currentVersionNumber, setCurrentVersionNumber] = useState<number>(1);
  const [activeCloudRenderConfig, setActiveCloudRenderConfig] = useState<RenderConfig | null>(null);
  const [activeStyleReference, setActiveStyleReference] = useState<{
    base64: string;
    mimeType: string;
    label?: string;
  } | null>(() => {
    try {
      const savedActiveId = localStorage.getItem('planos3d_active_preset_id');
      const savedPresets = localStorage.getItem('planos3d_custom_presets');
      if (savedActiveId && savedPresets) {
        const parsed = JSON.parse(savedPresets) as PresetConfig[];
        const found = Array.isArray(parsed) ? parsed.find((p) => p.id === savedActiveId) : null;
        if (found?.styleReferenceImage?.base64) {
          return { ...found.styleReferenceImage, label: found.name };
        }
      }
    } catch {}
    return null;
  });
  const lastRenderMetaRef = useRef<{ base64: string; engine: RenderEngine; seed: number } | null>(null);
  const [isIntroOpen, setIsIntroOpen] = useState<boolean>(false);
  const [isExportOpen, setIsExportOpen] = useState<boolean>(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(true);
  const [isSidebarWide, setIsSidebarWide] = useState<boolean>(true);

  // 4.5 Vistas Interiores 3D en primera persona (Ground-Level First-Person View)
  const [interiorScenes, setInteriorScenes] = useState<InteriorScene[]>([]);
  const [activeInteriorScene, setActiveInteriorScene] = useState<InteriorScene | null>(null);
  const [isGeneratingInterior, setIsGeneratingInterior] = useState<boolean>(false);
  const [generatingRoomId, setGeneratingRoomId] = useState<string | null>(null);
  const [isInteriorModalOpen, setIsInteriorModalOpen] = useState<boolean>(false);

  // 4.6 Gestión de Promociones y Subida Masiva (Supabase)
  const [isBatchUploadOpen, setIsBatchUploadOpen] = useState<boolean>(false);
  const [isGalleryOpen, setIsGalleryOpen] = useState<boolean>(false);
  const [activePromotionId, setActivePromotionId] = useState<string>('');
  const [activePromotionName, setActivePromotionName] = useState<string>('');
  const [activePlanId, setActivePlanId] = useState<string>('');
  const [activePlanPortal, setActivePlanPortal] = useState<string>('');
  const [activePlanUnitIdentifier, setActivePlanUnitIdentifier] = useState<string>('');
  const [activePlanTypology, setActivePlanTypology] = useState<string>('');
  const [isSavingCloudPlanFields, setIsSavingCloudPlanFields] = useState<boolean>(false);
  const [cloudPlanFieldsDirty, setCloudPlanFieldsDirty] = useState<boolean>(false);
  const [isSavingToCloud, setIsSavingToCloud] = useState<boolean>(false);
  const [cloudSaveMessage, setCloudSaveMessage] = useState<string | null>(null);
  const [activePlanRenders, setActivePlanRenders] = useState<Array<{ id: string; url: string; filePath?: string; createdAt: string; style?: string; config?: RenderConfig }>>([]);
  const [selectedSavedRenderUrl, setSelectedSavedRenderUrl] = useState<string>('');
  const [isDeletingSavedRender, setIsDeletingSavedRender] = useState<boolean>(false);
  const [isSavedRendersModalOpen, setIsSavedRendersModalOpen] = useState<boolean>(false);
  const [locationPlanSrc, setLocationPlanSrc] = useState<string | null>(null);
  const [isLoadingLocationPlan, setIsLoadingLocationPlan] = useState<boolean>(false);
  const [cloudRefreshTrigger, setCloudRefreshTrigger] = useState<number>(0);
  const planSelectionSeqRef = useRef<number>(0);
  const [totalFurnishedCount, setTotalFurnishedCount] = useState<number>(0);
  // 4.6.2 Amueblamiento Masivo de Planos
  const [isBatchFurnishOpen, setIsBatchFurnishOpen] = useState<boolean>(false);
  const [batchFurnishPlans, setBatchFurnishPlans] = useState<PromotionPlan[]>([]);
  const [isBatchProcessing, setIsBatchProcessing] = useState<boolean>(false);
  const [batchProgress, setBatchProgress] = useState<{
    current: number;
    total: number;
    currentPlanName: string;
    status: string;
  } | null>(null);
  const [batchCompletedResults, setBatchCompletedResults] = useState<BatchRenderResultItem[] | null>(null);
  const [batchFailedItems, setBatchFailedItems] = useState<BatchFailedItem[]>([]);
  const [batchError, setBatchError] = useState<string | null>(null);
  const batchAbortControllerRef = useRef<AbortController | null>(null);
  const batchSessionRef = useRef<{
    targetConfig: RenderConfig;
    styleAnchor: { base64: string; mimeType: string } | null;
    lockedModel: string;
    lotAspectRatio: '16:9' | '4:3' | '1:1' | '3:4';
  } | null>(null);

  // 4.6.1 Autenticación (Supabase Auth)
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(!isSupabaseConfigured);
  const [currentUserEmail, setCurrentUserEmail] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setIsAuthenticated(true);
      return;
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        setIsAuthenticated(true);
        setCurrentUserEmail(session.user?.email || null);
      } else {
        setIsAuthenticated(false);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) {
        setIsAuthenticated(true);
        setCurrentUserEmail(session.user?.email || null);
      } else {
        setIsAuthenticated(false);
        setCurrentUserEmail(null);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const handleLogout = async () => {
    if (supabase) {
      await supabase.auth.signOut();
      setIsAuthenticated(false);
      setCurrentUserEmail(null);
    }
  };


  // 4.7 Estados del Nuevo Diseño y Layout (Inspirado en Claude)
  const [activeSidebarTab, setActiveSidebarTab] = useState<ActiveSidebarTab>('plano');
  const [canvasViewMode, setCanvasViewMode] = useState<CanvasViewMode>('plano');
  const [paintedStrokes, setPaintedStrokes] = useState<{ id: string; points: { x: number; y: number }[] }[]>([]);
  const [brushSize, setBrushSize] = useState<number>(25);
  const [isPaintingMode, setIsPaintingMode] = useState<boolean>(false);
  const [isEraserMode, setIsEraserMode] = useState<boolean>(false);
  const [removeOriginalFurniture, setRemoveOriginalFurniture] = useState<boolean>(() => config.removeOriginalFurniture ?? true);
  const [imageDimensions, setImageDimensions] = useState<{ width: number; height: number } | null>(null);
  const [isPromptModalOpen, setIsPromptModalOpen] = useState<boolean>(false);
  const [activeDefectMark, setActiveDefectMark] = useState<DefectMark | null>(null);
  const [externalPrefillText, setExternalPrefillText] = useState<string | null>(null);

  // 4.8 Estado de Mobiliario Interactivo (Mover, Rotar, Eliminar)
  // Omitido por defecto para que NO aparezca mobiliario al añadir estancias
  const [furnitureItems, setFurnitureItems] = useState<FurnitureItem[]>(() => {
    try {
      localStorage.removeItem('planos3d_furniture_items');
    } catch {}
    return [];
  });
  const [selectedFurnitureId, setSelectedFurnitureId] = useState<string | null>(null);

  // Estado para ubicar nueva estancia en el plano
  const [pendingPinCoords, setPendingPinCoords] = useState<{ x: number; y: number } | null>(null);

  const handleUpdateFurniture = (id: string, updates: Partial<FurnitureItem>) => {
    setFurnitureItems((prev) => prev.map((f) => (f.id === id ? { ...f, ...updates } : f)));
  };

  const handleDeleteFurniture = (id: string) => {
    setFurnitureItems((prev) => prev.filter((f) => f.id !== id));
    setGenerationSuccessMessage('Pieza de mobiliario eliminada');
    setTimeout(() => setGenerationSuccessMessage(null), 2500);
  };

  const handleAddFurniture = (item: Omit<FurnitureItem, 'id'>) => {
    const newItem: FurnitureItem = {
      ...item,
      id: `furn_${Date.now()}`
    };
    setFurnitureItems((prev) => [...prev, newItem]);
    setSelectedFurnitureId(newItem.id);
    setGenerationSuccessMessage(`Añadido al plano: ${newItem.name}`);
    setTimeout(() => setGenerationSuccessMessage(null), 2500);
  };

  // Calcular dimensiones de imagen automáticamente al cargar
  useEffect(() => {
    if (sourceImage && sourceImage.base64) {
      const img = new Image();
      img.onload = () => {
        setImageDimensions({ width: img.naturalWidth, height: img.naturalHeight });
      };
      img.src = `data:${sourceImage.mimeType};base64,${sourceImage.base64}`;
    } else {
      setImageDimensions(null);
    }
  }, [sourceImage]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isGeneratingBusyRef = useRef<boolean>(false);

  // Soporte para archivos PDF y paginación
  const [isConvertingPdf, setIsConvertingPdf] = useState<boolean>(false);
  const [pdfFileInfo, setPdfFileInfo] = useState<{
    file: File;
    numPages: number;
    currentPage: number;
  } | null>(null);

  // Prompt en tiempo real
  const currentPrompt = useMemo(() => {
    return buildArchitecturalPrompt(normalizeCalidadesModeConfig(config));
  }, [config]);

  // Limpieza de textos y nombres en plano
  const [isCleaningPlanText, setIsCleaningPlanText] = useState<boolean>(false);

  // Análisis automático de estancias y superficies útiles con Gemini Vision (sin recorte ni zoom forzado)
  const triggerPlanAnalysis = async (imgBase64: string, mime: string) => {
    const seq = planSelectionSeqRef.current;
    isAnalyzingPlanRef.current = true;
    setIsAnalyzingPlan(true);
    setGenerationError(null);

    const taskPromise = (async () => {
      try {
        const result = await analyzeBlueprintRooms(imgBase64, mime);
        if (planSelectionSeqRef.current !== seq) return null;
        const activeBase64 = result.cleanedImageBase64 || imgBase64;
        const activeMime = mime;
        const processedRooms = result.rooms || [];

        if (result.blueprintBoundingBox) {
          detectedBlueprintBoxRef.current = result.blueprintBoundingBox;
        }

        uncleanedSourceImageRef.current = {
          base64: imgBase64,
          mimeType: activeMime
        };

        if (result.cleanedImageBase64) {
          cleanedSourceImageRef.current = {
            base64: activeBase64,
            mimeType: activeMime
          };
          setIsTextCleaned(true);
        } else {
          setIsTextCleaned(false);
        }

        setSourceImage((prev) => (prev ? { ...prev, base64: activeBase64, mimeType: activeMime } : prev));

        if (processedRooms.length > 0) {
          const sorted = sortRoomMarkers(processedRooms);
          const hasOpenKitchen = processedRooms.some((r) =>
            /sal[oó]n.*cocina|cocina.*sal[oó]n|estancia.*cocina|cocina\s*abierta|cocina\s*americana/i.test(r.name)
          );
          setConfig((prev) => ({
            ...prev,
            roomMarkers: sorted,
            ...(hasOpenKitchen && !isLubensArroyoCalidades(prev) ? { flooringKitchen: 'matching_living_oak' } : {})
          }));
          setGenerationSuccessMessage(
            `¡Plano analizado! Nombres y m² eliminados quirúrgicamente con muros y mobiliario intactos (${processedRooms.length} estancias).`
          );
        }
        return result;
      } catch (err: any) {
        console.warn('Auto-análisis con Gemini:', err);
        return null;
      } finally {
        if (planSelectionSeqRef.current === seq) {
          isAnalyzingPlanRef.current = false;
          setIsAnalyzingPlan(false);
        }
        if (activePlanAnalysisPromiseRef.current === taskPromise) {
          activePlanAnalysisPromiseRef.current = null;
        }
      }
    })();

    activePlanAnalysisPromiseRef.current = taskPromise;
    return taskPromise;
  };

  const handleDetectRooms = async () => {
    const targetImg = uncleanedSourceImageRef.current || originalSourceImageRef.current || sourceImage;
    if (!targetImg) {
      setGenerationError('Carga primero una imagen del plano para analizarla.');
      return;
    }
    isAnalyzingPlanRef.current = true;
    setIsAnalyzingPlan(true);
    setGenerationError(null);
    setGenerationSuccessMessage(null);
    try {
      const result = await analyzeBlueprintRooms(targetImg.base64, targetImg.mimeType);
      const activeBase64 = result.cleanedImageBase64 || targetImg.base64;
      const activeMime = targetImg.mimeType;
      const processedRooms = result.rooms || [];

      if (result.blueprintBoundingBox) {
        detectedBlueprintBoxRef.current = result.blueprintBoundingBox;
      }

      uncleanedSourceImageRef.current = {
        base64: targetImg.base64,
        mimeType: activeMime
      };

      if (result.cleanedImageBase64) {
        cleanedSourceImageRef.current = {
          base64: activeBase64,
          mimeType: activeMime
        };
        setIsTextCleaned(true);
      } else {
        setIsTextCleaned(false);
      }

      // Preservar dimensiones íntegras sin alterar el zoom ni recortar muros
      setSourceImage((prev) => (prev ? { ...prev, base64: activeBase64, mimeType: activeMime } : prev));

      if (processedRooms.length > 0) {
        const sorted = sortRoomMarkers(processedRooms);
        setConfig((prev) => ({
          ...prev,
          roomMarkers: sorted
        }));
        setGenerationSuccessMessage(
          `¡Plano analizado con éxito! (${processedRooms.length} estancias detectadas).`
        );
      } else {
        setGenerationError('No se encontraron estancias rotuladas en el plano.');
      }
    } catch (err: any) {
      setGenerationError(`Error al analizar el plano: ${err?.message || err}`);
    } finally {
      isAnalyzingPlanRef.current = false;
      setIsAnalyzingPlan(false);
    }
  };

  // Alternar entre el plano aislado (recortado sin precios/textos) y la imagen original completa
  const handleToggleIsolatePlan = async () => {
    if (!sourceImage && !originalSourceImageRef.current) return;

    if (isPlanIsolated && originalSourceImageRef.current) {
      // Revertir al plano original sin recorte
      const targetRevert = (isTextCleaned && cleanedSourceImageRef.current)
        ? cleanedSourceImageRef.current
        : originalSourceImageRef.current;
      setSourceImage(targetRevert);
      setIsPlanIsolated(false);
      setGenerationSuccessMessage('Mostrando plano original completo (sin recorte).');
      return;
    }

    const baseImg = uncleanedSourceImageRef.current || originalSourceImageRef.current || sourceImage;
    if (!baseImg) return;

    if (detectedBlueprintBoxRef.current) {
      try {
        const dataUrl = `data:${baseImg.mimeType};base64,${baseImg.base64}`;
        const cropRes = await cropImageToBoundingBox(dataUrl, detectedBlueprintBoxRef.current, 8.0);
        setSourceImage({
          ...baseImg,
          base64: cropRes.cleanBase64,
          mimeType: cropRes.mimeType
        });
        if (config.roomMarkers && config.roomMarkers.length > 0) {
          setConfig((prev) => ({
            ...prev,
            roomMarkers: remapMarkersToCrop(prev.roomMarkers, cropRes.cropBox)
          }));
        }
        setIsPlanIsolated(true);
        setGenerationSuccessMessage('¡Plano arquitectónico aislado! Precios y textos exteriores eliminados.');
      } catch (err) {
        console.warn('Error recortando plano:', err);
      }
    } else {
      // Auto-recorte inteligente local inmediato para aislar el plano y llenar el 75%
      try {
        const dataUrl = `data:${baseImg.mimeType};base64,${baseImg.base64}`;
        const trimRes = await autoTrimWhitespace(dataUrl, config.roomMarkers, 8.0);
        if (trimRes.wasTrimmed && trimRes.cropBox) {
          detectedBlueprintBoxRef.current = trimRes.cropBox;
          const cleanTrimmed = cleanBase64Data(trimRes.trimmedDataUrl);
          setSourceImage({
            ...baseImg,
            base64: cleanTrimmed.cleanBase64,
            mimeType: cleanTrimmed.mimeType
          });
          if (trimRes.markers && trimRes.markers.length > 0) {
            setConfig((prev) => ({
              ...prev,
              roomMarkers: trimRes.markers
            }));
          }
          setIsPlanIsolated(true);
          setGenerationSuccessMessage('¡Plano arquitectónico aislado! Márgenes eliminados para ocupar el 70-75% del marco.');
          return;
        }
      } catch (err) {
        console.warn('Error recortando plano con autoTrim:', err);
      }
      triggerPlanAnalysis(baseImg.base64, baseImg.mimeType);
    }
  };

  // Alternar entre ver el plano con textos y cotas o ver el plano limpio quirúrgicamente
  const handleToggleCleanText = async () => {
    if (!sourceImage) return;

    if (isTextCleaned && uncleanedSourceImageRef.current) {
      setSourceImage((prev) => (prev ? { ...prev, base64: uncleanedSourceImageRef.current!.base64 } : prev));
      setIsTextCleaned(false);
      setGenerationSuccessMessage('Mostrando plano original con textos y cotas.');
      return;
    }

    if (cleanedSourceImageRef.current) {
      setSourceImage((prev) => (prev ? { ...prev, base64: cleanedSourceImageRef.current!.base64 } : prev));
      setIsTextCleaned(true);
      setGenerationSuccessMessage('Mostrando plano con borrado quirúrgico (muros, tabiques y mobiliario intactos).');
      return;
    }

    handleCleanPlanTexts();
  };

  const handleCleanPlanTexts = async () => {
    if (!sourceImage) return;
    setIsCleaningPlanText(true);
    setGenerationError(null);
    try {
      const baseImg = uncleanedSourceImageRef.current || sourceImage;
      const result = await analyzeBlueprintRooms(baseImg.base64, baseImg.mimeType);
      if (result.cleanedImageBase64) {
        let cleanBase = result.cleanedImageBase64;
        if (isPlanIsolated && detectedBlueprintBoxRef.current) {
          try {
            const dataUrl = `data:${baseImg.mimeType};base64,${cleanBase}`;
            const cropRes = await cropImageToBoundingBox(dataUrl, detectedBlueprintBoxRef.current, 5.0);
            cleanBase = cropRes.cleanBase64;
          } catch (cropErr) {
            console.warn('Error recortando versión limpia:', cropErr);
          }
        }
        const cleanedImg = {
          ...sourceImage,
          base64: cleanBase
        };
        cleanedSourceImageRef.current = cleanedImg;
        setSourceImage(cleanedImg);
        setIsTextCleaned(true);
      }
      if (result.rooms && result.rooms.length > 0) {
        setConfig((prev) => ({
          ...prev,
          roomMarkers: sortRoomMarkers(result.rooms)
        }));
      }
      setGenerationSuccessMessage('¡Borrado quirúrgico completado! Textos y cifras eliminados preservando al 100% muros, tabiques y mobiliario.');
    } catch (err: any) {
      setGenerationError(`Error al limpiar textos del plano: ${err?.message || err}`);
    } finally {
      setIsCleaningPlanText(false);
    }
  };

  const handleEraseTextAtPoint = async (xPercent: number, yPercent: number) => {
    if (!sourceImage) return;
    try {
      const dataUrl = `data:${sourceImage.mimeType};base64,${sourceImage.base64}`;
      const cleanedDataUrl = await eraseTextAtCoordinate(dataUrl, xPercent, yPercent, 1.5);
      const { cleanBase64 } = cleanBase64Data(cleanedDataUrl);
      setSourceImage((prev) => (prev ? { ...prev, base64: cleanBase64 } : prev));
    } catch (err) {
      console.warn('Error borrando texto en punto:', err);
    }
  };

  const readBlobAsDataUrl = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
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

  // Procesar archivo cargado (tanto de selector como de drag & drop)
  const processUploadedFile = async (
    file: File,
    initialMarkers?: RoomMarker[],
    keepRender: boolean = false,
    expectedSeq?: number
  ) => {
    const seq = expectedSeq !== undefined ? expectedSeq : ++planSelectionSeqRef.current;
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

    if (isPdf) {
      try {
        setIsConvertingPdf(true);
        setGenerationError(null);
        const res = await convertPdfToImage(file, 1);
        if (planSelectionSeqRef.current !== seq) return;
        setPdfFileInfo({
          file,
          numPages: res.numPages,
          currentPage: 1
        });
        const rawImg = {
          base64: res.base64,
          mimeType: 'image/png',
          name: file.name.replace(/\.pdf$/i, '') + (res.numPages > 1 ? ' (Pág. 1)' : '')
        };
        originalSourceImageRef.current = rawImg;

        const loadedImg = {
          base64: res.base64,
          mimeType: 'image/png',
          name: rawImg.name
        };
        setSourceImage(loadedImg);
        uncleanedSourceImageRef.current = loadedImg;
        cleanedSourceImageRef.current = null;
        setIsTextCleaned(false);
        setIsPlanIsolated(false);
        if (!keepRender) {
          setRenderedResult(null);
        }
        if (!initialMarkers || initialMarkers.length === 0) {
          triggerPlanAnalysis(res.base64, 'image/png');
        }
      } catch (err: any) {
        if (planSelectionSeqRef.current === seq) {
          console.error('Error al procesar el archivo PDF:', err);
          setGenerationError('No se pudo procesar el archivo PDF. Asegúrate de que no esté protegido con contraseña.');
        }
      } finally {
        if (planSelectionSeqRef.current === seq) {
          setIsConvertingPdf(false);
        }
      }
      return;
    }

    setPdfFileInfo(null);
    const dataUrl = await readBlobAsDataUrl(file);
    if (!dataUrl || planSelectionSeqRef.current !== seq) return;

    const { cleanBase64, mimeType } = cleanBase64Data(dataUrl);
    let mediaId: string | undefined = undefined;

    // Registro opcional en Flow SDK si está presente
    const flowSdk = (window as any).Flow;
    if (flowSdk && typeof flowSdk.upload === 'function') {
      try {
        const uploadRes = await flowSdk.upload({
          base64: cleanBase64,
          mimeType,
          name: file.name
        });
        mediaId = uploadRes?.mediaId;
      } catch (err) {
        console.warn('Flow.upload no completado, usando base64 directo:', err);
      }
    }
    if (planSelectionSeqRef.current !== seq) return;

    // Auto-detectar relación de aspecto natural del plano para evitar deformaciones o recortes
    detectBestAspectRatio(dataUrl).then((bestAspect) => {
      if (planSelectionSeqRef.current === seq) {
        setConfig((prev) => ({ ...prev, aspectRatio: bestAspect }));
      }
    });
    const rawImg = {
      base64: cleanBase64,
      mimeType,
      name: file.name,
      mediaId
    };
    originalSourceImageRef.current = rawImg;

    const loadedImg = {
      base64: cleanBase64,
      mimeType,
      name: file.name,
      mediaId
    };
    // Proteger plano contra recortes: si los muros tocan los bordes, añadir margen de seguridad blanco
    let finalImgToLoad = loadedImg;
    try {
      const padCheck = await ensurePlanSafetyPadding(dataUrl, 7.0);
      if (padCheck.wasPadded) {
        const cleanPadded = cleanBase64Data(padCheck.paddedDataUrl);
        finalImgToLoad = {
          ...loadedImg,
          base64: cleanPadded.cleanBase64,
          mimeType: cleanPadded.mimeType
        };
      }
    } catch (padErr) {
      console.warn('Verificación de margen omitida:', padErr);
    }
    if (planSelectionSeqRef.current !== seq) return;

    setSourceImage(finalImgToLoad);
    uncleanedSourceImageRef.current = finalImgToLoad;
    cleanedSourceImageRef.current = null;
    setIsTextCleaned(false);
    setIsPlanIsolated(false);
    if (!keepRender) {
      setRenderedResult(null);
    }
    setGenerationError(null);
    // Extraer estancias y analizar plano automáticamente con IA solo si no vienen guardadas
    if (!initialMarkers || initialMarkers.length === 0) {
      triggerPlanAnalysis(cleanBase64, mimeType);
    }
  };

  // Cambio de página en documentos PDF multipágina
  const handlePdfPageChange = async (targetPage: number) => {
    if (!pdfFileInfo) return;
    try {
      setIsConvertingPdf(true);
      setGenerationError(null);
      const res = await convertPdfToImage(pdfFileInfo.file, targetPage);
      setPdfFileInfo((prev) => (prev ? { ...prev, currentPage: targetPage } : null));

      const rawImg = {
        base64: res.base64,
        mimeType: 'image/png',
        name: `${pdfFileInfo.file.name.replace(/\.pdf$/i, '')} (Pág. ${targetPage})`
      };
      originalSourceImageRef.current = rawImg;

      const loadedImg = {
        base64: res.base64,
        mimeType: 'image/png',
        name: rawImg.name
      };
      setSourceImage(loadedImg);
      uncleanedSourceImageRef.current = loadedImg;
      cleanedSourceImageRef.current = null;
      setIsTextCleaned(false);
      setIsPlanIsolated(false);
      setRenderedResult(null);
      triggerPlanAnalysis(res.base64, 'image/png');
    } catch (err: any) {
      console.error('Error al cambiar de página en PDF:', err);
      setGenerationError('Error al renderizar la página seleccionada del PDF.');
    } finally {
      setIsConvertingPdf(false);
    }
  };

  // Limpiar contexto de plano Supabase cuando se carga un archivo local o muestra
  const clearActiveCloudPlanContext = () => {
    setActivePlanId('');
    setActivePlanPortal('');
    setActivePlanUnitIdentifier('');
    setActivePlanTypology('');
    setCloudPlanFieldsDirty(false);
    setActivePlanRenders([]);
    setSelectedSavedRenderUrl('');
    setActiveCloudRenderConfig(null);
    setLocationPlanSrc(null);
  };

  // Manejo de carga de archivos local
  const handleLocalFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || !e.target.files[0]) return;
    clearActiveCloudPlanContext();
    processUploadedFile(e.target.files[0]);
    e.target.value = '';
  };

  // Selección desde Galería Flow
  // Selección de plano desde Supabase (Promociones)
  const handleSelectPlanFromSupabase = async (
    file: File,
    planInfo: PromotionPlan,
    promoName: string,
    expectedSeq?: number
  ) => {
    const seq = expectedSeq !== undefined ? expectedSeq : ++planSelectionSeqRef.current;

    // Obtener la versión más reciente desde Supabase para nunca usar metadata en caché
    const freshPlan = (await getPlanById(planInfo.id)) || planInfo;
    if (planSelectionSeqRef.current !== seq) return;

    setActivePromotionId(freshPlan.promotion_id);
    setActivePromotionName(promoName);
    setActivePlanId(freshPlan.id);
    setActivePlanPortal(freshPlan.portal || '');
    setActivePlanUnitIdentifier(freshPlan.unit_identifier || '');
    setActivePlanTypology(freshPlan.typology || '');
    setCloudPlanFieldsDirty(false);
    if (promoName) {
      setProjectTitle(`${promoName} - ${freshPlan.portal}`);
    }

    const savedMeta = freshPlan.metadata || {};
    const rawMetaConfig = savedMeta.config && typeof savedMeta.config === 'object' ? { ...savedMeta.config } : {};
    const legacyConfigMarkers = Array.isArray((rawMetaConfig as any).roomMarkers) ? (rawMetaConfig as any).roomMarkers : [];
    delete (rawMetaConfig as any).roomMarkers;

    const freshMarkers: RoomMarker[] =
      Array.isArray(savedMeta.roomMarkers) && savedMeta.roomMarkers.length > 0
        ? savedMeta.roomMarkers
        : legacyConfigMarkers;

    const savedRendersList = Array.isArray(savedMeta.renders) && savedMeta.renders.length > 0
      ? savedMeta.renders
      : savedMeta.renderUrl
      ? [{
          id: 'render_1',
          url: savedMeta.renderUrl,
          filePath: savedMeta.renderFilePath,
          createdAt: savedMeta.renderedAt || new Date().toISOString()
        }]
      : [];
    setActivePlanRenders(savedRendersList);
    const initialRenderUrl = savedMeta.renderUrl || savedRendersList[0]?.url || '';
    setSelectedSavedRenderUrl(initialRenderUrl);
    const initialRenderEntry = savedRendersList.find((r: any) => r.url === initialRenderUrl) || savedRendersList[0];
    setActiveCloudRenderConfig(initialRenderEntry?.config ? normalizeCalidadesModeConfig(initialRenderEntry.config) : null);

    const effectiveRenderUrl: string | undefined = savedMeta.renderUrl || savedRendersList[0]?.url;
    const effectiveRenderPath: string | undefined = savedMeta.renderFilePath || savedRendersList[0]?.filePath;
    const hasSavedRender = Boolean(effectiveRenderUrl);

    setConfig((prev) => {
      // Si el usuario tiene un perfil de estilo/anclaje visual activo o el plano aún no está amueblado,
      // NO sobrescribir el estilo actual con configuraciones antiguas de Supabase; solo cargar datos propios de la vivienda.
      const shouldRestoreCloudStyle = hasSavedRender && !activeStyleReference && !prev.styleDnaPrompt;
      const baseStyleCfg = shouldRestoreCloudStyle ? { ...prev, ...rawMetaConfig } : { ...prev };
      const nextCfg: RenderConfig = {
        ...baseStyleCfg,
        unitIdentifier: formatPlanUnitIdentifier(freshPlan.portal, freshPlan.unit_identifier, freshPlan.typology),
        orientation: freshPlan.orientation || rawMetaConfig.orientation || undefined,
        roomMarkers: freshMarkers,
        customTotalUsefulArea:
          typeof rawMetaConfig.customTotalUsefulArea === 'number'
            ? rawMetaConfig.customTotalUsefulArea
            : undefined
      };
      return normalizeCalidadesModeConfig(nextCfg);
    });

    // Cargar plano de planta con sombra asociado si existe
    setLocationPlanSrc(null);
    const loadLocationPlanTask = async () => {
      if (!freshPlan.location_plan_storage_url && !freshPlan.location_plan_file_path) {
        return;
      }
      setIsLoadingLocationPlan(true);
      try {
        const locUrl = await fetchLocationPlanDataUrl(freshPlan);
        if (planSelectionSeqRef.current === seq) {
          setLocationPlanSrc(locUrl);
        }
      } catch (locErr) {
        console.warn('No se pudo cargar el plano de ubicación con sombra:', locErr);
      } finally {
        if (planSelectionSeqRef.current === seq) {
          setIsLoadingLocationPlan(false);
        }
      }
    };

    // Cargar en paralelo el plano fuente y (si existe) el render amueblado guardado,
    // sin condiciones de carrera y preservando el render y las estancias guardadas.
    const loadSavedRenderTask = async () => {
      if (!effectiveRenderUrl) {
        if (planSelectionSeqRef.current === seq) {
          setRenderedResult(null);
          setCanvasViewMode('plano');
        }
        return;
      }

      try {
        const blob = await fetchRenderBlob(effectiveRenderUrl, effectiveRenderPath);
        if (planSelectionSeqRef.current !== seq) return;
        const dataUrl = await readBlobAsDataUrl(blob);
        if (planSelectionSeqRef.current !== seq) return;
        const { cleanBase64, mimeType } = cleanBase64Data(dataUrl);
        const normalized = await normalizeRenderBackgroundToWhite(
          cleanBase64,
          blob.type || mimeType || 'image/png'
        );
        if (planSelectionSeqRef.current !== seq) return;
        setRenderedResult(normalized);
        setCanvasViewMode('amueblado');
      } catch (renderLoadErr) {
        console.warn('No se pudo precargar el render existente:', renderLoadErr);
      }
    };

    await Promise.all([
      loadSavedRenderTask(),
      loadLocationPlanTask(),
      processUploadedFile(file, freshMarkers, hasSavedRender, seq)
    ]);
  };

  const handleSelectSavedRender = async (renderUrl: string) => {
    setSelectedSavedRenderUrl(renderUrl);
    const seq = planSelectionSeqRef.current;
    const matched = activePlanRenders.find((r) => r.url === renderUrl);
    setActiveCloudRenderConfig(matched?.config ? normalizeCalidadesModeConfig(matched.config) : null);
    try {
      const blob = await fetchRenderBlob(renderUrl, matched?.filePath);
      if (planSelectionSeqRef.current !== seq) return;
      const dataUrl = await readBlobAsDataUrl(blob);
      if (planSelectionSeqRef.current !== seq) return;
      const { cleanBase64, mimeType } = cleanBase64Data(dataUrl);
      const normalized = await normalizeRenderBackgroundToWhite(
        cleanBase64,
        blob.type || mimeType || 'image/png'
      );
      if (planSelectionSeqRef.current !== seq) return;
      setRenderedResult(normalized);
      setCanvasViewMode('amueblado');
    } catch (err) {
      console.warn('Error cargando render seleccionado:', err);
    }
  };

  const handleCloudRendersCleared = (deletedPlanIds: string[]) => {
    if (activePlanId && deletedPlanIds.includes(activePlanId)) {
      setActivePlanRenders([]);
      setSelectedSavedRenderUrl('');
      setRenderedResult(null);
      setCanvasViewMode('plano');
    }
    setCloudRefreshTrigger((t) => t + 1);
  };

  const applyDeleteSavedVersions = async (targets: SavedRenderVersionItem[]) => {
    if (!activePlanId || targets.length === 0 || isDeletingSavedRender) return;

    const currentActiveUrl = selectedSavedRenderUrl || activePlanRenders[0]?.url || '';
    const isDeletingCurrentActive = targets.some((t) => t.url === currentActiveUrl);

    setIsDeletingSavedRender(true);
    try {
      const { remainingRenders } = await deleteMultipleRendersFromPlan(activePlanId, targets);
      setActivePlanRenders(remainingRenders);
      setCloudRefreshTrigger((t) => t + 1);

      if (remainingRenders.length > 0) {
        const stillExists =
          !isDeletingCurrentActive && remainingRenders.some((r) => r.url === currentActiveUrl);
        if (!stillExists) {
          const nextUrl = remainingRenders[0].url;
          setSelectedSavedRenderUrl(nextUrl);
          try {
            const blob = await fetchRenderBlob(nextUrl, remainingRenders[0].filePath);
            const dataUrl = await readBlobAsDataUrl(blob);
            const { cleanBase64, mimeType } = cleanBase64Data(dataUrl);
            const normalized = await normalizeRenderBackgroundToWhite(cleanBase64, blob.type || mimeType || 'image/png');
            setRenderedResult(normalized);
          } catch {
            setRenderedResult(null);
            setCanvasViewMode('plano');
          }
        }
      } else {
        setSelectedSavedRenderUrl('');
        setRenderedResult(null);
        setCanvasViewMode('plano');
        setIsSavedRendersModalOpen(false);
      }

      setCloudSaveMessage(
        targets.length > 1
          ? `${targets.length} renders almacenados eliminados correctamente.`
          : 'Render almacenado eliminado correctamente.'
      );
      setTimeout(() => setCloudSaveMessage(null), 3000);
    } catch (err: any) {
      console.error('Error eliminando render(s) guardado(s):', err);
      alert(`Error al eliminar el render guardado: ${err?.message || 'Error desconocido'}`);
    } finally {
      setIsDeletingSavedRender(false);
    }
  };

  const handleDeleteActiveSavedRender = async () => {
    if (!activePlanId || activePlanRenders.length === 0 || isDeletingSavedRender) return;
    const targetUrl = selectedSavedRenderUrl || activePlanRenders[0]?.url;
    const target = activePlanRenders.find((r) => r.url === targetUrl) || activePlanRenders[0];
    if (!target) return;

    const versionIdx = activePlanRenders.findIndex((r) => r.url === target.url);
    const versionLabel = versionIdx >= 0 ? `Versión ${activePlanRenders.length - versionIdx}` : 'este render';
    if (!confirm(`¿Eliminar ${versionLabel} almacenado en Supabase? Esta acción no se puede deshacer.`)) {
      return;
    }

    await applyDeleteSavedVersions([target]);
  };

  // Amueblamiento masivo de planos seleccionados (pipeline determinista de 3 fases)
  const handleOpenBatchFurnish = (plansToFurnish: PromotionPlan[]) => {
    setBatchFurnishPlans(plansToFurnish);
    setBatchCompletedResults(null);
    setBatchFailedItems([]);
    setBatchError(null);
    setIsBatchFurnishOpen(true);
  };

  const handleCancelBatchFurnish = () => {
    batchAbortControllerRef.current?.abort();
  };

  const handleStartBatchFurnish = async (
    plansToProcess: PromotionPlan[],
    targetConfig: RenderConfig,
    useReferenceStyle: boolean = false,
    explicitReferenceImage?: { base64: string; mimeType: string } | null
  ) => {
    if (plansToProcess.length === 0) return;
    const effectiveTargetConfig = normalizeCalidadesModeConfig(targetConfig);
    batchAbortControllerRef.current?.abort();
    const abortController = new AbortController();
    batchAbortControllerRef.current = abortController;

    setIsBatchProcessing(true);
    setBatchCompletedResults(null);
    setBatchFailedItems([]);
    setBatchError(null);
    setBatchProgress({
      current: 0,
      total: plansToProcess.length,
      currentPlanName: plansToProcess[0].original_filename,
      status: 'Iniciando pipeline determinista por lotes...'
    });

    const rawAnchorSource = explicitReferenceImage || (useReferenceStyle ? (renderedResult || activeStyleReference) : null);
    const initialStyleAnchor =
      useReferenceStyle && rawAnchorSource?.base64
        ? {
            base64: cleanBase64Data(rawAnchorSource.base64).cleanBase64,
            mimeType: rawAnchorSource.mimeType || 'image/png'
          }
        : null;

    const alreadyFurnishedIds = new Set(
      plansToProcess
        .filter((p) => Boolean(p.metadata?.renderUrl) || (Array.isArray(p.metadata?.renders) && p.metadata.renders.length > 0))
        .map((p) => p.id)
    );

    try {
      const result = await runDeterministicBatchPipeline({
        plansToProcess,
        targetConfig: effectiveTargetConfig,
        systemInstruction: ARCHITECTURAL_SYSTEM_INSTRUCTION,
        initialStyleAnchor,
        signal: abortController.signal,
        onProgress: (p) => {
          setBatchProgress({
            current: p.current,
            total: p.total,
            currentPlanName: p.currentPlanName,
            status: p.status
          });
        },
        onItemSucceeded: (item) => {
          if (!alreadyFurnishedIds.has(item.planId)) {
            alreadyFurnishedIds.add(item.planId);
            setTotalFurnishedCount((prev) => prev + 1);
          }
        }
      });

      const completedItems: BatchRenderResultItem[] = result.succeeded.map((s) => ({
        planId: s.planId,
        planName: s.planName,
        portal: s.portal,
        unitIdentifier: s.unitIdentifier,
        base64: s.base64,
        mimeType: s.mimeType
      }));

      batchSessionRef.current = {
        targetConfig: effectiveTargetConfig,
        styleAnchor: result.styleAnchor,
        lockedModel: result.lockedModel,
        lotAspectRatio: result.lotAspectRatio
      };

      setBatchCompletedResults(completedItems);
      setBatchFailedItems(result.failed);

      if (result.cancelled) {
        setBatchError('Lote cancelado por el usuario. Los planos ya completados han quedado guardados.');
      } else if (result.failed.length > 0) {
        setGenerationSuccessMessage(
          `Lote finalizado: ${completedItems.length} completados y ${result.failed.length} con error (puedes reintentarlos con el mismo Estilo Maestro).`
        );
      } else {
        setGenerationSuccessMessage(
          `¡Lote completado con estilo unificado! Se han amueblado ${completedItems.length} de ${plansToProcess.length} planos.`
        );
      }
      setCloudRefreshTrigger((t) => t + 1);
    } catch (err: any) {
      if (!abortController.signal.aborted) {
        console.error('Error en proceso masivo:', err);
        setBatchError(err?.message || 'Error inesperado en el amueblamiento por lotes.');
      }
    } finally {
      if (batchAbortControllerRef.current === abortController) {
        batchAbortControllerRef.current = null;
      }
      setIsBatchProcessing(false);
      setBatchProgress(null);
    }
  };

  const handleRetryFailedBatch = async () => {
    const session = batchSessionRef.current;
    if (!session || batchFailedItems.length === 0 || isBatchProcessing) return;

    const plansToRetry = batchFailedItems.map((f) => f.plan);
    const previousSucceeded = batchCompletedResults || [];

    batchAbortControllerRef.current?.abort();
    const abortController = new AbortController();
    batchAbortControllerRef.current = abortController;

    setIsBatchProcessing(true);
    setBatchError(null);
    setBatchProgress({
      current: 0,
      total: plansToRetry.length,
      currentPlanName: plansToRetry[0].original_filename,
      status: 'Reintentando planos fallidos con el mismo Estilo Maestro...'
    });

    try {
      const result = await runDeterministicBatchPipeline({
        plansToProcess: plansToRetry,
        targetConfig: session.targetConfig,
        systemInstruction: ARCHITECTURAL_SYSTEM_INSTRUCTION,
        initialStyleAnchor: session.styleAnchor,
        lockedModelOverride: session.lockedModel,
        lotAspectRatioOverride: session.lotAspectRatio,
        signal: abortController.signal,
        onProgress: (p) => {
          setBatchProgress({
            current: p.current,
            total: p.total,
            currentPlanName: p.currentPlanName,
            status: p.status
          });
        }
      });

      const merged = [
        ...previousSucceeded,
        ...result.succeeded.map((s) => ({
          planId: s.planId,
          planName: s.planName,
          portal: s.portal,
          unitIdentifier: s.unitIdentifier,
          base64: s.base64,
          mimeType: s.mimeType
        }))
      ];

      batchSessionRef.current = {
        ...session,
        styleAnchor: result.styleAnchor || session.styleAnchor
      };
      setBatchCompletedResults(merged);
      setBatchFailedItems(result.failed);
      setCloudRefreshTrigger((t) => t + 1);
    } catch (err: any) {
      if (!abortController.signal.aborted) {
        setBatchError(err?.message || 'Error al reintentar los planos fallidos.');
      }
    } finally {
      if (batchAbortControllerRef.current === abortController) {
        batchAbortControllerRef.current = null;
      }
      setIsBatchProcessing(false);
      setBatchProgress(null);
    }
  };

  // Descarga manual explícita del ZIP desde la ventana del modal
  const handleDownloadBatchZip = async () => {
    if (!batchCompletedResults || batchCompletedResults.length === 0) return;
    const zipPayload = batchCompletedResults.map((item) => ({
      filename: item.planName,
      portal: item.portal,
      unitIdentifier: item.unitIdentifier,
      base64: item.base64,
      mimeType: item.mimeType
    }));
    const zipName = `planos_amueblados_${(projectTitle || 'promocion').replace(/[^\w.-]/g, '_').toLowerCase()}.zip`;
    await exportBatchFurnishedZip(zipPayload, zipName);
  };

  // Guardar portal, vivienda/letra y tipología del plano activo en Supabase
  const handleSaveCloudPlanFields = async () => {
    if (!activePlanId || !activePromotionId || isSavingCloudPlanFields) return;
    setIsSavingCloudPlanFields(true);
    try {
      const updated = await updatePlanLocationAndOrientation({
        planId: activePlanId,
        promotionId: activePromotionId,
        portal: activePlanPortal,
        unit_identifier: activePlanUnitIdentifier,
        typology: activePlanTypology
      });
      const syncedPortal = updated.portal || activePlanPortal;
      const syncedUnit = updated.unit_identifier || '';
      const syncedTypology = updated.typology || activePlanTypology;
      setActivePlanPortal(syncedPortal);
      setActivePlanUnitIdentifier(syncedUnit);
      setActivePlanTypology(syncedTypology);
      setCloudPlanFieldsDirty(false);
      if (activePromotionName) {
        setProjectTitle(`${activePromotionName} - ${syncedPortal}`);
      }
      setConfig((prev) => ({
        ...prev,
        unitIdentifier: formatPlanUnitIdentifier(syncedPortal, syncedUnit, syncedTypology)
      }));
      setCloudRefreshTrigger((t) => t + 1);
      setCloudSaveMessage('¡Datos de vivienda guardados en Supabase!');
      setTimeout(() => setCloudSaveMessage(null), 3000);
    } catch (err: any) {
      alert(`Error al guardar datos de vivienda en Supabase: ${err?.message || 'Error desconocido'}`);
    } finally {
      setIsSavingCloudPlanFields(false);
    }
  };

  // Guardar estancias y configuración del plano en Supabase
  const handleSaveRoomsToCloud = async () => {
    if (!activePlanId) {
      alert('Debes seleccionar un plano de una promoción desde la Galería para guardar sus estancias.');
      return;
    }

    setIsSavingToCloud(true);
    setCloudSaveMessage('Guardando estancias en Supabase...');
    try {
      await savePlanRoomsAndConfig({
        planId: activePlanId,
        roomMarkers: config.roomMarkers || [],
        config
      });
      setCloudRefreshTrigger((t) => t + 1);
      setCloudSaveMessage('¡Estancias y superficies guardadas con éxito!');
      setTimeout(() => setCloudSaveMessage(null), 3000);
    } catch (saveErr: any) {
      console.error('Error guardando estancias:', saveErr);
      alert(`Error al guardar estancias: ${saveErr.message || 'Error desconocido'}`);
      setCloudSaveMessage(null);
    } finally {
      setIsSavingToCloud(false);
    }
  };

  // Guardar o actualizar un render en Supabase y refrescar el estado local de la promoción
  const persistRenderToCloud = async (params: {
    base64: string;
    mimeType: string;
    renderConfig?: RenderConfig;
    usedEngine?: string;
    seed?: number;
    throwOnError?: boolean;
  }): Promise<boolean> => {
    if (!isSupabaseConfigured || !activePlanId || !activePromotionId) {
      return false;
    }

    setIsSavingToCloud(true);
    setCloudSaveMessage('Guardando plano amueblado en Supabase...');
    try {
      const baseCfg = params.renderConfig || config;
      const matchedEngine =
        params.usedEngine ||
        (lastRenderMetaRef.current?.base64 === params.base64
          ? lastRenderMetaRef.current.engine
          : baseCfg.renderEngine && baseCfg.renderEngine !== 'auto'
            ? baseCfg.renderEngine
            : undefined);
      const configToSave: RenderConfig = {
        ...normalizeCalidadesModeConfig(baseCfg),
        ...(matchedEngine
          ? { usedEngine: matchedEngine as RenderEngine, renderEngine: matchedEngine as RenderEngine }
          : {}),
        ...(typeof params.seed === 'number' ? { seed: params.seed } : {})
      };

      const saveRes = await saveRenderToPlan({
        planId: activePlanId,
        promotionId: activePromotionId,
        renderBase64: params.base64,
        mimeType: params.mimeType,
        roomMarkers: configToSave.roomMarkers ?? config.roomMarkers,
        config: configToSave
      });

      const effectiveDisplayUrl = saveRes.signedRenderUrl || saveRes.renderUrl;
      const newEntry = saveRes.savedEntry || {
        id: `render_${Date.now()}`,
        url: effectiveDisplayUrl,
        filePath: saveRes.renderFilePath,
        createdAt: new Date().toISOString(),
        style: configToSave.interiorStyle || 'Contemporáneo',
        config: configToSave
      };
      setActivePlanRenders((prev) => [newEntry, ...prev.filter((r) => r.id !== newEntry.id)]);
      setSelectedSavedRenderUrl(effectiveDisplayUrl);
      setCloudRefreshTrigger((t) => t + 1);
      setGenerationSuccessMessage(null);
      setCloudSaveMessage('¡Plano amueblado guardado con éxito en la promoción!');
      setTimeout(() => setCloudSaveMessage(null), 3500);
      return true;
    } catch (saveErr: any) {
      console.error('Error guardando render en Supabase:', saveErr);
      setCloudSaveMessage(null);
      if (params.throwOnError) {
        throw saveErr;
      }
      setGenerationError(
        `El render se generó en pantalla, pero no se pudo guardar en Supabase: ${saveErr?.message || 'Error desconocido'}`
      );
      return false;
    } finally {
      setIsSavingToCloud(false);
    }
  };

  // Guardar render amueblado actual en Supabase (botón manual)
  const handleSaveRenderToCloud = async () => {
    if (!renderedResult) {
      alert('Primero debes generar el plano amueblado.');
      return;
    }
    if (!activePlanId || !activePromotionId) {
      alert('Debes seleccionar un plano de una promoción desde la Galería para guardarlo en la nube.');
      return;
    }

    try {
      await persistRenderToCloud({
        base64: renderedResult.base64,
        mimeType: renderedResult.mimeType,
        throwOnError: true
      });
    } catch (saveErr: any) {
      alert(`Error al guardar en Supabase: ${saveErr.message || 'Error desconocido'}`);
    }
  };

  // Selección desde Galería (Supabase o Flow)
  const handleSelectFromGallery = async () => {
    if (isSupabaseConfigured) {
      setIsGalleryOpen(true);
      return;
    }
    const flowSdk = (window as any).Flow;
    if (flowSdk && typeof flowSdk.media?.select === 'function') {
      try {
        const item = await flowSdk.media.select({ filter: 'image' });
        if (item && item.base64) {
          const { cleanBase64, mimeType } = cleanBase64Data(item.base64);
          const finalMime = item.mimeType || mimeType;
          const loadedImg = {
            base64: cleanBase64,
            mimeType: finalMime,
            name: item.name || 'Plano desde galería',
            mediaId: item.mediaId
          };
          setSourceImage(loadedImg);
          originalSourceImageRef.current = loadedImg;
          uncleanedSourceImageRef.current = loadedImg;
          cleanedSourceImageRef.current = null;
          setIsTextCleaned(false);
          setIsPlanIsolated(false);
          setRenderedResult(null);
          setGenerationError(null);
          triggerPlanAnalysis(cleanBase64, finalMime);
          return;
        }
      } catch (err) {
        console.warn('Error al seleccionar de Flow Media:', err);
      }
    }

    // Fallback: abrir selector de archivos local
    fileInputRef.current?.click();
  };

  // Cargar muestra de demostración
  const handleLoadSample = (sampleUrl: string, sampleName: string) => {
    clearActiveCloudPlanContext();
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        const dataUrl = canvas.toDataURL('image/png');
        const { cleanBase64 } = cleanBase64Data(dataUrl);
        const rawImg = {
          base64: cleanBase64,
          mimeType: 'image/png',
          name: sampleName
        };
        originalSourceImageRef.current = rawImg;

        const loadedImg = {
          base64: cleanBase64,
          mimeType: 'image/png',
          name: sampleName
        };
        setSourceImage(loadedImg);
        uncleanedSourceImageRef.current = loadedImg;
        cleanedSourceImageRef.current = null;
        setIsTextCleaned(false);
        setIsPlanIsolated(false);
        setRenderedResult(null);
        setGenerationError(null);
        triggerPlanAnalysis(cleanBase64, 'image/png');
      }
    };
    img.src = sampleUrl;
  };

  // Añadir nueva estancia manualmente
  const handleAddMarker = (
    category: RoomCategory = 'salon_comedor',
    name?: string,
    area?: number,
    x: number = 50,
    y: number = 50
  ) => {
    // Si no se suministraron coordenadas y ya hay marcadores, distribuirlos ligeramente para no solaparse
    const existingCount = config.roomMarkers?.length || 0;
    const finalX = x !== 50 || y !== 50 ? x : Math.min(85, Math.max(15, 30 + ((existingCount * 12) % 50)));
    const finalY = x !== 50 || y !== 50 ? y : Math.min(85, Math.max(15, 30 + ((existingCount * 10) % 50)));

    const newMarker: RoomMarker = {
      id: `room_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      name: name || `Estancia ${existingCount + 1}`,
      category,
      x: finalX,
      y: finalY,
      notes: '',
      areaSqMeters: area
    };
    setConfig((prev) => ({
      ...prev,
      roomMarkers: [...(prev.roomMarkers || []), newMarker]
    }));
    setActiveMarkerId(newMarker.id);
    setPendingPinCoords(null);
  };

  // Manejo de Pines en el Canvas
  const handleCanvasClickToPositionMarker = (x: number, y: number) => {
    // Si no está activado el modo de pines o los marcadores están fijos, ignorar clics accidentales
    if (!isPinningMode) return;

    if (activeMarkerId) {
      // Si hay una estancia seleccionada, mover su círculo al punto pulsado
      setConfig((prev) => ({
        ...prev,
        roomMarkers: prev.roomMarkers.map((m) =>
          m.id === activeMarkerId ? { ...m, x, y } : m
        )
      }));
      setGenerationSuccessMessage('Número reubicado en el plano');
      setTimeout(() => setGenerationSuccessMessage(null), 1500);
      return;
    }

    // Si no hay estancia seleccionada, registrar la coordenada para la nueva estancia
    setPendingPinCoords({ x, y });
  };

  const handleUpdateMarker = (id: string, updates: Partial<RoomMarker>) => {
    setConfig((prev) => ({
      ...prev,
      roomMarkers: prev.roomMarkers.map((m) => (m.id === id ? { ...m, ...updates } : m))
    }));
  };

  const handleReorderMarkers = (newMarkers: RoomMarker[]) => {
    setConfig((prev) => ({
      ...prev,
      roomMarkers: newMarkers
    }));
  };

  const handleAutoSortMarkers = () => {
    setConfig((prev) => ({
      ...prev,
      roomMarkers: sortRoomMarkers(prev.roomMarkers || [])
    }));
  };

  const handleDeleteMarker = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      roomMarkers: prev.roomMarkers.filter((m) => m.id !== id)
    }));
    if (activeMarkerId === id) setActiveMarkerId(null);
  };

  // Manejo de Presets
  const handleApplyPreset = (preset: PresetConfig) => {
    setActivePresetId(preset.id);
    let nextCfg = applyStyleProfileToCurrentConfig(config, preset.config);
    if (preset.usedEngine && (!nextCfg.renderEngine || nextCfg.renderEngine === 'auto')) {
      nextCfg = { ...nextCfg, renderEngine: preset.usedEngine };
    }
    setConfig(nextCfg);

    if (preset.styleReferenceImage?.base64) {
      setActiveStyleReference({
        ...preset.styleReferenceImage,
        label: preset.name
      });
    } else {
      setActiveStyleReference(null);
    }

    try {
      localStorage.setItem('planos3d_default_config', JSON.stringify(stripLargeLogosForStorage(nextCfg)));
      localStorage.setItem('planos3d_active_preset_id', preset.id);
    } catch {}
  };

  const resolveActiveRenderEngine = (cfg: RenderConfig): RenderEngine | undefined => {
    if (renderedResult && lastRenderMetaRef.current?.base64 === renderedResult.base64) {
      return lastRenderMetaRef.current.engine;
    }
    const cloudUsed = (activeCloudRenderConfig as any)?.usedEngine as RenderEngine | undefined;
    if (cloudUsed && cloudUsed !== 'auto') return cloudUsed;
    const histMatch = renderedResult
      ? history.find((h) => h.base64 === renderedResult.base64 && h.usedEngine)
      : undefined;
    if (histMatch?.usedEngine) return histMatch.usedEngine as RenderEngine;
    if (cfg.renderEngine && cfg.renderEngine !== 'auto') return cfg.renderEngine;
    return undefined;
  };

  const handleSavePreset = async (name: string, newConfig: RenderConfig) => {
    const usedEngine = resolveActiveRenderEngine(newConfig);
    const sourceRef = renderedResult?.base64 ? renderedResult : activeStyleReference;
    const styleReferenceImage = sourceRef?.base64
      ? await createStyleReferenceThumbnail(sourceRef.base64, sourceRef.mimeType)
      : undefined;

    let calibratedConfig = newConfig;
    if (
      sourceRef?.base64 &&
      (!calibratedConfig.styleDnaPrompt ||
        calibratedConfig.styleDnaVersion !== STYLE_PROFILE_SCHEMA_VERSION ||
        Boolean(renderedResult?.base64))
    ) {
      setGenerationSuccessMessage(`Calibrando colores reales y materiales para guardar "${name}"...`);
      calibratedConfig = await calibrateStyleConfigFromRender(
        sourceRef.base64,
        sourceRef.mimeType,
        calibratedConfig
      );
    }

    const profileCfg = extractStyleProfileConfig({
      ...calibratedConfig,
      ...(usedEngine ? { renderEngine: usedEngine } : {})
    });

    const newPreset: PresetConfig = {
      id: `preset_custom_${Date.now()}`,
      name,
      createdAt: Date.now(),
      config: profileCfg,
      ...(styleReferenceImage ? { styleReferenceImage } : {}),
      ...(usedEngine ? { usedEngine } : {})
    };
    setPresets((prev) => [newPreset, ...prev.filter((p) => p.name !== name)]);
    setActivePresetId(newPreset.id);

    const appliedCfg = applyStyleProfileToCurrentConfig(config, profileCfg);
    setConfig(appliedCfg);
    if (styleReferenceImage) {
      setActiveStyleReference({ ...styleReferenceImage, label: name });
    }
    try {
      localStorage.setItem('planos3d_default_config', JSON.stringify(stripLargeLogosForStorage(appliedCfg)));
      localStorage.setItem('planos3d_active_preset_id', newPreset.id);
    } catch {}

    setGenerationSuccessMessage(
      profileCfg.styleDnaPrompt
        ? `Perfil "${name}" calibrado y guardado con colores reales y acabados exactos.`
        : `Perfil "${name}" guardado correctamente.`
    );
    setTimeout(() => setGenerationSuccessMessage(null), 4000);
  };

  const handleDeletePreset = (id: string) => {
    setPresets((prev) => prev.filter((p) => p.id !== id));
    if (activePresetId === id) {
      setActivePresetId(null);
      setActiveStyleReference(null);
      setConfig((prev) => {
        if (!prev.styleDnaPrompt) return prev;
        const cleaned = { ...prev };
        delete cleaned.styleDnaPrompt;
        return cleaned;
      });
    }
  };

  const handleImportPresetJson = async (importedData: any, filename?: string) => {
    try {
      let targetConfig: RenderConfig | null = null;
      let presetName = filename ? filename.replace(/\.json$/i, '').replace(/_/g, ' ') : 'Configuración Importada';
      let importedStyleRef: { base64: string; mimeType: string } | undefined;
      let importedEngine: RenderEngine | undefined;

      if (importedData && typeof importedData === 'object') {
        if (importedData.config && typeof importedData.config === 'object') {
          // Archivo exportado como PresetConfig
          targetConfig = importedData.config;
          if (importedData.name) presetName = importedData.name;
          if (importedData.styleReferenceImage?.base64) {
            importedStyleRef = importedData.styleReferenceImage;
          }
          if (importedData.usedEngine) {
            importedEngine = importedData.usedEngine;
          }
        } else if (
          importedData.cameraAngle ||
          importedData.interiorStyle ||
          importedData.flooringLiving ||
          importedData.kitchenCountertop ||
          importedData.windowFrames
        ) {
          // Archivo con estructura directa de RenderConfig
          targetConfig = importedData as RenderConfig;
          if ((importedData as any).usedEngine) {
            importedEngine = (importedData as any).usedEngine;
          }
        }
      }

      if (!targetConfig) {
        setGenerationError('El archivo JSON seleccionado no contiene una configuración o preset válido.');
        return;
      }

      const compactRef = importedStyleRef?.base64
        ? await createStyleReferenceThumbnail(importedStyleRef.base64, importedStyleRef.mimeType || 'image/jpeg')
        : undefined;

      let calibratedTarget = targetConfig;
      if (
        compactRef?.base64 &&
        (!calibratedTarget.styleDnaPrompt ||
          calibratedTarget.styleDnaVersion !== STYLE_PROFILE_SCHEMA_VERSION)
      ) {
        calibratedTarget = await calibrateStyleConfigFromRender(
          compactRef.base64,
          compactRef.mimeType,
          calibratedTarget
        );
      }

      const profileConfig = extractStyleProfileConfig({
        ...calibratedTarget,
        ...(importedEngine && (!calibratedTarget.renderEngine || calibratedTarget.renderEngine === 'auto')
          ? { renderEngine: importedEngine }
          : {})
      });
      const finalConfig = applyStyleProfileToCurrentConfig(config, profileConfig);

      const newPreset: PresetConfig = {
        id: `preset_import_${Date.now()}`,
        name: presetName,
        createdAt: Date.now(),
        config: profileConfig,
        ...(compactRef ? { styleReferenceImage: compactRef } : {}),
        ...(importedEngine ? { usedEngine: importedEngine } : {})
      };

      setPresets((prev) => [newPreset, ...prev.filter((p) => p.name !== newPreset.name)]);
      setActivePresetId(newPreset.id);
      setConfig(finalConfig);
      setActiveStyleReference(compactRef ? { ...compactRef, label: presetName } : null);

      // Fijar automáticamente en localStorage sin duplicar base64 pesados
      try {
        localStorage.setItem('planos3d_default_config', JSON.stringify(stripLargeLogosForStorage(finalConfig)));
        localStorage.setItem('planos3d_active_preset_id', newPreset.id);
      } catch {}

      setGenerationSuccessMessage(
        compactRef
          ? `Configuración "${presetName}" cargada con referencia visual exacta.`
          : `Configuración "${presetName}" cargada correctamente. Todos los renders se realizarán con estas características.`
      );
    } catch (err: any) {
      setGenerationError(`Error al procesar el archivo JSON: ${err?.message || 'Formato no válido'}`);
    }
  };

  const handleSetDefaultConfig = (cfgToDefault: RenderConfig) => {
    try {
      localStorage.setItem('planos3d_default_config', JSON.stringify(stripLargeLogosForStorage(cfgToDefault)));
      setGenerationSuccessMessage('Esta configuración ha quedado guardada como predeterminada: la aplicación se iniciará siempre con ella.');
    } catch (err: any) {
      console.warn('Error guardando en localStorage:', err);
    }
  };

  const handleCloneRenderStyle = async (clonedSource: RenderConfig) => {
    const usedEngine =
      ((clonedSource as any).usedEngine as RenderEngine | undefined) ||
      resolveActiveRenderEngine(clonedSource);
    const styleReferenceImage = renderedResult?.base64
      ? await createStyleReferenceThumbnail(renderedResult.base64, renderedResult.mimeType)
      : undefined;

    let calibratedClone = clonedSource;
    if (renderedResult?.base64) {
      setGenerationSuccessMessage('Midiendo colores reales de muros, suelos y acabados del render...');
      calibratedClone = await calibrateStyleConfigFromRender(
        renderedResult.base64,
        renderedResult.mimeType,
        clonedSource
      );
    }

    const cleanProfile = extractStyleProfileConfig({
      ...calibratedClone,
      ...(usedEngine ? { renderEngine: usedEngine } : {})
    });
    const nextConfig = applyStyleProfileToCurrentConfig(config, cleanProfile);

    const styleLabel =
      INTERIOR_STYLES.find((s) => s.id === nextConfig.interiorStyle)?.label ||
      nextConfig.interiorStyle;
    const calidadesTag = isLubensArroyoCalidades(nextConfig) ? 'Lubens Arroyo' : 'Libre';
    const presetName = `Clonado — ${styleLabel} (${calidadesTag})`;
    const newPreset: PresetConfig = {
      id: `preset_clone_${Date.now()}`,
      name: presetName,
      createdAt: Date.now(),
      config: cleanProfile,
      ...(styleReferenceImage ? { styleReferenceImage } : {}),
      ...(usedEngine ? { usedEngine } : {})
    };

    setPresets((prev) => [newPreset, ...prev.filter((p) => p.name !== presetName)]);
    setActivePresetId(newPreset.id);
    setConfig(nextConfig);
    if (activeCloudRenderConfig) {
      setActiveCloudRenderConfig(nextConfig);
    }
    setActiveStyleReference(styleReferenceImage ? { ...styleReferenceImage, label: presetName } : null);
    try {
      localStorage.setItem('planos3d_default_config', JSON.stringify(stripLargeLogosForStorage(nextConfig)));
      localStorage.setItem('planos3d_active_preset_id', newPreset.id);
    } catch {}

    setGenerationSuccessMessage(
      styleReferenceImage
        ? `Estilo "${styleLabel}" (${calidadesTag}) clonado con referencia visual exacta en Estilos guardados.`
        : `Estilo "${styleLabel}" (${calidadesTag}) clonado y guardado en Estilos guardados.`
    );
    setTimeout(() => setGenerationSuccessMessage(null), 4000);
  };

  // Generación con IA
  const handleGenerate = async () => {
    if (isGenerating || isGeneratingBusyRef.current) return;

    // Si la limpieza automática de texto o detección está ejecutándose, aguardar su promesa
    if (activePlanAnalysisPromiseRef.current) {
      setGenerationSuccessMessage('Finalizando eliminación de textos y estancias del plano...');
      try {
        await activePlanAnalysisPromiseRef.current;
      } catch (waitErr) {
        console.warn('Advertencia esperando finalización del análisis:', waitErr);
      }
      setGenerationSuccessMessage(null);
    }

    const currentImg = cleanedSourceImageRef.current || latestSourceImageRef.current || sourceImage;
    if (!currentImg) {
      setGenerationError('Por favor, selecciona o sube un plano 2D antes de generar la maqueta.');
      return;
    }

    isGeneratingBusyRef.current = true;
    setIsGenerating(true);
    setGenerationError(null);
    setGenerationSuccessMessage(null);

    const flowSdk = (window as any).Flow;

    try {
      // Calibrar colores reales y firma visual v3 si el perfil clonado/guardado aún usaba metadatos antiguos o sin calibrar
      let effectiveConfigForPrompt = config;
      if (activeStyleReference?.base64 && (!config.styleDnaPrompt || config.styleDnaVersion !== STYLE_PROFILE_SCHEMA_VERSION)) {
        const calibrated = await calibrateStyleConfigFromRender(
          activeStyleReference.base64,
          activeStyleReference.mimeType,
          config
        );
        if (calibrated !== config) {
          effectiveConfigForPrompt = applyStyleProfileToCurrentConfig(config, calibrated);
          setConfig(effectiveConfigForPrompt);
          if (activePresetId) {
            const calibratedProfile = extractStyleProfileConfig(calibrated);
            setPresets((prev) =>
              prev.map((p) =>
                p.id === activePresetId ? { ...p, config: calibratedProfile } : p
              )
            );
          }
        }
      }

      const effectivePromptBase =
        effectiveConfigForPrompt === config
          ? currentPrompt
          : buildArchitecturalPrompt(normalizeCalidadesModeConfig(effectiveConfigForPrompt));

      // 1. Si Flow SDK está disponible
      if (flowSdk && typeof flowSdk.generate?.image === 'function') {
        const refIds = currentImg.mediaId ? [currentImg.mediaId] : [];
        let genRes: any = null;

        try {
          genRes = await flowSdk.generate.image({
            prompt: effectivePromptBase,
            referenceImageMediaIds: refIds,
            aspectRatio: config.aspectRatio,
            modelDisplayName: '🍌 Nano Banana Pro'
          });
        } catch (modelErr) {
          console.warn('Fallback a Nano Banana 2.1:', modelErr);
          genRes = await flowSdk.generate.image({
            prompt: effectivePromptBase,
            referenceImageMediaIds: refIds,
            aspectRatio: config.aspectRatio,
            modelDisplayName: '🍌 Nano Banana 2.1'
          });
        }

        if (genRes && genRes.base64) {
          const { cleanBase64, mimeType } = cleanBase64Data(genRes.base64);
          const result = await normalizeRenderBackgroundToWhite(
            cleanBase64,
            genRes.mimeType || mimeType
          );
          setRenderedResult(result);
          setActiveCloudRenderConfig(null);

          const nextRenderVersion =
            history.length > 0
              ? Math.max(...history.map((h) => h.versionNumber || 0), history.length) + 1
              : 1;
          const snapshotConfig = normalizeCalidadesModeConfig({ ...effectiveConfigForPrompt });
          const historyItem: RenderHistoryItem = {
            id: `render_${Date.now()}`,
            mediaId: genRes.mediaId || '',
            base64: result.base64,
            mimeType: result.mimeType,
            prompt: effectivePromptBase,
            config: snapshotConfig,
            timestamp: Date.now(),
            versionNumber: nextRenderVersion,
            appliedInstruction: 'Render inicial'
          };
          setCurrentVersionNumber(nextRenderVersion);
          setHistory((prev) => [historyItem, ...prev].slice(0, 15));
          setGenerationSuccessMessage('¡Render 3D generado con éxito!');
          setIsGenerating(false);
          await persistRenderToCloud({
            base64: result.base64,
            mimeType: result.mimeType,
            renderConfig: snapshotConfig
          });
          return;
        }
      }

      // 2. Llamada vía proxy seguro a Gemini API
      const chosenEngine = config.renderEngine && config.renderEngine !== 'auto' ? config.renderEngine : null;
      const candidateModels = chosenEngine ? [chosenEngine] : DETERMINISTIC_RENDER_MODELS;

      let generatedImage: { base64: string; mimeType: string } | null = null;
      let usedEngineName = '';
      let lastErrorMessage = '';

      // Semilla efectiva: fijar semilla constante (42 por defecto) para consistencia absoluta de estilo entre planos
      const effectiveSeed = typeof config.seed === 'number' && config.seed > 0 ? config.seed : 42;

      // Generar prompt determinista sin variaciones aleatorias ni timestamps dinámicos
      const promptToSend = appendPromptVariation(effectivePromptBase, false);

      // Si el usuario configuró muebles interactivos, componer el plano guía amueblado para máxima fidelidad
      let referenceImgBase64 = currentImg.base64;
      let referenceImgMime = currentImg.mimeType || 'image/jpeg';
      if (furnitureItems && furnitureItems.length > 0 && currentImg.base64) {
        try {
          const { cleanBase64, mimeType } = cleanBase64Data(currentImg.base64);
          const rawDataUrl = `data:${mimeType || 'image/png'};base64,${cleanBase64}`;
          const composited = await compositePlanWithFurniture(rawDataUrl, furnitureItems);
          if (composited && composited.base64) {
            referenceImgBase64 = composited.base64;
            referenceImgMime = composited.mimeType;
          }
        } catch (compErr) {
          console.warn('Advertencia componiendo muebles sobre plano base:', compErr);
        }
      }

      const compressedInput = referenceImgBase64
        ? await downscaleImageForApi(referenceImgBase64, referenceImgMime, 1800, 'image/png')
        : null;

      for (const model of candidateModels) {
        try {
          // Enviar ÚNICAMENTE la imagen del plano destino para impedir que otra vivienda contamine su geometría
          const parts: any[] = [];

          if (compressedInput) {
            parts.push({
              inlineData: {
                mimeType: compressedInput.mimeType,
                data: compressedInput.base64
              }
            });
          }

          parts.push({ text: promptToSend });

          const generationConfig: {
            temperature: number;
            seed?: number;
            responseModalities?: string[];
            imageConfig?: { aspectRatio?: string; imageSize?: string };
          } = {
            temperature: typeof config.generationTemperature === 'number' ? config.generationTemperature : 0.02,
            seed: effectiveSeed,
            responseModalities: ['TEXT', 'IMAGE'],
            imageConfig: {
              aspectRatio: config.aspectRatio || '16:9',
              imageSize: '2K'
            }
          };

          const response = await callGeminiGenerateContent({
            model,
            payload: {
              systemInstruction: {
                parts: [{ text: ARCHITECTURAL_SYSTEM_INSTRUCTION }]
              },
              contents: [{ parts }],
              generationConfig
            },
            timeoutMs: 58_000,
            maxRetries: 3
          });

          if (!response.ok) {
            const errText = await response.text();
            console.warn(`Modelo ${model} no disponible (${response.status}):`, errText);
            lastErrorMessage = `API error ${response.status}: ${errText}`;
            continue;
          }

          const data = await response.json();
          const imagePart = data.candidates?.[0]?.content?.parts?.find(
            (p: any) => p.inlineData && p.inlineData.data
          );

          if (imagePart?.inlineData?.data) {
            const { cleanBase64, mimeType } = cleanBase64Data(imagePart.inlineData.data);
            generatedImage = {
              base64: cleanBase64,
              mimeType: imagePart.inlineData.mimeType || mimeType || 'image/jpeg'
            };
            usedEngineName = model;
            break;
          }
        } catch (modelErr: any) {
          console.warn(`Error llamando a ${model}:`, modelErr);
          lastErrorMessage = modelErr?.message || 'Error de conexión con Gemini';
        }
      }

      if (generatedImage) {
        const finalRender = await normalizeRenderBackgroundToWhite(
          generatedImage.base64,
          generatedImage.mimeType
        );
        setRenderedResult(finalRender);
        setActiveCloudRenderConfig(null);
        lastRenderMetaRef.current = {
          base64: finalRender.base64,
          engine: usedEngineName as RenderEngine,
          seed: effectiveSeed
        };

        const nextRenderVersion =
          history.length > 0
            ? Math.max(...history.map((h) => h.versionNumber || 0), history.length) + 1
            : 1;
        const snapshotConfig = normalizeCalidadesModeConfig({ ...config, seed: effectiveSeed });
        const historyItem: RenderHistoryItem = {
          id: `render_${Date.now()}`,
          mediaId: 'gemini_image',
          base64: finalRender.base64,
          mimeType: finalRender.mimeType,
          prompt: currentPrompt,
          config: snapshotConfig,
          timestamp: Date.now(),
          versionNumber: nextRenderVersion,
          appliedInstruction: 'Render inicial',
          usedEngine: usedEngineName,
          seed: effectiveSeed
        };
        if (config.seed !== effectiveSeed) {
          setConfig((prev) => ({ ...prev, seed: effectiveSeed }));
        }
        setCurrentVersionNumber(nextRenderVersion);
        setHistory((prev) => [historyItem, ...prev].slice(0, 15));
        setGenerationSuccessMessage(
          `¡Render completado con éxito! (Motor: ${usedEngineName.replace('gemini-', '')} | Semilla: #${effectiveSeed})`
        );
        setIsGenerating(false);
        await persistRenderToCloud({
          base64: finalRender.base64,
          mimeType: finalRender.mimeType,
          renderConfig: snapshotConfig,
          usedEngine: usedEngineName,
          seed: effectiveSeed
        });
        return;
      }

      throw new Error(
        lastErrorMessage ||
          'El modelo generativo no devolvió una imagen válida. Verifica tu conexión.'
      );
    } catch (err: any) {
      console.error('Error al generar render:', err);
      setGenerationError(err?.message || 'Error durante la generación de la imagen.');
    } finally {
      isGeneratingBusyRef.current = false;
      setIsGenerating(false);
    }
  };

  // 4.1 Corrección puntual con IA (Image-to-Image sobre el render actual preservando el resto con máscara binaria)
  const handleApplyTargetedCorrection = async (
    instruction: string,
    defectMark?: DefectMark | null,
    maskBase64?: string | null
  ) => {
    if (isGenerating || isGeneratingBusyRef.current) return;
    if (!instruction.trim()) return;

    if (!sourceImage && !renderedResult) {
      setGenerationError('Carga un plano o genera un render inicial antes de aplicar correcciones.');
      return;
    }

    isGeneratingBusyRef.current = true;
    setIsGenerating(true);
    setGenerationError(null);
    setGenerationSuccessMessage(null);

    // 1. Detección automática de estancia para sincronizar metadatos
    let effectiveMaskBase64 = maskBase64;
    if (!effectiveMaskBase64 && (defectMark || paintedStrokes.length > 0)) {
      const baseImg = renderedResult || sourceImage;
      if (baseImg?.base64) {
        try {
          effectiveMaskBase64 = await generateBinaryMaskFromDefect(
            baseImg.base64,
            defectMark,
            paintedStrokes.map((s) => ({ id: s.id, points: s.points }))
          );
        } catch (maskErr) {
          console.warn("Error generando máscara binaria:", maskErr);
        }
      }
    }

    const detection = parseTargetedRoomFromText(instruction, config.roomMarkers || []);
    let updatedMarkers = config.roomMarkers || [];
    if (detection.matchedMarker && typeof detection.roomIndex === 'number') {
      const targetMarker = detection.matchedMarker;
      updatedMarkers = updatedMarkers.map((m) =>
        m.id === targetMarker.id
          ? {
              ...m,
              notes: m.notes ? `${m.notes}, ${detection.cleanNotes}` : detection.cleanNotes
            }
          : m
      );
      setConfig((prev) => ({
        ...prev,
        roomMarkers: updatedMarkers
      }));
    }

    const targetedPrompt = buildTargetedCorrectionPrompt(
      normalizeCalidadesModeConfig(config),
      instruction,
      detection.matchedMarker,
      detection.roomIndex,
      defectMark,
      !!effectiveMaskBase64
    );


    const nextVersion =
      history.length > 0
        ? Math.max(...history.map((h) => h.versionNumber || 0), history.length) + 1
        : 2;

    try {
      // 2. Si Flow SDK está disponible
      const flowSdk = (window as any).Flow;
      if (flowSdk && typeof flowSdk.generate?.image === 'function') {
        const latestMediaId = (history.length > 0 && history[0].mediaId) ? history[0].mediaId : sourceImage?.mediaId;
        const refIds = latestMediaId ? [latestMediaId] : [];
        let genRes: any = null;
        try {
          genRes = await flowSdk.generate.image({
            prompt: targetedPrompt,
            referenceImageMediaIds: refIds,
            aspectRatio: config.aspectRatio,
            modelDisplayName: '🍌 Nano Banana Pro'
          });
        } catch (modelErr) {
          genRes = await flowSdk.generate.image({
            prompt: targetedPrompt,
            referenceImageMediaIds: refIds,
            aspectRatio: config.aspectRatio,
            modelDisplayName: '🍌 Nano Banana 2.1'
          });
        }

        if (genRes && genRes.base64) {
          const { cleanBase64, mimeType } = cleanBase64Data(genRes.base64);
          const result = await normalizeRenderBackgroundToWhite(
            cleanBase64,
            genRes.mimeType || mimeType
          );
          setRenderedResult(result);
          setActiveCloudRenderConfig(null);
          setCurrentVersionNumber(nextVersion);

          const historyItem: RenderHistoryItem = {
            id: `render_${Date.now()}`,
            mediaId: genRes.mediaId || '',
            base64: result.base64,
            mimeType: result.mimeType,
            prompt: targetedPrompt,
            config: normalizeCalidadesModeConfig({ ...config, roomMarkers: updatedMarkers }),
            timestamp: Date.now(),
            versionNumber: nextVersion,
            appliedInstruction: instruction,
            defectMark: defectMark || null
          };
          setHistory((prev) => [historyItem, ...prev].slice(0, 15));
          setGenerationSuccessMessage(`¡Corrección aplicada con éxito! (Versión v${nextVersion})`);
          setIsGenerating(false);
          await persistRenderToCloud({
            base64: result.base64,
            mimeType: result.mimeType,
            renderConfig: historyItem.config
          });
          return;
        }
      }

      // 3. Llamada vía proxy seguro a Gemini API con Image-to-Image (Render actual como base principal)
      const chosenEngine = config.renderEngine && config.renderEngine !== 'auto' ? config.renderEngine : null;
      const candidateModels = chosenEngine
        ? [chosenEngine]
        : ['gemini-3-pro-image', 'gemini-3.1-flash-image', 'gemini-2.5-flash-image'];

      // Imagen base: priorizar el render actual (Image-to-Image) para preservar contexto arquitectónico
      const baseImgToRefine = renderedResult || sourceImage;
      const parts: any[] = [];

      if (baseImgToRefine && baseImgToRefine.base64) {
        const compressedBase = await downscaleImageForApi(
          baseImgToRefine.base64,
          baseImgToRefine.mimeType || 'image/jpeg',
          1800,
          'image/png'
        );
        parts.push({
          inlineData: {
            mimeType: compressedBase.mimeType,
            data: compressedBase.base64
          }
        });
      }

      // Máscara binaria blanco/negro para inpainting quirúrgico
      if (effectiveMaskBase64) {
        const compressedMask = await downscaleImageForApi(
          effectiveMaskBase64,
          'image/png',
          1800,
          'image/png'
        );
        parts.push({
          inlineData: {
            mimeType: 'image/png',
            data: compressedMask.base64
          }
        });
      }

      const effectiveSeed = typeof config.seed === 'number' && config.seed > 0 ? config.seed : 42;
      const promptToSend = appendPromptVariation(targetedPrompt, false);
      parts.push({ text: promptToSend });

      let generatedImage: { base64: string; mimeType: string } | null = null;
      let usedEngineName = '';
      let lastErrorMessage = '';

      for (const model of candidateModels) {
        try {
          const generationConfig: {
            temperature: number;
            seed?: number;
            responseModalities?: string[];
            imageConfig?: { aspectRatio?: string; imageSize?: string };
          } = {
            temperature: typeof config.generationTemperature === 'number' ? config.generationTemperature : 0.02,
            seed: effectiveSeed,
            responseModalities: ['TEXT', 'IMAGE'],
            imageConfig: {
              aspectRatio: config.aspectRatio || '16:9',
              imageSize: '2K'
            }
          };
          const response = await callGeminiGenerateContent({
            model,
            payload: {
              systemInstruction: {
                parts: [{
                  text: ARCHITECTURAL_SYSTEM_INSTRUCTION
                }]
              },
              contents: [{ parts }],
              generationConfig
            },
            timeoutMs: 58_000,
            maxRetries: 3
          });


          if (!response.ok) {
            const errText = await response.text();
            console.warn(`Modelo ${model} no disponible (${response.status}):`, errText);
            lastErrorMessage = `API error ${response.status}: ${errText}`;
            continue;
          }

          const data = await response.json();
          const imagePart = data.candidates?.[0]?.content?.parts?.find(
            (p: any) => p.inlineData && p.inlineData.data
          );

          if (imagePart?.inlineData?.data) {
            const { cleanBase64, mimeType } = cleanBase64Data(imagePart.inlineData.data);
            generatedImage = {
              base64: cleanBase64,
              mimeType: imagePart.inlineData.mimeType || mimeType || 'image/jpeg'
            };
            usedEngineName = model;
            break;
          }
        } catch (modelErr: any) {
          console.warn(`Error llamando a ${model}:`, modelErr);
          lastErrorMessage = modelErr?.message || 'Error de conexión con Gemini';
        }
      }

      if (generatedImage) {
        const finalRender = await normalizeRenderBackgroundToWhite(
          generatedImage.base64,
          generatedImage.mimeType
        );
        setRenderedResult(finalRender);
        setActiveCloudRenderConfig(null);
        lastRenderMetaRef.current = {
          base64: finalRender.base64,
          engine: usedEngineName as RenderEngine,
          seed: effectiveSeed
        };
        setCurrentVersionNumber(nextVersion);

        const historyItem: RenderHistoryItem = {
          id: `render_${Date.now()}`,
          mediaId: 'gemini_correction',
          base64: finalRender.base64,
          mimeType: finalRender.mimeType,
          prompt: targetedPrompt,
          config: normalizeCalidadesModeConfig({ ...config, roomMarkers: updatedMarkers }),
          timestamp: Date.now(),
          versionNumber: nextVersion,
          appliedInstruction: instruction,
          usedEngine: usedEngineName,
          seed: effectiveSeed,
          defectMark: defectMark || null
        };
        setHistory((prev) => [historyItem, ...prev].slice(0, 15));
        setGenerationSuccessMessage(
          `¡Corrección aplicada con éxito en v${nextVersion}! (Motor: ${usedEngineName.replace('gemini-', '')})`
        );
        setIsGenerating(false);
        await persistRenderToCloud({
          base64: finalRender.base64,
          mimeType: finalRender.mimeType,
          renderConfig: historyItem.config,
          usedEngine: usedEngineName,
          seed: effectiveSeed
        });
        return;
      }

      throw new Error(
        lastErrorMessage || 'El modelo generativo no devolvió una imagen válida tras la corrección.'
      );
    } catch (err: any) {
      console.error('Error al aplicar corrección puntual:', err);
      setGenerationError(err?.message || 'Error durante la corrección del render.');
    } finally {
      isGeneratingBusyRef.current = false;
      setIsGenerating(false);
    }
  };

  // Generar render interior 3D a pie de estancia (en primera persona)
  const handleGenerateRoomInterior = async (marker: RoomMarker, roomIndex: number) => {
    const currentImg = latestSourceImageRef.current || sourceImage;
    if (!currentImg || !currentImg.base64) {
      setGenerationError('Carga primero un plano arquitectónico para generar perspectivas interiores.');
      return;
    }

    setIsGeneratingInterior(true);
    setGeneratingRoomId(marker.id);
    setGenerationError(null);

    try {
      // 1. Superponer visualmente el punto de vista (círculo rojo con número) en el plano
      const markedPlan = await createFloorPlanWithViewpointMarker(
        currentImg.base64,
        currentImg.mimeType || 'image/png',
        marker.x,
        marker.y,
        roomIndex
      );
      const compressedMarkedPlan = await downscaleImageForApi(
        markedPlan.base64,
        markedPlan.mimeType,
        1600,
        'image/jpeg',
        0.9
      );

      // 2. Construir prompt arquitectónico en primera persona
      const interiorPrompt = buildFirstPersonInteriorPrompt(normalizeCalidadesModeConfig(config), marker, roomIndex);

      // 3. Motores de imagen Gemini candidatos
      const chosenEngine = config.renderEngine && config.renderEngine !== 'auto' ? config.renderEngine : null;
      const candidateModels = chosenEngine
        ? [chosenEngine]
        : ['gemini-3-pro-image', 'gemini-3.1-flash-image', 'gemini-2.5-flash-image'];

      let generatedInterior: { base64: string; mimeType: string } | null = null;
      let usedEngineName = '';
      let lastErrorMessage = '';

      for (const model of candidateModels) {
        try {
          const effectiveSeed = typeof config.seed === 'number' && config.seed > 0 ? config.seed : 42;
          const promptToSend = appendPromptVariation(interiorPrompt, false);
          const parts: any[] = [
            {
              inlineData: {
                mimeType: compressedMarkedPlan.mimeType,
                data: compressedMarkedPlan.base64
              }
            },
            { text: promptToSend }
          ];

          const generationConfig: { temperature: number; seed?: number } = {
            temperature: typeof config.generationTemperature === 'number' ? config.generationTemperature : 0.2,
            seed: effectiveSeed
          };

          const response = await callGeminiGenerateContent({
            model,
            payload: {
              systemInstruction: {
                parts: [{
                  text: 'You are an elite architectural interior photographer and 3D visualizer. Render photorealistic eye-level indoor photographs from the viewpoint specified on the floor plan. Never print or render text, titles, or watermarks.'
                }]
              },
              contents: [{ parts }],
              generationConfig
            },
            timeoutMs: 58_000,
            maxRetries: 3
          });


          if (!response.ok) {
            const errText = await response.text();
            lastErrorMessage = `API error ${response.status}: ${errText}`;
            continue;
          }

          const data = await response.json();
          const imagePart = data.candidates?.[0]?.content?.parts?.find(
            (p: any) => p.inlineData && p.inlineData.data
          );

          if (imagePart?.inlineData?.data) {
            const { cleanBase64, mimeType } = cleanBase64Data(imagePart.inlineData.data);
            generatedInterior = {
              base64: cleanBase64,
              mimeType: imagePart.inlineData.mimeType || mimeType || 'image/jpeg'
            };
            usedEngineName = model;
            break;
          }
        } catch (modelErr: any) {
          lastErrorMessage = modelErr?.message || 'Error de conexión con Gemini';
        }
      }

      if (generatedInterior) {
        const newScene: InteriorScene = {
          id: `interior_${Date.now()}`,
          roomId: marker.id,
          roomName: marker.name,
          roomCategory: marker.category,
          roomIndex,
          base64: generatedInterior.base64,
          mimeType: generatedInterior.mimeType,
          prompt: interiorPrompt,
          timestamp: Date.now(),
          engineUsed: usedEngineName
        };

        setInteriorScenes((prev) => [newScene, ...prev.filter((s) => s.roomId !== marker.id)]);
        setActiveInteriorScene(newScene);
        setIsInteriorModalOpen(true);
        setGenerationSuccessMessage(`¡Vista interior de ${marker.name} generada con éxito!`);
      } else {
        throw new Error(lastErrorMessage || 'No se pudo generar la perspectiva interior.');
      }
    } catch (err: any) {
      console.error('Error generando vista interior:', err);
      setGenerationError(err?.message || 'Error al generar la perspectiva interior.');
    } finally {
      setIsGeneratingInterior(false);
      setGeneratingRoomId(null);
    }
  };

  const handleRegenerateInteriorScene = (roomId: string) => {
    const marker = config.roomMarkers.find((m) => m.id === roomId);
    if (marker) {
      const idx = config.roomMarkers.findIndex((m) => m.id === roomId);
      handleGenerateRoomInterior(marker, idx >= 0 ? idx : 0);
    }
  };

  // Restaurar versión específica del historial
  const handleRestoreVersion = (item: RenderHistoryItem) => {
    setActiveCloudRenderConfig(null);
    setRenderedResult({
      base64: item.base64,
      mimeType: item.mimeType
    });
    if (item.versionNumber) {
      setCurrentVersionNumber(item.versionNumber);
    }
    if (item.config) {
      setConfig(item.config);
    }
    setGenerationSuccessMessage(`Restaurada la versión v${item.versionNumber || 'seleccionada'}`);
  };

  // Deshacer al render inmediatamente anterior
  const handleUndo = () => {
    if (history.length > 1) {
      const prevItem = history[1]; // el segundo elemento en la lista ordenada es el anterior
      handleRestoreVersion(prevItem);
    }
  };

  // Descarga directa
  const handleDownloadRender = async () => {
    if (!renderedResult) return;
    setDownloadStatus('downloading');
    const success = await safeDownloadFile({
      base64: renderedResult.base64,
      mimeType: renderedResult.mimeType,
      filename: `${projectTitle.toLowerCase().replace(/\s+/g, '_')}_3d_${config.cameraAngle}.png`
    });
    setDownloadStatus(success ? 'done' : 'idle');
    setTimeout(() => setDownloadStatus('idle'), 2500);
  };

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#f4f5f7] text-slate-900 flex flex-col font-sans select-none">
            {/* Modal de Autenticación si no está iniciada la sesión */}
      {!isAuthenticated && isSupabaseConfigured && (
        <AuthModal onSuccess={() => setIsAuthenticated(true)} />
      )}

      {/* Input oculto para subida local */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,application/pdf,.pdf"
        onChange={handleLocalFileSelect}
        className="hidden"
      />

      {/* 1. Header Superior Minimalista Estilo Claude */}
      <header className="h-14 bg-white border-b border-slate-200/90 px-4 flex items-center justify-between shrink-0 z-30 shadow-2xs">
        {/* Izquierda: Icono App + Migas de pan Proyecto / Portal */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shadow-xs">
              <span className="material-symbols-outlined text-[20px]">view_in_ar</span>
            </div>
            <span
              className="text-[10px] font-extrabold tracking-wide px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200/80 shadow-2xs select-none"
              title="Versión actual de la aplicación"
            >
              v{typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.2.0'}
            </span>
          </div>

          <div className="flex items-center gap-2 text-sm">
            <input
              type="text"
              value={projectTitle}
              onChange={(e) => setProjectTitle(e.target.value)}
              className="font-bold text-slate-800 bg-transparent hover:bg-slate-100 focus:bg-white rounded px-1.5 py-0.5 border border-transparent hover:border-slate-200 focus:border-blue-500 focus:outline-none transition-all max-w-[220px] sm:max-w-[280px] truncate"
              title="Haz clic para renombrar la promoción"
            />
            <span className="text-slate-400">/</span>
            <button
              onClick={() => setIsGalleryOpen(true)}
              className="flex items-center gap-1 font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded px-1.5 py-0.5 transition cursor-pointer"
              title="Seleccionar promoción o cambiar vivienda"
            >
              <span>{config.unitIdentifier === 'EDIFICIO NIRA - 1º A' || !config.unitIdentifier ? 'SELECCIONAR PROMOCION' : config.unitIdentifier}</span>
              <span className="material-symbols-outlined text-[16px] text-slate-400">expand_more</span>
            </button>
          </div>
        </div>

        {/* Derecha: Estado IA + Deshacer + Galería + Botón Amueblar */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Badge Estado Servidor IA */}
          <div className="hidden md:flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>Gemini vía servidor</span>
          </div>

          {/* Botones de acción rápidos */}
          <div className="flex items-center gap-1 text-slate-500">
            <button
              onClick={handleUndo}
              disabled={history.length <= 1}
              className="p-1.5 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition disabled:opacity-30 cursor-pointer"
              title="Deshacer cambio (Ctrl+Z)"
            >
              <span className="material-symbols-outlined text-[20px]">undo</span>
            </button>
            <button
              onClick={() => {}}
              disabled={true}
              className="p-1.5 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition disabled:opacity-30 cursor-pointer"
              title="Rehacer"
            >
              <span className="material-symbols-outlined text-[20px]">redo</span>
            </button>
            <button
              onClick={() => setIsGalleryOpen(true)}
              className="p-1.5 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition cursor-pointer"
              title="Galería de planos de la promoción"
            >
              <span className="material-symbols-outlined text-[20px]">folder_open</span>
            </button>
            <button
              onClick={() => setIsBatchUploadOpen(true)}
              className="p-1.5 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition cursor-pointer"
              title="Subida masiva de planos"
            >
              <span className="material-symbols-outlined text-[20px]">cloud_upload</span>
            </button>
            <button
              onClick={() => setIsExportOpen(true)}
              disabled={!renderedResult && !sourceImage}
              className="p-1.5 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition disabled:opacity-30 cursor-pointer"
              title="Guardar / Exportar imagen o ficha comercial"
            >
              <span className="material-symbols-outlined text-[20px]">download</span>
            </button>
          </div>

          {/* Botón Guardar Estancias en la nube (Promoción) */}
          {activePlanId && (config.roomMarkers?.length || 0) > 0 && (
            <button
              onClick={handleSaveRoomsToCloud}
              disabled={isSavingToCloud}
              className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-xs transition flex items-center gap-1.5 cursor-pointer"
              title="Guardar estancias y superficies en Supabase"
            >
              <span className="material-symbols-outlined text-[17px]">
                {isSavingToCloud ? 'sync' : 'bookmark_added'}
              </span>
              <span>Guardar Estancias</span>
            </button>
          )}

          {/* Selector de versiones amuebladas guardadas + botón borrar y gestor */}
          {activePlanRenders.length >= 1 && (
            <div className="flex items-center gap-1 bg-amber-50 border border-amber-200/80 rounded-xl px-2 py-1 text-xs">
              <span className="material-symbols-outlined text-[16px] text-amber-700">photo_library</span>
              <span className="font-semibold text-amber-900 hidden sm:inline">Renders:</span>
              <select
                value={selectedSavedRenderUrl || activePlanRenders[0]?.url || ''}
                onChange={(e) => handleSelectSavedRender(e.target.value)}
                className="bg-transparent text-amber-900 font-bold text-xs focus:outline-none cursor-pointer"
              >
                {activePlanRenders.map((r, idx) => (
                  <option key={r.id || idx} value={r.url}>
                    Versión {activePlanRenders.length - idx} {r.style ? `(${r.style})` : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setIsSavedRendersModalOpen(true)}
                className="ml-0.5 px-1.5 py-0.5 rounded-lg text-amber-800 hover:text-amber-950 hover:bg-amber-200/70 transition cursor-pointer flex items-center gap-1 font-semibold"
                title="Ver miniaturas y gestionar versiones guardadas"
              >
                <span className="material-symbols-outlined text-[14px]">grid_view</span>
                <span className="hidden md:inline">Gestionar</span>
              </button>
              <button
                type="button"
                onClick={handleDeleteActiveSavedRender}
                disabled={isDeletingSavedRender}
                className="p-0.5 rounded text-amber-700 hover:text-rose-600 hover:bg-rose-100/80 transition cursor-pointer disabled:opacity-40"
                title="Eliminar esta versión guardada de la nube"
              >
                <span className="material-symbols-outlined text-[15px] block">
                  {isDeletingSavedRender ? 'progress_activity' : 'delete'}
                </span>
              </button>
            </div>
          )}

          {/* Botón Guardar en la nube (Promoción) */}
          {renderedResult && activePlanId && (
            <button
              onClick={handleSaveRenderToCloud}
              disabled={isSavingToCloud}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-xs transition flex items-center gap-1.5 cursor-pointer"
              title="Guardar plano amueblado en Supabase para recuperarlo cuando quieras"
            >
              <span className="material-symbols-outlined text-[17px]">
                {isSavingToCloud ? 'sync' : 'cloud_done'}
              </span>
              <span>{isSavingToCloud ? 'Guardando...' : 'Guardar Amueblado'}</span>
            </button>
          )}

                              {/* Usuario / Cerrar Sesión */}
          {isAuthenticated && currentUserEmail && (
            <div className="hidden lg:flex items-center gap-2 pl-2 border-l border-slate-200">
              <span className="text-xs text-slate-500 font-medium max-w-[140px] truncate" title={currentUserEmail}>
                {currentUserEmail}
              </span>
              <button
                onClick={handleLogout}
                className="p-1.5 hover:text-red-600 hover:bg-red-50 rounded-lg text-slate-400 transition cursor-pointer"
                title="Cerrar sesión"
              >
                <span className="material-symbols-outlined text-[18px]">logout</span>
              </button>
            </div>
          )}

          {/* Botón Primario: Amueblar */}
          <button
            onClick={handleGenerate}
            disabled={isGenerating || !sourceImage}
            className="px-4 py-2 bg-[#254b8c] hover:bg-[#1d3d75] disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-sm transition flex items-center gap-1.5 cursor-pointer active:scale-95"
          >
            <span className="material-symbols-outlined text-[17px]">
              {isGenerating ? 'sync' : 'auto_awesome'}
            </span>
            <span>{isGenerating ? 'Generando...' : 'Amueblar'}</span>
          </button>
        </div>
      </header>

      {/* 2. Cuerpo Principal: LeftRail + Sub-panel Contextual + ClaudeCanvas */}
      <div className="flex-1 flex overflow-hidden w-full h-[calc(100vh-56px)]">
        {/* Rail Vertical Izquierdo de Iconos */}
        <LeftRail
          activeTab={activeSidebarTab}
          onSelectTab={(tab) => {
            setActiveSidebarTab(tab);
            if (tab === 'plano') setCanvasViewMode('plano');
            else if ((tab === 'amueblar' || tab === 'amueblados') && renderedResult) setCanvasViewMode('amueblado');
            else if (tab === 'ficha') setCanvasViewMode('ficha');
          }}
          roomCount={config.roomMarkers?.length || 0}
          changesCount={history.length}
          furnishedCount={totalFurnishedCount}
        />

        {/* Panel Contextual Secundario */}
        <aside className="w-[360px] xl:w-[390px] 2xl:w-[410px] shrink-0 bg-white border-r border-slate-200 h-full overflow-hidden flex flex-col z-10 shadow-xs">
          {activeSidebarTab === 'amueblados' && (
            <TabAmueblados
              activePlanId={activePlanId}
              activePromotionId={activePromotionId}
              refreshTrigger={cloudRefreshTrigger}
              onRenderDeleted={(deletedId) => handleCloudRendersCleared([deletedId])}
              onSelectPlan={async (plan, promoName) => {
                const seq = ++planSelectionSeqRef.current;
                try {
                  const file = await fetchPlanFileAsObject(plan);
                  if (planSelectionSeqRef.current !== seq) return;
                  await handleSelectPlanFromSupabase(file, plan, promoName, seq);
                } catch (err: any) {
                  if (planSelectionSeqRef.current !== seq) return;
                  console.error('Error al cargar plano amueblado:', err);
                  setGenerationError(`No se pudo cargar el plano: ${err?.message || 'Error desconocido'}`);
                }
              }}
              onOpenGallery={() => setIsGalleryOpen(true)}
            />
          )}
          {activeSidebarTab === 'plano' && (
            <TabPlano
              sourceImage={sourceImage}
              onUploadFile={() => fileInputRef.current?.click()}
              onClearPlan={() => {
                clearActiveCloudPlanContext();
                setSourceImage(null);
                originalSourceImageRef.current = null;
                uncleanedSourceImageRef.current = null;
                cleanedSourceImageRef.current = null;
                setIsTextCleaned(false);
                setIsPlanIsolated(false);
                detectedBlueprintBoxRef.current = null;
                setRenderedResult(null);
              }}
              onDetectWithAI={handleDetectRooms}
              isDetectingWithAI={isAnalyzingPlan}
              isPlanIsolated={isPlanIsolated}
              onToggleIsolatePlan={handleToggleIsolatePlan}
              isTextCleaned={isTextCleaned}
              onToggleCleanText={handleToggleCleanText}
              removeOriginalFurniture={removeOriginalFurniture}
              onToggleRemoveOriginalFurniture={(val) => {
                setRemoveOriginalFurniture(val);
                setConfig((prev) => ({ ...prev, removeOriginalFurniture: val }));
              }}
              isEraserMode={isEraserMode}
              onToggleEraserMode={() => setIsEraserMode(!isEraserMode)}
              detectedTextCount={3}
              imageDimensions={imageDimensions}
              onLoadSample={handleLoadSample}
            />
          )}

          {activeSidebarTab === 'estancias' && (
            <TabEstancias
              markers={config.roomMarkers || []}
              onAddMarker={handleAddMarker}
              onUpdateMarker={handleUpdateMarker}
              onDeleteMarker={handleDeleteMarker}
              onClearMarkers={() => setConfig((prev) => ({ ...prev, roomMarkers: [] }))}
              onReorderMarkers={handleReorderMarkers}
              onAutoSortMarkers={handleAutoSortMarkers}
              activeMarkerId={activeMarkerId}
              onSelectMarker={setActiveMarkerId}
              isPinningMode={isPinningMode}
              onTogglePinningMode={() => setIsPinningMode(!isPinningMode)}
              customTotalUsefulArea={config.customTotalUsefulArea}
              onChangeCustomTotalUsefulArea={(val) =>
                setConfig((prev) => ({ ...prev, customTotalUsefulArea: val }))
              }
              pendingPinCoords={pendingPinCoords}
              onSetPendingPinCoords={setPendingPinCoords}
              onSaveToCloud={activePlanId ? handleSaveRoomsToCloud : undefined}
              isSavingToCloud={isSavingToCloud}
            />
          )}

          {activeSidebarTab === 'estilo' && (
            <TabEstilo
              config={config}
              onChangeConfig={setConfig}
              presets={presets}
              activePresetId={activePresetId}
              activeStyleReference={activeStyleReference}
              onClearStyleReference={() => {
                setActiveStyleReference(null);
                setConfig((prev) => {
                  if (!prev.styleDnaPrompt) return prev;
                  const cleaned = { ...prev };
                  delete cleaned.styleDnaPrompt;
                  return cleaned;
                });
              }}
              onApplyPreset={handleApplyPreset}
              onSavePreset={(name) => handleSavePreset(name, config)}
              onDeletePreset={handleDeletePreset}
              onImportPresetJson={handleImportPresetJson}
              onExportCurrentJson={async () => {
                const usedEngine = resolveActiveRenderEngine(config);
                const sourceRef = renderedResult?.base64 ? renderedResult : activeStyleReference;
                const styleReferenceImage = sourceRef?.base64
                  ? await createStyleReferenceThumbnail(sourceRef.base64, sourceRef.mimeType)
                  : undefined;
                let exportSourceConfig = config;
                if (
                  sourceRef?.base64 &&
                  (!exportSourceConfig.styleDnaPrompt ||
                    exportSourceConfig.styleDnaVersion !== STYLE_PROFILE_SCHEMA_VERSION)
                ) {
                  exportSourceConfig = await calibrateStyleConfigFromRender(
                    sourceRef.base64,
                    sourceRef.mimeType,
                    exportSourceConfig
                  );
                }
                const profileCfg = extractStyleProfileConfig({
                  ...exportSourceConfig,
                  ...(usedEngine ? { renderEngine: usedEngine } : {})
                });
                const exportPayload = {
                  name: config.interiorStyle || 'Estilo',
                  config: profileCfg,
                  ...(styleReferenceImage ? { styleReferenceImage } : {}),
                  ...(usedEngine ? { usedEngine } : {})
                };
                downloadJsonConfig(exportPayload, `${(config.interiorStyle || 'estilo').toLowerCase()}_config.json`);
                setGenerationSuccessMessage('Perfil de estilo descargado en .json');
                setTimeout(() => setGenerationSuccessMessage(null), 3000);
              }}
              onApplyChangesInstant={() => {
                setGenerationSuccessMessage('Estilo de renderizado actualizado');
                setTimeout(() => setGenerationSuccessMessage(null), 3000);
              }}
            />
          )}

          {activeSidebarTab === 'calidades' && (
            <TabCalidades
              config={config}
              onChangeConfig={(updater) => {
                setActiveStyleReference(null);
                setConfig((prev) => {
                  const next = typeof updater === 'function' ? updater(prev) : updater;
                  if (!next.styleDnaPrompt) return next;
                  const cleaned = { ...next };
                  delete cleaned.styleDnaPrompt;
                  return cleaned;
                });
              }}
              onApplyChangesInstant={() => {
                setGenerationSuccessMessage('Memoria de calidades aplicada al instante');
                setTimeout(() => setGenerationSuccessMessage(null), 3000);
              }}
            />
          )}

          {activeSidebarTab === 'amueblar' && (
            <TabAmueblar
              currentVersion={currentVersionNumber}
              roomMarkers={config.roomMarkers || []}
              furnitureItems={furnitureItems}
              selectedFurnitureId={selectedFurnitureId}
              onSelectFurniture={setSelectedFurnitureId}
              onUpdateFurniture={handleUpdateFurniture}
              onDeleteFurniture={handleDeleteFurniture}
              onAddFurniture={handleAddFurniture}
              onApplyCorrection={handleApplyTargetedCorrection}
              isGenerating={isGenerating}
              hasRender={!!renderedResult}
              isPaintingMode={isPaintingMode}
              onTogglePaintingMode={() => {
                const next = !isPaintingMode;
                setIsPaintingMode(next);
                if (next) setActiveSidebarTab('amueblar');
              }}
              strokeCount={paintedStrokes.length}
              brushSize={brushSize}
              onChangeBrushSize={setBrushSize}
              onClearStrokes={() => setPaintedStrokes([])}
              onViewPromptModal={() => setIsPromptModalOpen(true)}
              activeDefectMark={activeDefectMark}
              onClearDefectMark={() => setActiveDefectMark(null)}
              externalPrefillText={externalPrefillText}
              onClearPrefill={() => setExternalPrefillText(null)}
            />
          )}

          {activeSidebarTab === 'ficha' && (
            <TabFicha
              projectTitle={projectTitle}
              onChangeProjectTitle={setProjectTitle}
              unitIdentifier={config.unitIdentifier || 'Portal 9 · Letra A'}
              onChangeUnitIdentifier={(val) =>
                setConfig((prev) => ({ ...prev, unitIdentifier: val }))
              }
              hasCloudPlan={Boolean(activePlanId && activePromotionId)}
              cloudPortal={activePlanPortal}
              cloudUnitIdentifier={activePlanUnitIdentifier}
              cloudTypology={activePlanTypology}
              onChangeCloudPlanFields={({ portal, unitIdentifier: unitVal, typology }) => {
                setActivePlanPortal(portal);
                setActivePlanUnitIdentifier(unitVal);
                setActivePlanTypology(typology);
                setCloudPlanFieldsDirty(true);
                if (activePromotionName && portal.trim()) {
                  setProjectTitle(`${activePromotionName} - ${portal.trim()}`);
                }
                setConfig((prev) => ({
                  ...prev,
                  unitIdentifier: formatPlanUnitIdentifier(portal, unitVal, typology)
                }));
              }}
              onSaveCloudPlanFields={handleSaveCloudPlanFields}
              isSavingCloudPlanFields={isSavingCloudPlanFields}
              cloudPlanFieldsDirty={cloudPlanFieldsDirty}
              orientation={config.orientation || ''}
              onChangeOrientation={async (val) => {
                setConfig((prev) => ({ ...prev, orientation: val }));
                if (activePlanId && activePromotionId) {
                  try {
                    await updatePlanLocationAndOrientation({
                      planId: activePlanId,
                      promotionId: activePromotionId,
                      orientation: val || null
                    });
                    setCloudRefreshTrigger((t) => t + 1);
                  } catch (err) {
                    console.warn('No se pudo guardar orientación en Supabase:', err);
                  }
                }
              }}
              locationPlanSrc={locationPlanSrc}
              isLoadingLocationPlan={isLoadingLocationPlan}
              onUploadLocationPlan={async (locFile) => {
                setIsLoadingLocationPlan(true);
                try {
                  const dataUrl = await convertLocationPlanBlobToDataUrl(locFile, locFile.type, locFile.name);
                  setLocationPlanSrc(dataUrl);
                  if (activePlanId && activePromotionId) {
                    await updatePlanLocationAndOrientation({
                      planId: activePlanId,
                      promotionId: activePromotionId,
                      locationFile: locFile
                    });
                    setCloudRefreshTrigger((t) => t + 1);
                    setCloudSaveMessage('Plano de ubicación guardado en Supabase');
                    setTimeout(() => setCloudSaveMessage(null), 3000);
                  }
                } catch (err: any) {
                  alert(`Error al procesar/guardar plano de ubicación: ${err.message || 'Error'}`);
                } finally {
                  setIsLoadingLocationPlan(false);
                }
              }}
              onClearLocationPlan={async () => {
                setLocationPlanSrc(null);
                if (activePlanId && activePromotionId) {
                  try {
                    await updatePlanLocationAndOrientation({
                      planId: activePlanId,
                      promotionId: activePromotionId,
                      clearLocationPlan: true
                    });
                  } catch (err) {
                    console.warn('Error al limpiar plano de ubicación en Supabase:', err);
                  }
                }
              }}
              brochureTemplate={config.brochureTemplate || 'lubens_navy_sidebar'}
              brochurePlanScale={config.brochurePlanScale || 1.25}
              onChangeBrochurePlanScale={(val) => setConfig((prev) => ({ ...prev, brochurePlanScale: val }))}
              onChangeBrochureTemplate={(val) =>
                setConfig((prev) => ({ ...prev, brochureTemplate: val }))
              }
              agencyPhone={config.agencyPhone}
              onChangeAgencyPhone={(val) =>
                setConfig((prev) => ({ ...prev, agencyPhone: val || undefined }))
              }
              onExportPDF={async () => {
                const activeImg = renderedResult || sourceImage;
                if (!activeImg) return;
                await exportCommercialBrochurePDF({
                  imageSrc: `data:${activeImg.mimeType};base64,${activeImg.base64}`,
                  projectTitle,
                  unitIdentifier: config.unitIdentifier,
                  orientation: config.orientation,
                  locationPlanSrc,
                  markers: config.roomMarkers || [],
                  customTotalUsefulArea: config.customTotalUsefulArea,
                  planScale: config.brochurePlanScale || 1.25,
                  brochureTemplate: config.brochureTemplate || 'lubens_navy_sidebar',
                  markerBadgeColor: config.markerBadgeColor,
                  promotionLogo: config.promotionLogo,
                  promotorLogo: config.promotorLogo,
                  agencyLogo: config.commercialAgencyLogo,
                  agencyPhone: config.agencyPhone,
                  filename: `ficha_vectorial_${(config.unitIdentifier || 'vivienda').toLowerCase().replace(/[^\w]/g, '_')}.pdf`
                });
              }}
              onExportPNG={() => {
                const activeImg = renderedResult || sourceImage;
                if (!activeImg) return;
                exportCommercialBrochureImage({
                  imageSrc: `data:${activeImg.mimeType};base64,${activeImg.base64}`,
                  projectTitle,
                  unitIdentifier: config.unitIdentifier,
                  orientation: config.orientation,
                  locationPlanSrc,
                  markers: config.roomMarkers || [],
                  customTotalUsefulArea: config.customTotalUsefulArea,
                  planScale: config.brochurePlanScale || 1.25,
                  brochureTemplate: config.brochureTemplate || 'lubens_navy_sidebar',
                  markerBadgeColor: config.markerBadgeColor,
                  promotionLogo: config.promotionLogo,
                  promotorLogo: config.promotorLogo,
                  agencyLogo: config.commercialAgencyLogo,
                  agencyPhone: config.agencyPhone,
                  filename: `ficha_comercial_${(config.unitIdentifier || 'vivienda').toLowerCase().replace(/[^\w]/g, '_')}.png`
                });
              }}
              onExportProjectZip={() => setIsExportOpen(true)}
              roomMarkers={config.roomMarkers || []}
            />
          )}
        </aside>

        {/* Canvas Central */}
        <main className="flex-1 h-full overflow-hidden relative flex flex-col">
          {/* Mensajes de feedback */}
          {cloudSaveMessage && (
            <div className="absolute top-16 left-6 right-6 z-40 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center justify-between shadow-md">
              <span className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px] text-emerald-600">check_circle</span>
                <span>{cloudSaveMessage}</span>
              </span>
              <button
                type="button"
                onClick={() => setCloudSaveMessage(null)}
                className="text-emerald-500 hover:text-emerald-800 font-bold px-2 py-0.5 rounded cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {generationError && (
            <div className="absolute top-16 left-6 right-6 z-40 p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-center justify-between shadow-md">
              <span className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px] text-red-600">error</span>
                <span>{generationError}</span>
              </span>
              <button
                type="button"
                onClick={() => setGenerationError(null)}
                className="text-red-500 hover:text-red-800 font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {generationSuccessMessage && (
            <div className="absolute top-16 left-6 right-6 z-40 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center justify-between shadow-md">
              <span className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px] text-emerald-600">check_circle</span>
                <span>{generationSuccessMessage}</span>
              </span>
              <button
                type="button"
                onClick={() => setGenerationSuccessMessage(null)}
                className="text-emerald-500 hover:text-emerald-800 font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          <ClaudeCanvas
            sourceImage={sourceImage}
            renderedResult={renderedResult}
            isGenerating={isGenerating}
            roomMarkers={config.roomMarkers || []}
            activeMarkerId={activeMarkerId}
            onSelectMarker={setActiveMarkerId}
            isPinningMode={isPinningMode}
            onCanvasClickToPositionMarker={handleCanvasClickToPositionMarker}
            onUpdateMarkerPosition={(id, x, y) => handleUpdateMarker(id, { x, y })}
            pendingPinCoords={pendingPinCoords}
            isPaintingMode={isPaintingMode}
            onTogglePaintingMode={() => {
              const next = !isPaintingMode;
              setIsPaintingMode(next);
              if (next) setActiveSidebarTab('amueblar');
            }}
            brushSize={brushSize}
            onChangeBrushSize={setBrushSize}
            paintedStrokes={paintedStrokes}
            onAddStroke={(s) => setPaintedStrokes((prev) => [...prev, s])}
            onClearStrokes={() => setPaintedStrokes([])}
            activeDefectMark={activeDefectMark}
            onSetDefectMark={(mark) => {
              setActiveDefectMark(mark);
              setActiveSidebarTab('amueblar');
            }}
            onAnnotationComplete={(prefill) => {
              setExternalPrefillText(prefill);
              setActiveSidebarTab('amueblar');
            }}
            history={history}
            currentVersion={currentVersionNumber}
            onSelectVersion={handleRestoreVersion}
            activeRenderConfig={normalizeCalidadesModeConfig(activeCloudRenderConfig || config)}
            onCloneRenderStyle={handleCloneRenderStyle}
            projectTitle={projectTitle}
            unitIdentifier={config.unitIdentifier || 'Portal 9 · Letra A'}
            orientation={config.orientation}
            locationPlanSrc={locationPlanSrc}
            brochureTemplate={config.brochureTemplate || 'lubens_navy_sidebar'}
            brochurePlanScale={config.brochurePlanScale || 1.25}
            customTotalUsefulArea={config.customTotalUsefulArea}
            agencyPhone={config.agencyPhone}
            promotionLogo={config.promotionLogo}
            promotorLogo={config.promotorLogo}
            commercialAgencyLogo={config.commercialAgencyLogo}
            markerBadgeColor={config.markerBadgeColor}
            furnitureItems={furnitureItems}
            selectedFurnitureId={selectedFurnitureId}
            onSelectFurniture={setSelectedFurnitureId}
            onUpdateFurniture={handleUpdateFurniture}
            onDeleteFurniture={handleDeleteFurniture}
            viewMode={canvasViewMode}
            onChangeViewMode={setCanvasViewMode}
            onUploadFile={() => fileInputRef.current?.click()}
            onDropFile={(file) => {
              clearActiveCloudPlanContext();
              processUploadedFile(file);
            }}
            isEraserMode={isEraserMode}
            onEraseAtPoint={handleEraseTextAtPoint}
            onExportClick={() => setIsExportOpen(true)}
          />
        </main>
      </div>

      {/* Modal para ver el encargo/prompt enviado */}
      {isPromptModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Encargo arquitectónico enviado (v{currentVersionNumber})
              </h3>
              <button
                onClick={() => setIsPromptModalOpen(false)}
                className="text-slate-400 hover:text-slate-800"
              >
                ✕
              </button>
            </div>
            <div className="bg-slate-50 p-4 rounded-xl text-xs font-mono text-slate-700 max-h-80 overflow-y-auto leading-relaxed border border-slate-200">
              {currentPrompt}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => {
                  navigator.clipboard.writeText(currentPrompt);
                  setGenerationSuccessMessage('Encargo copiado al portapapeles');
                  setIsPromptModalOpen(false);
                }}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition"
              >
                Copiar Encargo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modales */}
      <IntroModal isOpen={isIntroOpen} onClose={() => setIsIntroOpen(false)} />
      <ProjectExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        config={config}
        currentPrompt={currentPrompt}
        projectTitle={projectTitle}
        locationPlanSrc={locationPlanSrc}
        renderedResult={renderedResult}
        sourceImage={sourceImage}
        history={history}
      />
      <InteriorSceneModal
        isOpen={isInteriorModalOpen}
        onClose={() => setIsInteriorModalOpen(false)}
        scene={activeInteriorScene}
        allScenes={interiorScenes}
        onSelectScene={(scene) => setActiveInteriorScene(scene)}
        onRegenerateScene={handleRegenerateInteriorScene}
        isRegenerating={isGeneratingInterior}
      />
      <BatchUploadModal
        isOpen={isBatchUploadOpen}
        onClose={() => setIsBatchUploadOpen(false)}
        initialPromotionId={activePromotionId}
        onUploadComplete={(promoId) => {
          setActivePromotionId(promoId);
          setIsBatchUploadOpen(false);
          setIsGalleryOpen(true);
        }}
      />
      <PromotionPlansGalleryModal
        isOpen={isGalleryOpen}
        onClose={() => setIsGalleryOpen(false)}
        activePromotionId={activePromotionId}
        onSelectPlan={handleSelectPlanFromSupabase}
        onPlanUpdated={async (updatedPlan) => {
          setCloudRefreshTrigger((t) => t + 1);
          if (updatedPlan.id === activePlanId) {
            const nextPortal = updatedPlan.portal || '';
            const nextUnit = updatedPlan.unit_identifier || '';
            const nextTypology = updatedPlan.typology || '';
            setActivePlanPortal(nextPortal);
            setActivePlanUnitIdentifier(nextUnit);
            setActivePlanTypology(nextTypology);
            setCloudPlanFieldsDirty(false);
            if (activePromotionName && nextPortal) {
              setProjectTitle(`${activePromotionName} - ${nextPortal}`);
            }
            setConfig((prev) => ({
              ...prev,
              unitIdentifier: formatPlanUnitIdentifier(nextPortal, nextUnit, nextTypology),
              orientation: updatedPlan.orientation || undefined
            }));
            if (updatedPlan.location_plan_storage_url || updatedPlan.location_plan_file_path) {
              try {
                const locUrl = await fetchLocationPlanDataUrl(updatedPlan);
                setLocationPlanSrc(locUrl);
              } catch {
                setLocationPlanSrc(null);
              }
            } else {
              setLocationPlanSrc(null);
            }
          }
        }}
        onOpenBatchUpload={() => {
          setIsGalleryOpen(false);
          setIsBatchUploadOpen(true);
        }}
        onOpenBatchFurnish={handleOpenBatchFurnish}
        onRendersDeleted={handleCloudRendersCleared}
      />
      <BatchFurnishModal
        isOpen={isBatchFurnishOpen}
        onClose={() => {
          if (!isBatchProcessing) setIsBatchFurnishOpen(false);
        }}
        selectedPlans={batchFurnishPlans}
        presets={presets}
        currentConfig={config}
        referenceRender={renderedResult || activeStyleReference}
        onStartBatch={handleStartBatchFurnish}
        onCancelBatch={handleCancelBatchFurnish}
        onRetryFailed={handleRetryFailedBatch}
        isProcessing={isBatchProcessing}
        progress={batchProgress}
        completedResults={batchCompletedResults}
        failedItems={batchFailedItems}
        batchError={batchError}
        onDownloadZip={handleDownloadBatchZip}
      />
      <SavedRendersModal
        isOpen={isSavedRendersModalOpen}
        onClose={() => setIsSavedRendersModalOpen(false)}
        planTitle={projectTitle || 'Plano activo'}
        renders={activePlanRenders}
        activeRenderUrl={selectedSavedRenderUrl || activePlanRenders[0]?.url || ''}
        onSelectRender={handleSelectSavedRender}
        onDeleteVersions={applyDeleteSavedVersions}
        isDeleting={isDeletingSavedRender}
      />
    </div>
  );
}

export default App;
