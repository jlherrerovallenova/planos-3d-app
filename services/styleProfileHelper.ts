import { PresetConfig, RenderConfig } from '../types';
import { enforceLubensArroyoCalidades, isLubensArroyoCalidades } from '../constants';
import { callGeminiGenerateContent, downscaleImageForApi } from './geminiClient';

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
  const legacyStyle = (cfg.interiorStyle as string) === 'estilo_lubens_arroyo';
  const legacyPalette = (cfg.colorPalette as string) === 'lubens_arroyo_oficial';
  const normalizedBase: RenderConfig = {
    ...cfg,
    ...(legacyStyle ? { interiorStyle: 'estilo_vectorial' } : {}),
    ...(legacyPalette ? { colorPalette: 'vectorial_navy_pure' } : {})
  };
  if (legacyStyle || legacyPalette || isLubensArroyoCalidades(normalizedBase)) {
    return enforceLubensArroyoCalidades(normalizedBase);
  }
  return {
    ...normalizedBase,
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
      'Analyze ONLY the visual graphic rendering style, color palette, materials, lighting, and projection angle of this architectural floor plan render.',
      'STRICTLY FORBIDDEN: Do NOT mention room count, room names, floor plan shape, chamfered corners, diagonal walls, terrace size, balconies, layout, furniture placement, or building footprint geometry.',
      'Return ONE concise paragraph (maximum 85 words in English) specifying strictly:',
      '1) Camera projection (strict flat 0-deg 2D orthographic vs raised 3D top-down vs 45-deg isometric) and wall cut depth;',
      '2) Exact wall fill color/hex tone and wall outline thickness;',
      '3) Wood/living floor shade, grain, and plank direction;',
      '4) Bathroom tile tone, kitchen cabinetry/countertop finish, and terrace tile finish;',
      '5) Furniture rendering style (2D flat vector vs 3D textured), upholstery colors, and shadow softness;',
      '6) Outer background crisp pure white.'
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
              temperature: 0.1,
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
