---
description: Regla obligatoria de versionado semántico automático para Planos-3d-app en cada cambio de la aplicación.
---

# Versionado automático en cada cambio

Cada vez que se realice cualquier cambio en el código o configuración de la aplicación (`Planos-3d-app`), **es obligatorio incrementar el número de versión** antes de compilar (`npm run build`), hacer commit o desplegar en Netlify:

1. **Archivos a actualizar siempre:**
   - `package.json` → campo `"version"`
   - `package-lock.json` → campo `"version"` raíz y `packages[""].version`

2. **Criterio de incremento según la importancia del cambio (SemVer `MAJOR.MINOR.PATCH`):**
   - **PATCH (`x.y.Z`)**: correcciones de errores, ajustes visuales/CSS, textos, pequeñas mejoras o cambios puntuales sin nuevas funcionalidades relevantes (ej. `1.4.33` → `1.4.34`).
   - **MINOR (`x.Y.0`)**: nuevas funcionalidades destacables, nuevos modos, nuevos componentes o flujos importantes compatibles hacia atrás (ej. `1.4.33` → `1.5.0`).
   - **MAJOR (`X.0.0`)**: cambios estructurales grandes, rediseños completos o cambios incompatibles/de gran alcance (ej. `1.4.33` → `2.0.0`).

3. **Verificación:**
   - `vite.config.ts` inyecta `__APP_VERSION__` desde `package.json` y la barra superior (`App.tsx`) muestra `v{__APP_VERSION__}`.
   - Ejecutar `npm run build` (`tsc && vite build`) tras actualizar la versión para confirmar que el bundle final incorpora la nueva versión.

# Invariantes obligatorias de la Ficha Comercial (PDF, PNG y Vista Previa)

Al modificar cualquier modal, botón de descarga o generador de fichas (`TabFicha.tsx`, `ProjectExportModal.tsx`, `ClaudeCanvas.tsx`, `services/downloadHelper.ts`, `services/navySidebarPdf.ts`, `services/navySidebarBrochure.ts`), se debe garantizar SIEMPRE:

1. **Propagación completa en todos los puntos de descarga:** Toda llamada a `exportCommercialBrochurePDF` y `exportCommercialBrochureImage` (incluida la ventana `ProjectExportModal`) debe recibir `unitIdentifier: config.unitIdentifier`, `orientation: config.orientation` y `locationPlanSrc`.
2. **Cálculo efectivo de `oriMetrics` en PDF y PNG:** Tanto `navySidebarPdf.ts` como `navySidebarBrochure.ts` deben calcular siempre `oriMetrics` cuando exista `getOrientationInfo(orientation)` (independientemente de si hay o no plano de ubicación) y reservar el margen superior `boxY` debajo de la huella (`locMetrics`) y de la pastilla de orientación (`oriMetrics`) para evitar solapes.
3. **Huella de ubicación en PDF (`jsPDF`):** Si `locationPlanSrc` no es PNG/JPEG directo, rasterizarlo a PNG vía canvas antes de pasarlo a `doc.addImage(...)` para que nunca desaparezca silenciosamente al exportar el PDF.
4. **Vista previa idéntica a la ficha final (`BrochurePreviewCanvas`):** La vista previa en `ClaudeCanvas.tsx` debe renderizarse mediante `BrochurePreviewCanvas` usando exactamente `generateBrochureCanvas` (nunca maquetación HTML paralela), recibiendo desde `App.tsx` todas las propiedades de ficha (`brochurePlanScale`, `customTotalUsefulArea`, `agencyPhone`, `promotionLogo`, `promotorLogo`, `commercialAgencyLogo`, `markerBadgeColor`, `orientation`, `locationPlanSrc`, `unitIdentifier`).
