import { PresetConfig, RenderConfig } from '../types';
import { enforceLubensArroyoCalidades, isLubensArroyoCalidades } from '../constants';
import { downscaleImageForApi } from './geminiClient';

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
