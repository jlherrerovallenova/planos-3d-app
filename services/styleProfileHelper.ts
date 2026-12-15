import {
  BathroomFlooring60x60Tone,
  CameraAngle,
  ColorPaletteScheme,
  DoorFinish,
  FlooringType,
  InteriorStyle,
  KitchenCountertopType,
  KitchenFlooringType,
  KitchenGresColor,
  PresetConfig,
  RenderConfig,
  TerraceFlooringType,
  WallColorType,
  WindowFrameFinish
} from '../types';
import {
  enforceLubensArroyoCalidades,
  isLubensArroyoCalidades,
  LUBENS_ARROYO_MASTER_STYLE_DNA,
  LUBENS_ARROYO_LOCKED_EXTRA_DETAILS
} from '../constants';
import { callGeminiGenerateContent, downscaleImageForApi } from './geminiClient';

export const STYLE_PROFILE_SCHEMA_VERSION = 3;

const VALID_CAMERA_ANGLES = new Set<CameraAngle>([
  'plan_2d_furnished',
  'cenital_90',
  'isometric_45',
  'isometric_cutaway'
]);

const VALID_WALL_COLORS = new Set<WallColorType>([
  'grafito_antracita_promotor',
  'azul_marino_vectorial',
  'azul_tecnico_cad',
  'blanco_roto_luz',
  'blanco_puro',
  'greige_suave',
  'arena_calida',
  'gris_niebla',
  'verde_salvia_tenue'
]);

const VALID_LIVING_FLOORS = new Set<FlooringType>([
  'white_vector_pure',
  'roble_listonado_vertical',
  'alabaster_pure_smooth',
  'light_oak_wood',
  'herringbone_parquet',
  'polished_concrete',
  'travertine_marble',
  'warm_microcement',
  'porcelain_gres_tile'
]);

const VALID_KITCHEN_FLOORS = new Set<KitchenFlooringType>([
  'metrovacesa_pastel_blue',
  'gres_porcelanico_cocina',
  'porcelain_gres_kitchen',
  'continuous_microcement',
  'matching_living_oak',
  'white_marble_slab',
  'anthracite_slate_kitchen'
]);

const VALID_KITCHEN_GRES = new Set<KitchenGresColor>([
  'gres_60_gris_lubens',
  'gres_blanco_nieve',
  'gres_arena_marfil',
  'gres_greige_calido',
  'gres_gris_perla',
  'gres_cemento_antracita',
  'gres_terracota_suave'
]);

const VALID_COUNTERTOPS = new Set<KitchenCountertopType>([
  'quartz_light_grey_lubens',
  'quartz_calacatta_white',
  'granite_black_zimbabwe',
  'ceramic_cement_grey',
  'marble_white_carrara',
  'porcelain_warm_sand',
  'wood_solid_oak',
  'stainless_steel_satin',
  'quartz_black_marquina'
]);

const VALID_BATH_GRES = new Set<BathroomFlooring60x60Tone>([
  'gres_60_gris_medio_lubens',
  'gres_gris_medio_pryconsa',
  'metrovacesa_bano_periwinkle',
  'gres_60_blanco_puro',
  'gres_60_arena_marfil',
  'gres_60_gris_perla',
  'gres_60_antracita_grafito',
  'gres_60_beige_travertino',
  'gres_60_greige_calido'
]);

const VALID_TERRACE_FLOORS = new Set<TerraceFlooringType>([
  'gres_60_gris_oscuro_terraza',
  'terracota_teja_pryconsa',
  'teak_deck_wood',
  'grey_outdoor_porcelain',
  'rustic_terracotta_tiles',
  'artificial_grass_turf',
  'light_sandstone_slabs',
  'white_washed_cobble'
]);

const VALID_DOOR_FINISHES = new Set<DoorFinish>([
  'white_lacquer',
  'natural_oak',
  'dark_walnut',
  'matte_black',
  'cashmere_sand',
  'anthracite_grey'
]);

const VALID_WINDOW_FRAMES = new Set<WindowFrameFinish>([
  'black_anthracite_metal',
  'white_pvc_aluminum',
  'natural_timber_wood',
  'cortan_bronze',
  'anodized_silver'
]);

const VALID_LIGHTING = new Set<RenderConfig['lighting']>([
  'daylight_warm',
  'golden_hour',
  'ambient_studio',
  'night_architectural'
]);

const VALID_INTERIOR_STYLES = new Set<InteriorStyle>([
  'estilo_lubens_arroyo',
  'estilo_vectorial',
  'estilo_pryconsa',
  'estilo_metrovacesa',
  'nordic_scandi',
  'contemporary_minimal',
  'mediterranean_warm',
  'industrial_loft',
  'japandi_zen',
  'luxury_hotel'
]);

const VALID_COLOR_PALETTES = new Set<ColorPaletteScheme>([
  'vectorial_navy_pure',
  'pryconsa_roble_teja',
  'metrovacesa_azul_pastel',
  'light_soft_pastel',
  'warm_sand_cream',
  'soft_sage_light',
  'soft_rose_linen',
  'neutral_balanced',
  'deep_contrasts',
  'navy_indigo_honey',
  'terracotta_earth_clay',
  'emerald_forest_brass',
  'mustard_ochre_walnut',
  'cognac_leather_walnut',
  'coastal_turquoise_coral'
]);

const STYLE_DNA_EXTRACTION_MODELS = [
  'gemini-3-flash-preview',
  'gemini-2.5-flash'
];

const BROCHURE_PALETTES = new Set<string>([
  'vectorial_navy_pure',
  'pryconsa_roble_teja',
  'metrovacesa_azul_pastel',
  'lubens_arroyo_oficial'
]);

export function stripLargeLogosForStorage(cfg: RenderConfig): RenderConfig {
  const cleaned = { ...cfg };
  for (const key of ['promotionLogo', 'promotorLogo', 'commercialAgencyLogo'] as const) {
    const val = cleaned[key];
    if (typeof val === 'string' && val.startsWith('data:image/') && val.length > 2048) {
      delete cleaned[key];
    }
  }
  return cleaned;
}

export function normalizeCalidadesModeConfig(cfg: RenderConfig): RenderConfig {
  const isOfficialLubensStyle = (cfg.interiorStyle as string) === 'estilo_lubens_arroyo';
  const legacyPalette = (cfg.colorPalette as string) === 'lubens_arroyo_oficial';
  const normalizedBase: RenderConfig = {
    ...cfg,
    ...(isOfficialLubensStyle ? { interiorStyle: 'estilo_lubens_arroyo' } : {}),
    ...(legacyPalette ? { colorPalette: isOfficialLubensStyle ? 'neutral_balanced' : 'vectorial_navy_pure' } : {})
  };
  const cleanedBase: RenderConfig =
    normalizedBase.styleDnaPrompt && normalizedBase.styleDnaVersion !== STYLE_PROFILE_SCHEMA_VERSION
      ? { ...normalizedBase, styleDnaPrompt: undefined, styleDnaVersion: undefined }
      : normalizedBase;
  if (isOfficialLubensStyle || legacyPalette || isLubensArroyoCalidades(cleanedBase)) {
    const enforced = enforceLubensArroyoCalidades(cleanedBase);
    const refreshedExtraDetails =
      typeof enforced.extraDetails === 'string' && enforced.extraDetails.trim().startsWith('ESTILO LUBENS ARROYO blindado:')
        ? LUBENS_ARROYO_LOCKED_EXTRA_DETAILS
        : enforced.extraDetails;
    if (isOfficialLubensStyle) {
      return {
        ...enforced,
        interiorStyle: 'estilo_lubens_arroyo',
        cameraAngle: enforced.cameraAngle || 'cenital_90',
        lighting: enforced.lighting || 'daylight_warm',
        colorPalette: enforced.colorPalette || 'neutral_balanced',
        extraDetails: refreshedExtraDetails || LUBENS_ARROYO_LOCKED_EXTRA_DETAILS,
        styleDnaPrompt: LUBENS_ARROYO_MASTER_STYLE_DNA,
        styleDnaVersion: STYLE_PROFILE_SCHEMA_VERSION
      };
    }
    return {
      ...enforced,
      extraDetails: refreshedExtraDetails
    };
  }
  return {
    ...cleanedBase,
    calidadesMode: 'libre'
  };
}

/**
 * Extrae una configuración limpia de perfil de estilo/calidades independiente
 * de las propiedades particulares de la vivienda actual (estancias, identificador, orientación, logos, etc.).
 */
export function extractStyleProfileConfig(cfg: RenderConfig): RenderConfig {
  const normalized = normalizeCalidadesModeConfig(cfg);
  let colorPalette = normalized.colorPalette;

  // Evita que una paleta exclusiva de folleto secuestre estilos libres en promptBuilder
  if (
    normalized.calidadesMode !== 'lubens_arroyo' &&
    normalized.interiorStyle !== 'estilo_lubens_arroyo' &&
    normalized.interiorStyle !== 'estilo_vectorial' &&
    normalized.interiorStyle !== 'estilo_pryconsa' &&
    normalized.interiorStyle !== 'estilo_metrovacesa' &&
    BROCHURE_PALETTES.has(colorPalette)
  ) {
    colorPalette = 'light_soft_pastel';
  }

  const cleanProfile: RenderConfig = {
    ...stripLargeLogosForStorage(normalized),
    colorPalette,
    roomMarkers: []
  };

  delete cleanProfile.unitIdentifier;
  delete cleanProfile.orientation;
  delete cleanProfile.customTotalUsefulArea;

  return cleanProfile;
}

/**
 * Aplica un perfil de estilo guardado sobre la configuración actual del plano destino,
 * respetando el modo de calidades real del perfil y preservando los metadatos propios del plano destino.
 */
export function applyStyleProfileToCurrentConfig(
  currentConfig: RenderConfig,
  profileConfig: RenderConfig
): RenderConfig {
  const cleanProfile = extractStyleProfileConfig(profileConfig);

  return normalizeCalidadesModeConfig({
    ...cleanProfile,
    aspectRatio: currentConfig.aspectRatio || cleanProfile.aspectRatio || '16:9',
    roomMarkers: currentConfig.roomMarkers || [],
    unitIdentifier: currentConfig.unitIdentifier,
    orientation: currentConfig.orientation,
    customTotalUsefulArea: currentConfig.customTotalUsefulArea,
    brochureTemplate: currentConfig.brochureTemplate || cleanProfile.brochureTemplate,
    brochurePlanScale: currentConfig.brochurePlanScale ?? cleanProfile.brochurePlanScale,
    promotionLogo: currentConfig.promotionLogo || cleanProfile.promotionLogo,
    promotorLogo: currentConfig.promotorLogo || cleanProfile.promotorLogo,
    commercialAgencyLogo: currentConfig.commercialAgencyLogo || cleanProfile.commercialAgencyLogo,
    agencyPhone: currentConfig.agencyPhone || cleanProfile.agencyPhone
  });
}

/**
 * Genera una miniatura JPEG compacta (~50-90 KB) del render actual para usarla
 * como Anclaje Visual Maestro persistente del perfil guardado.
 */
export async function createStyleReferenceThumbnail(
  base64: string,
  mimeType: string
): Promise<{ base64: string; mimeType: string } | undefined> {
  try {
    const thumb = await downscaleImageForApi(base64, mimeType, 896, 'image/jpeg', 0.78);
    if (thumb && thumb.base64) {
      return thumb;
    }
  } catch (err) {
    console.warn('No se pudo comprimir la referencia visual del perfil:', err);
  }
  return undefined;
}

/**
 * Analiza un render arquitectónico aprobado con visión de solo texto y extrae
 * EXCLUSIVAMENTE su ADN gráfico no espacial (paleta de colores, veta/tono de madera,
 * relleno de muros, grosor de trazo, estilo de mobiliario, ángulo de proyección e iluminación),
 * prohibiendo explícitamente cualquier descripción de habitaciones, forma o distribución.
 */
export async function extractVisualStyleDna(
  base64: string,
  mimeType: string = 'image/jpeg',
  signal?: AbortSignal
): Promise<string | undefined> {
  if (!base64) return undefined;
  try {
    const compact = await downscaleImageForApi(base64, mimeType, 896, 'image/jpeg', 0.82);
    const instruction = [
      'Analyze ONLY the non-spatial visual finishes of this architectural floor plan render:',
      'wall fill color & hex tone (e.g. dark navy blue #0B253A, graphite #4A4D52, greige #E5E0D8, off-white), wood grain warmth/shade, countertop tone, bathroom tile color, door & window frame finish, upholstery palette mood, and lighting/shadow softness.',
      'STRICTLY FORBIDDEN: Do NOT mention room count, room names, floor plan shape, chamfered corners, diagonal walls, terrace size, balconies, or furniture layout.',
      'Return ONE concise paragraph (maximum 75 words in English).'
    ].join(' ');

    for (const model of STYLE_DNA_EXTRACTION_MODELS) {
      try {
        const res = await callGeminiGenerateContent({
          model,
          payload: {
            contents: [
              {
                parts: [
                  {
                    inlineData: {
                      mimeType: compact.mimeType,
                      data: compact.base64
                    }
                  },
                  { text: instruction }
                ]
              }
            ],
            generationConfig: {
              temperature: 0.08,
              maxOutputTokens: 220
            }
          },
          signal,
          timeoutMs: 18_000,
          maxRetries: 1
        });

        if (!res.ok) continue;
        const data = await res.json();
        const rawText = data?.candidates?.[0]?.content?.parts
          ?.map((p: any) => (typeof p.text === 'string' ? p.text : ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();

        if (rawText && rawText.length >= 25) {
          return rawText.slice(0, 650);
        }
      } catch (err) {
        if (signal?.aborted) throw err;
      }
    }
  } catch (err) {
    if (signal?.aborted) throw err;
    console.warn('No se pudo extraer el ADN visual de estilo:', err);
  }
  return undefined;
}

/**
 * Inspecciona los píxeles reales de un render aprobado/clonado con salida JSON estructurada
 * para calibrar con precisión TODOS los campos visuales de RenderConfig (color real de muros,
 * proyección, suelos, encimera, puertas, ventanas y firma visual), corrigiendo metadatos obsoletos o erróneos.
 */
export async function calibrateStyleConfigFromRender(
  base64: string,
  mimeType: string = 'image/jpeg',
  baseConfig: RenderConfig,
  signal?: AbortSignal
): Promise<RenderConfig> {
  if (!base64) return baseConfig;
  try {
    const compact = await downscaleImageForApi(base64, mimeType, 1024, 'image/jpeg', 0.85);
    const prompt = [
      'Inspect the ACTUAL PIXELS of this rendered architectural floor plan and output strictly valid JSON calibrating its visual materials and camera style.',
      'Do NOT guess from prior text — measure ONLY what is visually painted in the image:',
      '- cameraAngle: "plan_2d_furnished" (100% flat 2D drafting), "cenital_90" (top-down 90-degree view with subtle 3D cut wall height/shading), "isometric_45", or "isometric_cutaway".',
      '- interiorWallColor & exteriorWallColor: choose exact closest enum from ["azul_marino_vectorial" (dark navy blue #0B253A), "azul_tecnico_cad" (royal blue #1E3A8A), "grafito_antracita_promotor" (dark charcoal #4A4D52), "blanco_puro", "blanco_roto_luz", "greige_suave" (warm light greige #E5E0D8), "arena_calida", "gris_niebla" (pale mist grey), "verde_salvia_tenue"]. IMPORTANT: if walls are dark navy/midnight blue, you MUST return "azul_marino_vectorial"!',
      '- wallColorHex: exact hex string of the visible cut wall top fill (e.g. "#0B253A", "#4A4D52", "#E5E0D8").',
      '- interiorStyle: closest from ["estilo_vectorial", "estilo_pryconsa", "estilo_metrovacesa", "nordic_scandi", "contemporary_minimal", "mediterranean_warm", "industrial_loft", "japandi_zen", "luxury_hotel"]. Note: if walls are 3D photorealistic shaded oak/grey/beige use contemporary_minimal/nordic_scandi (NOT flat 2D estilo_vectorial).',
      '- colorPalette: closest from ["vectorial_navy_pure", "pryconsa_roble_teja", "metrovacesa_azul_pastel", "light_soft_pastel", "warm_sand_cream", "soft_sage_light", "soft_rose_linen", "neutral_balanced", "deep_contrasts", "navy_indigo_honey", "terracotta_earth_clay", "emerald_forest_brass", "mustard_ochre_walnut", "cognac_leather_walnut", "coastal_turquoise_coral"].',
      '- lighting: closest from ["ambient_studio", "daylight_warm", "golden_hour", "night_architectural"].',
      '- flooringLiving: closest from ["light_oak_wood", "roble_listonado_vertical", "herringbone_parquet", "warm_microcement", "polished_concrete", "travertine_marble", "alabaster_pure_smooth", "white_vector_pure", "porcelain_gres_tile"].',
      '- flooringKitchen: closest from ["matching_living_oak", "gres_porcelanico_cocina", "metrovacesa_pastel_blue", "continuous_microcement", "white_marble_slab", "anthracite_slate_kitchen"]. Use "matching_living_oak" if kitchen floor has the same wood as living room.',
      '- kitchenGresColor: closest from ["gres_60_gris_lubens", "gres_blanco_nieve", "gres_arena_marfil", "gres_greige_calido", "gres_gris_perla", "gres_cemento_antracita", "gres_terracota_suave"].',
      '- kitchenCountertop: closest from ["quartz_light_grey_lubens", "ceramic_cement_grey", "quartz_calacatta_white", "marble_white_carrara", "granite_black_zimbabwe", "porcelain_warm_sand", "wood_solid_oak", "stainless_steel_satin", "quartz_black_marquina"].',
      '- flooringBathroomGres60: closest from ["gres_60_gris_medio_lubens", "gres_gris_medio_pryconsa", "gres_60_greige_calido", "gres_60_gris_perla", "gres_60_arena_marfil", "gres_60_beige_travertino", "gres_60_blanco_puro", "gres_60_antracita_grafito", "metrovacesa_bano_periwinkle"].',
      '- flooringTerrace: closest from ["gres_60_gris_oscuro_terraza", "grey_outdoor_porcelain", "terracota_teja_pryconsa", "teak_deck_wood", "rustic_terracotta_tiles", "light_sandstone_slabs", "white_washed_cobble", "artificial_grass_turf"].',
      '- doorFinish: closest from ["white_lacquer", "natural_oak", "cashmere_sand", "dark_walnut", "matte_black", "anthracite_grey"].',
      '- windowFrames: closest from ["black_anthracite_metal", "white_pvc_aluminum", "anodized_silver", "natural_timber_wood", "cortan_bronze"].',
      '- visualFinishSummary: ONE concise English paragraph (<= 75 words) describing ONLY the exact painted colors, wall fill hex, wall outline & 3D cut feel, flooring wood shade/plank look, countertop, bathroom tiles, door/window tone, upholstery colors, and shadows. STRICTLY FORBIDDEN to mention room shapes, chamfered corners, terraces layout, or furniture count.'
    ].join(' ');

    for (const model of STYLE_DNA_EXTRACTION_MODELS) {
      try {
        const res = await callGeminiGenerateContent({
          model,
          payload: {
            contents: [
              {
                parts: [
                  {
                    inlineData: {
                      mimeType: compact.mimeType,
                      data: compact.base64
                    }
                  },
                  { text: prompt }
                ]
              }
            ],
            generationConfig: {
              temperature: 0.05,
              maxOutputTokens: 700,
              responseMimeType: 'application/json'
            }
          },
          signal,
          timeoutMs: 20_000,
          maxRetries: 1
        });

        if (!res.ok) continue;
        const data = await res.json();
        const rawText = data?.candidates?.[0]?.content?.parts
          ?.map((p: any) => (typeof p.text === 'string' ? p.text : ''))
          .join('')
          .trim();
        if (!rawText) continue;

        const cleanJsonText = rawText
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/```$/i, '')
          .trim();
        const parsed = JSON.parse(cleanJsonText);

        const wallHex =
          typeof parsed.wallColorHex === 'string' && /^#[0-9a-f]{6}$/i.test(parsed.wallColorHex.trim())
            ? parsed.wallColorHex.trim().toUpperCase()
            : '';

        const calibratedInteriorWall = VALID_WALL_COLORS.has(parsed.interiorWallColor)
          ? (parsed.interiorWallColor as WallColorType)
          : baseConfig.interiorWallColor;
        const calibratedExteriorWall = VALID_WALL_COLORS.has(parsed.exteriorWallColor)
          ? (parsed.exteriorWallColor as WallColorType)
          : calibratedInteriorWall;

        const calibrated: RenderConfig = {
          ...baseConfig,
          ...(VALID_CAMERA_ANGLES.has(parsed.cameraAngle) ? { cameraAngle: parsed.cameraAngle } : {}),
          interiorWallColor: calibratedInteriorWall,
          exteriorWallColor: calibratedExteriorWall,
          ...(VALID_INTERIOR_STYLES.has(parsed.interiorStyle) ? { interiorStyle: parsed.interiorStyle } : {}),
          ...(VALID_COLOR_PALETTES.has(parsed.colorPalette) ? { colorPalette: parsed.colorPalette } : {}),
          ...(VALID_LIGHTING.has(parsed.lighting) ? { lighting: parsed.lighting } : {}),
          ...(VALID_LIVING_FLOORS.has(parsed.flooringLiving) ? { flooringLiving: parsed.flooringLiving } : {}),
          ...(VALID_KITCHEN_FLOORS.has(parsed.flooringKitchen) ? { flooringKitchen: parsed.flooringKitchen } : {}),
          ...(VALID_KITCHEN_GRES.has(parsed.kitchenGresColor) ? { kitchenGresColor: parsed.kitchenGresColor } : {}),
          ...(VALID_COUNTERTOPS.has(parsed.kitchenCountertop) ? { kitchenCountertop: parsed.kitchenCountertop } : {}),
          ...(VALID_BATH_GRES.has(parsed.flooringBathroomGres60)
            ? { flooringBathroomGres60: parsed.flooringBathroomGres60 }
            : {}),
          ...(VALID_TERRACE_FLOORS.has(parsed.flooringTerrace) ? { flooringTerrace: parsed.flooringTerrace } : {}),
          ...(VALID_DOOR_FINISHES.has(parsed.doorFinish) ? { doorFinish: parsed.doorFinish } : {}),
          ...(VALID_WINDOW_FRAMES.has(parsed.windowFrames) ? { windowFrames: parsed.windowFrames } : {})
        };

        // Si las paredes reales NO coinciden con el bloqueo de Lubens Arroyo, respetar las calidades visuales medidas
        if (
          calibrated.calidadesMode === 'lubens_arroyo' &&
          calibratedInteriorWall !== 'azul_marino_vectorial'
        ) {
          calibrated.calidadesMode = 'libre';
        }

        const summary =
          typeof parsed.visualFinishSummary === 'string'
            ? parsed.visualFinishSummary.replace(/\s+/g, ' ').trim().slice(0, 580)
            : '';
        const wallLockPrefix = wallHex ? `Exact cut wall fill color ${wallHex}. ` : '';
        if (summary || wallLockPrefix) {
          calibrated.styleDnaPrompt = `${wallLockPrefix}${summary}`.trim();
          calibrated.styleDnaVersion = STYLE_PROFILE_SCHEMA_VERSION;
        }

        return normalizeCalidadesModeConfig(calibrated);
      } catch (err) {
        if (signal?.aborted) throw err;
      }
    }
  } catch (err) {
    if (signal?.aborted) throw err;
    console.warn('No se pudo calibrar el perfil desde los píxeles del render:', err);
  }
  return baseConfig;
}

/**
 * Persiste los presets personalizados en localStorage evitando errores por cuota.
 */
export function persistCustomPresetsSafely(presets: PresetConfig[]): void {
  const customOnly = presets
    .filter((p) => !p.isDefault)
    .map((p) => ({
      ...p,
      config: stripLargeLogosForStorage(p.config)
    }));

  try {
    localStorage.setItem('planos3d_custom_presets', JSON.stringify(customOnly));
    return;
  } catch {
    // Si la cuota de localStorage está llena, eliminar las imágenes de referencia empezando por las más antiguas
    const trimmed = customOnly.map((p) => ({ ...p }));
    for (let i = trimmed.length - 1; i >= 0; i--) {
      if (trimmed[i].styleReferenceImage) {
        delete trimmed[i].styleReferenceImage;
        try {
          localStorage.setItem('planos3d_custom_presets', JSON.stringify(trimmed));
          return;
        } catch {
          // Seguir liberando
        }
      }
    }
  }
}
