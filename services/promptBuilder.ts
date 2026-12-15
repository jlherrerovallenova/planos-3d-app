import { RenderConfig, RoomMarker, DefectMark } from '../types';
import {
  COLOR_PALETTE_SCHEMES,
  INTERIOR_STYLES,
  FLOORING_LIVING_OPTIONS,
  KITCHEN_FLOORING_OPTIONS,
  KITCHEN_GRES_COLORS,
  BATHROOM_GRES_60X60_TONES,
  TERRACE_FLOORING_OPTIONS,
  WINDOW_TYPE_OPTIONS,
  WINDOW_FRAME_OPTIONS,
  DOOR_FINISH_OPTIONS,
  WALL_COLOR_OPTIONS,
  ROOM_CATEGORIES,
  KITCHEN_COUNTERTOP_OPTIONS,
  IMMUTABLE_TERRACE_ENCLOSURE_DIRECTIVE
} from '../constants';
export function buildArchitecturalPrompt(config: RenderConfig): string {
  const selectedPalette = COLOR_PALETTE_SCHEMES.find(p => p.id === config.colorPalette) || COLOR_PALETTE_SCHEMES[0];
  const selectedStyle = INTERIOR_STYLES.find(s => s.id === config.interiorStyle) || INTERIOR_STYLES[0];
  const selectedLivingFloor = FLOORING_LIVING_OPTIONS.find(f => f.id === config.flooringLiving) || FLOORING_LIVING_OPTIONS[0];
  const selectedKitchenFloor = KITCHEN_FLOORING_OPTIONS.find(k => k.id === config.flooringKitchen) || KITCHEN_FLOORING_OPTIONS[0];
  const selectedKitchenGresColor = KITCHEN_GRES_COLORS.find(c => c.id === config.kitchenGresColor) || KITCHEN_GRES_COLORS[0];
  const selectedBathGres60 = BATHROOM_GRES_60X60_TONES.find(b => b.id === config.flooringBathroomGres60) || BATHROOM_GRES_60X60_TONES[0];
  const selectedTerraceFloor = TERRACE_FLOORING_OPTIONS.find(t => t.id === config.flooringTerrace) || TERRACE_FLOORING_OPTIONS[0];
  const selectedWindowType = WINDOW_TYPE_OPTIONS.find(w => w.id === config.windowType) || WINDOW_TYPE_OPTIONS[0];
  const selectedWindowFinish = WINDOW_FRAME_OPTIONS.find(w => w.id === config.windowFrames) || WINDOW_FRAME_OPTIONS[0];
  const selectedDoor = DOOR_FINISH_OPTIONS.find(d => d.id === config.doorFinish) || DOOR_FINISH_OPTIONS[0];
  const selectedInteriorWall = WALL_COLOR_OPTIONS.find(w => w.id === config.interiorWallColor) || WALL_COLOR_OPTIONS[0];
  const selectedExteriorWall = WALL_COLOR_OPTIONS.find(w => w.id === config.exteriorWallColor) || WALL_COLOR_OPTIONS[0];
  const selectedCountertop = KITCHEN_COUNTERTOP_OPTIONS.find(c => c.id === config.kitchenCountertop) || KITCHEN_COUNTERTOP_OPTIONS[0];
  // Detección de cocina integrada con el salón (cocina abierta / americana / salón-comedor-cocina)
  const hasSeparateClosedKitchenMarker = Boolean(
    config.roomMarkers && config.roomMarkers.some(m =>
      m.category === 'cocina' && !/sal[oó]n|comedor|abierta|americana/i.test(m.name)
    )
  );
  const isOpenKitchen = Boolean(
    (config.roomMarkers && config.roomMarkers.some(m =>
      /sal[oó]n.*cocina|cocina.*sal[oó]n|estancia.*cocina|living.*kitchen|abierta|americana/i.test(m.name)
    )) ||
    (config.flooringKitchen === 'matching_living_oak' && !hasSeparateClosedKitchenMarker)
  );

  // Detección de calidades blindadas Lubens Arroyo (independiente del Estilo seleccionado)
  const isLubensArroyoStyle =
    config.calidadesMode === 'lubens_arroyo' ||
    (config.interiorStyle as string) === 'estilo_lubens_arroyo' ||
    (config.colorPalette as string) === 'lubens_arroyo_oficial';

  // Descripción del suelo de cocina teniendo en cuenta si está abierta al salón o cerrada
  const kitchenFloorPrompt = isOpenKitchen
    ? `Continuous seamless ${selectedLivingFloor.label} (100% matching the living room floor with zero transition across the open-plan living-kitchen)`
    : isLubensArroyoStyle
      ? 'square 40x40cm light grey porcelain gres floor tiles (#D1D5DB) with crisp thin grout joints (NEVER oak wood in an independent closed kitchen)'
      : config.flooringKitchen === 'matching_living_oak'
        ? `Continuous seamless ${selectedLivingFloor.label} (identical to living room floor)`
        : config.flooringKitchen === 'metrovacesa_pastel_blue'
          ? `Soft pastel periwinkle blue wash floor in closed kitchen (#D0D7EC)`
          : (config.flooringKitchen === 'gres_porcelanico_cocina' || config.flooringKitchen === 'porcelain_gres_kitchen')
            ? `${selectedKitchenGresColor.promptKeyword}`
            : `${selectedKitchenFloor.label} in closed kitchen floor`;

  // DIRECTIVA CRÍTICA DE SUELO DE COCINA (ABIERTA VS CERRADA — SIN CONTRADICCIONES)
  const kitchenRuleDirective = isOpenKitchen
    ? `OPEN-PLAN KITCHEN FLOOR MANDATE: Because the kitchen is open/integrated with the living room, extend the living room floor (${selectedLivingFloor.label}) seamlessly and continuously across the entire kitchen area with ZERO tile breaks or transitions.`
    : hasSeparateClosedKitchenMarker
      ? `CLOSED SEPARATE KITCHEN FLOOR MANDATE: The kitchen is a SEPARATE CLOSED room enclosed by partition walls and doorway(s). NEVER paint living room oak/wood flooring inside this closed kitchen — strictly render the kitchen floor in ${kitchenFloorPrompt}.`
      : `KITCHEN FLOOR RULE: If open to the living room without walls, continue ${selectedLivingFloor.label}; if enclosed by partition walls and a door (independent closed kitchen), render ${kitchenFloorPrompt}.`;

  // REGLA SUPREMA ESTRICTA: IDENTIFICACIÓN Y PINTADO DE PLATOS DE DUCHA EN BLANCO PURO (#FFFFFF)
  const showerTrayRule = isLubensArroyoStyle
    ? `CRITICAL BATHROOM SHOWER TRAY MANDATE (LUBENS ARROYO — ZERO BATHTUBS ANYWHERE):
1. Locate EVERY bathing zone, bathtub symbol, or shower rectangle drawn in ALL bathrooms and guest toilets on the blueprint.
2. CONVERT EVERY SINGLE BATHTUB INTO A MODERN FLAT SHOWER TRAY (PLATO DE DUCHA): NEVER render a bathtub (bañera), even if the CAD linework shows a tub!
3. Render EVERY shower tray as 100% SOLID, OPAQUE PURE CHALK WHITE (#FFFFFF) mineral resin contrasting sharply against the medium grey 60x60cm (${selectedBathGres60.previewColor}) bathroom tiles (NEVER extend grey tiles into the shower tray), with a clear tempered glass screen (fixed glass on large showers, sliding glass on small showers), a white toilet, and a white single-basin vanity sink matching exact basin width.`
    : `CRITICAL MANDATORY SHOWER TRAY & BATHTUB STANDARD (BLANCO PURO #FFFFFF):
1. Accurately locate every shower tray and bathtub drawn on the CAD blueprint.
2. Render every shower tray and bathtub in 100% SOLID PURE CHALK WHITE (#FFFFFF) mineral resin/acrylic contrasting cleanly against the ${selectedBathGres60.previewColor} bathroom floor tiles (NEVER extend bathroom tile color inside the shower tray or bathtub). Frame shower trays with a clean transparent glass screen and drain.`;

  // REGLA CRÍTICA ESTRICTA DE COCINAS
  const kitchenMinimalistRule = isLubensArroyoStyle
    ? `CRITICAL IMMUTABLE STANDARD FOR LUBENS ARROYO KITCHENS (PROHIBICIÓN ABSOLUTA DE MUEBLES SUPERIORES DE COCINA — SOLO ENCIMERA, ISLA CON ENCIMERA, VITROCERÁMICA, FREGADERO Y FRIGORÍFICO):
In ALL kitchens, open-plan kitchens, islands, and peninsulas (in 2D floor plans, 90° cenital, and 3D views):
1. ZERO UPPER WALL CABINETS UNDER ANY CIRCUMSTANCE (PROHIBICIÓN TOTAL DE MUEBLES SUPERIORES DE COCINA): NEVER draw, hang, or render ANY upper wall-mounted cabinets, overhead cupboards, wall boxes, upper shelving, or range hoods anywhere above the kitchen countertop! From the countertop height upward, the wall behind the kitchen MUST remain 100% bare empty white wall up to the cut wall top. In top-down view, the FULL 60cm depth of the bare light grey countertop MUST be 100% visible all the way back to the wall, completely unobstructed and never covered by overhanging upper cabinets.
2. BASE COUNTERTOP & ISLAND WITH COUNTERTOP ONLY: Use ONLY low base units in pure WHITE (#FFFFFF) underneath a continuous, flat, bare, smooth matte LIGHT GREY quartz countertop (#D1D5DB). If the blueprint has a kitchen island or peninsula, render ONLY the island/peninsula low base with the exact same continuous bare LIGHT GREY countertop (#D1D5DB).
3. STRICTLY VISIBLE KITCHEN ELEMENTS (ÚNICAMENTE ENCIMERA, ISLA CON ENCIMERA, VITROCERÁMICA, FREGADERO Y FRIGORÍFICO): The ONLY elements allowed in the kitchen are:
   - The bare continuous light grey countertop (#D1D5DB) and matching island/peninsula countertop (if present in the blueprint).
   - The flush black ceramic/induction cooktop (placa vitrocerámica).
   - The kitchen sink and faucet (fregadero y grifo).
   - The single refrigerator (frigorífico) in its designated blueprint spot.
4. ABSOLUTE PROHIBITION of any upper wall-mounted kitchen cabinets (muebles superiores), hanging cupboards, wall shelves, microwaves, countertop ovens, range hoods, coffee makers, toasters, blenders, dish drainers, food, pots, or clutter.
5. PARTITION WALL PRESERVATION: Keep all blueprint kitchen walls intact; NEVER demolish partition walls unless the blueprint itself is open-plan.`
    : `CRITICAL ARCHITECTURAL STANDARD FOR ALL KITCHENS (SIN MUEBLES ALTOS — ÚNICAMENTE ENCIMERA LIMPIA, VITROCERÁMICA Y FREGADERO):
In all kitchens and open-plan kitchen areas (in both 2D floor plans and 3D cutaway renders):
1. ZERO UPPER WALL CABINETS & ZERO TALL COLUMNS (PROHIBICIÓN TOTAL DE MUEBLES ALTOS): DO NOT render upper wall-mounted cabinets, hanging cupboards, or tall appliance towers anywhere in the kitchen! Underneath the continuous countertop there are ONLY clean, seamless low base cabinetry units.
2. The ONLY kitchen elements and fixtures that must be visible on the continuous kitchen worktop are:
   - The flush/integrated ceramic or induction cooktop (placa vitrocerámica o inducción enrasada).
   - The kitchen sink and faucet (fregadero y grifo).
3. THE REST OF THE KITCHEN WORKTOP MUST BE 100% UNINTERRUPTED, CLEAN BARE COUNTERTOP (ENCIMERA TOTALMENTE DESPEJADA):
   - ABSOLUTE PROHIBITION of any other visible appliances or objects: DO NOT show, draw, or render upper wall cabinets, tall cabinets/towers, refrigerators (frigoríficos), microwaves (microondas), ovens above the counter, range hoods, coffee makers, toasters, blenders, air fryers, dish drainers, cutting boards, knives, dishware, bottles, pots, pans, food, or decorative knick-knacks.
   - The countertop surface (${selectedCountertop.promptKeyword}) must be completely flat, bare, continuous, and pristine with zero clutter.
4. PARTITION WALL PRESERVATION: If the kitchen is separated by walls in the blueprint, KEEP ALL WALLS FULLY INTACT. NEVER demolish partition walls, do NOT create open-plan American kitchens, and do NOT replace walls with kitchen island bars unless the blueprint specifically shows an open kitchen.
STRICT MANDATE: In kitchens, ONLY the vitrocerámica, the fregadero, and the clean continuous countertop are visible (zero upper cabinets, zero tall towers, zero other appliances).`;

  // DIRECTIVA ESTRICTA DE SUPERFICIES Y ACABADOS LIMPIOS
  const strictNoTextInRoomsDirective = `ARCHITECTURAL SURFACE MANDATE: All floors throughout the residence must be completely continuous, pristine, seamless flooring material with interior furniture arranged on top. Completely clean, smooth, uniform floor surfaces without any typography, room names, or overlay labels.`;

  // DIRECTIVA ESTRICTA: AISLAR Y EXTRAER EXCLUSIVAMENTE EL PLANO (PROHIBICIÓN TOTAL DE PRECIOS, TEXTOS EXTERNOS Y DIBUJOS MARGINALES)
  const strictExtractOnlyPlanDirective = `MANDATORY EXTRACTION RULE — ISOLATE ONLY THE ARCHITECTURAL FLOOR PLAN:
1. ABSOLUTE PROHIBITION OF EXTERNAL TEXTS, PRICES, AND MARGIN GRAPHICS: If the reference input blueprint or uploaded image contains prices (such as apartment floor levels and prices like "5º B 250.000", "4º B 245.000", price tables, currency sums, square meter cost), external marketing copy, title blocks, carátulas, promotional text columns, or side drawings outside the floor plan:
   DO NOT copy, paint, render, or reproduce ANY of those external texts, prices, or side elements in the generated image!
2. EXTRACT STRICTLY THE RESIDENTIAL APARTMENT FLOOR PLAN FOOTPRINT: The final generated render MUST ONLY contain the residential building floor plan itself, tightly cropped and centered on a solid clean background.
3. ZERO PRICES, ZERO EXTERIOR TEXTS, ZERO SIDE DRAWINGS anywhere in the frame.`;

  // DIRECTIVA CRÍTICA: UN SOLO PLANO ARQUITECTÓNICO ÚNICO (PROHIBICIÓN TOTAL DE VISTAS DUPLICADAS, AMPLIACIONES O PLANOS LADO A LADO)
  const strictSinglePlanMandate = `MANDATORY SINGLE-DRAWING RULE (NEVER DUPLICATE OR SPLIT):
1. The generated image MUST CONTAIN EXACTLY ONE (1) SINGLE UNIFIED APARTMENT FLOOR PLAN centered cleanly on the canvas.
2. ABSOLUTE PROHIBITION OF MULTIPLE VIEWS OR DUPLICATED ROOMS:
   - NEVER draw two plans side-by-side.
   - NEVER draw a separate zoomed-in view, detail crop, or enlarged duplicate of the living room, salon, or any other room next to the main floor plan.
   - DO NOT split the canvas into two sections.
   - Every room must appear EXACTLY ONCE in the entire image, unified inside the continuous perimeter of the apartment.
3. Center the single apartment floor plan cleanly on a solid neutral white background.`;

  // CLÁUSULA CRÍTICA: IDENTIFICACIÓN Y MOBILIARIO DE ESTANCIAS (CON ESCALA MÉTRICA PROPORCIONAL Y SIN TEXTO)
  let roomsIdentificationClause = '';
  if (config.roomMarkers && config.roomMarkers.length > 0) {
    const roomDescriptions = config.roomMarkers.map((marker, idx) => {
      const cat = ROOM_CATEGORIES.find(c => c.id === marker.category);
      const hPos = marker.x < 35 ? 'west' : marker.x > 65 ? 'east' : 'central';
      const vPos = marker.y < 35 ? 'north' : marker.y > 65 ? 'south' : 'middle';
      const specificNotes = marker.notes ? ` with ${marker.notes}` : '';
      const isKitchen = marker.category === 'cocina' || marker.name.toLowerCase().includes('cocina');
      const isBathroomOrToilet =
        marker.category === 'bano_principal' ||
        marker.category === 'aseo_cortesia' ||
        /ba[ñn]o|aseo/i.test(marker.name);
      const isTerraceMarker =
        marker.category === 'terraza_balcon' ||
        /terraza|balc[oó]n|porche|solarium/i.test(marker.name);
      const areaDesc = marker.areaSqMeters && marker.areaSqMeters > 0
        ? ` (${marker.areaSqMeters.toFixed(2)} m² useful area)`
        : '';
      const scaleGuideline = marker.areaSqMeters && marker.areaSqMeters > 0
        ? marker.category === 'dormitorio_principal' || marker.areaSqMeters >= 11
          ? ' fitted with queen/king size bed and nightstands with 80cm circulation clearance'
          : marker.category === 'dormitorio_secundario'
            ? ' fitted with proportional single/compact bed, study desk and wardrobe'
            : marker.category === 'salon_comedor' && marker.areaSqMeters >= 22
              ? ' with generous modular sofa, coffee table, entertainment console, and 6-person dining table'
              : ''
        : '';
      const effectivePromptDesc = isLubensArroyoStyle
        ? isBathroomOrToilet
          ? 'Bathroom / Guest Toilet with medium grey 60x60cm floor (#8E9298), white painted walls, strictly solid pure white (#FFFFFF) shower tray ONLY (NEVER a bathtub), fixed glass screen on large showers / sliding glass screen on small showers, white single-basin sink (1 seno) on a vanity cabinet of exact basin width, and white toilet'
          : isTerraceMarker
            ? 'Exterior Terrace / Balcony with dark grey 60x60cm outdoor porcelain floor (#4B5563), outdoor furniture, and 1.2m clear safety glass enclosure with slim aluminum profile (strictly NO vertical bars)'
            : isKitchen
              ? 'Kitchen with low white base cabinetry ONLY (ABSOLUTELY ZERO upper wall-mounted cabinets, zero hanging cupboards, wall above counter 100% bare empty white wall and full countertop depth unobstructed from top view), continuous light grey countertop (#D1D5DB) and matching island/peninsula countertop (if present), showing ONLY the bare countertop, ceramic cooktop (vitrocerámica), sink (fregadero), and refrigerator (frigorífico) (open kitchen uses continuous oak laminate floor; closed independent kitchen uses 40x40cm light grey porcelain gres tiles #D1D5DB)'
              : (cat?.promptDesc || 'functional room')
        : (cat?.promptDesc || 'functional room');
      const kitchenConstraint = isKitchen
        ? isLubensArroyoStyle
          ? ' (ABSOLUTELY ZERO upper wall-mounted cabinets; bare light grey countertop and island countertop 100% unobstructed from above, showing ONLY cooktop, sink, and refrigerator)'
          : ' (zero upper/tall cabinets, strictly bare clean countertop with solely induction cooktop and sink visible)'
        : '';
      return `Space #${idx + 1} "${marker.name}"${areaDesc} (${hPos}-${vPos}): layout as ${effectivePromptDesc}${scaleGuideline}${specificNotes}${kitchenConstraint}.`;
    }).join(' ');
    roomsIdentificationClause = `Interior furnishing layout: ${roomDescriptions} All furniture must be strictly scaled in realistic ergonomic proportion to each room area (leaving clear 70-80cm circulation paths around beds, doors, and tables). All floors are clean, continuous architectural materials with furniture only.`;
  }
  const is2D = config.cameraAngle === 'plan_2d_furnished';

  // DIRECTIVA CRÍTICA: PROYECCIÓN ORTOGONAL 2D PLANA ESTRICTA (0 GRADOS, SIN PERSPECTIVA)
  const strictOrthographic2dDirective = `CRITICAL MANDATE — STRICT 0-DEGREE FLAT ORTHOGRAPHIC 2D PROJECTION:
1. PURE TOP-DOWN CAD BLUEPRINT: The render MUST BE a completely flat, 2D architectural presentation floor plan with exactly 0 degrees of perspective tilt, zero vanishing lines, zero angled shadows, and zero depth extrusion on furniture or walls.
2. FLAT FURNITURE SYMBOLS: Every piece of furniture (beds, sofas, tables, chairs, sinks, sanitarios) must be rendered as clean, flat, top-down 2D plan symbols as seen in high-end real estate sales dossiers. DO NOT draw 3D perspective volumes or tilted furniture cushions.
3. CRISP ORTHOGONAL WALL EDGES: All structural walls and partitions must have straight, perpendicular, razor-sharp edges without soft gradients or angled wall tops.`;

  // DIRECTIVA ESTRICTA DE ENCUADRE Y PROPORCIÓN ARQUITECTÓNICA (PROTECCIÓN TOTAL CONTRA RECORTES)
  const strictFramingAndOccupancyDirective = `CRITICAL ARCHITECTURAL CAMERA FRAMING & MARGINS (ZERO-CROPPING MANDATE — EL PLANO NUNCA DEBE SALIRSE DE LA IMAGEN):
1. 100% COMPLETE BUILDING FOOTPRINT FIT: The ENTIRE apartment floor plan and ALL of its exterior facade walls, perimeter rooms, bedrooms, bathrooms, corners, balconies, and terraces MUST BE FULLY AND COMPLETELY CONTAINED WITHIN THE CANVAS FRAME.
2. ABSOLUTE PROHIBITION OF CROPPING OR BLEEDING OUTSIDE THE IMAGE:
   - NEVER cut off, clip, or slice ANY perimeter wall, room, bedroom, bed, desk, nightstand, or corner.
   - NEVER let the building boundaries touch or cross the canvas borders.
3. MANDATORY SAFETY MARGINS (PADDING): Always provide a generous, balanced, uniform pure white (#FFFFFF) breathing margin around all four edges (at least 8% to 12% white space margin on top, bottom, left, and right sides).
4. The floor plan must be perfectly centered on the solid white canvas with ample clearance on all sides, ensuring zero parts of the home are cut off or spill outside the frame.
5. DO NOT generate secondary drawings, zoomed room crops, or filler artwork in margins.`;

  // DIRECTIVA ESTRICTA: NUNCA DIBUJAR TABLAS, LISTAS DE MATERIALES NI CUADROS DE TEXTO EN LA IMAGEN
  const strictNoTablesDirective = `ABSOLUTE PROHIBITION OF GRAPHIC TABLES OR TEXT SCHEDULES: DO NOT render or draw ANY table, chart, list of materials, legend, schedule box, text banner, or spreadsheet in or beside the floor plan. The output image must ONLY contain the pure architectural floor plan and its interior rooms/furniture. Absolutely NO side tables, NO material charts, NO text lists anywhere in the generated image.`;

  // DIRECTIVA ESTRICTA: DETALLE GRÁFICO ARQUITECTÓNICO EXACTO DE ARMARIOS EMPOTRADOS (BARRA Y PERCHAS COMO SIMPLES LÍNEAS CAD)
  const commercialWardrobes2dDirective = `BUILT-IN WARDROBES ARCHITECTURAL STANDARD (ARMARIOS EMPOTRADOS — PERCHAS Y ROPA COMO SIMPLES LÍNEAS RECTAS):
In all bedrooms, dressing areas, and hallway closets, render built-in wardrobes (armarios empotrados) using clean minimalist 2D CAD blueprint presentation:
1. An open rectangular wardrobe compartment flush with adjoining partition walls.
2. A single straight longitudinal hanging rail bar along the center of the wardrobe.
3. HANGING CLOTHES / HANGERS MUST BE RENDERED STRICTLY AS SIMPLE STRAIGHT PARALLEL LINES (simples líneas rectas perpendiculares | | | | | | |).
4. ABSOLUTE PROHIBITION of drawing triangular coat hangers, hanger hooks, diagonal loops, triangles, arrowheads, or complex geometries. DO NOT draw triangular hangers. ONLY draw simple, clean, equidistant straight perpendicular lines across or along the hanging bar to represent hung garments.`;

    // DIRECTIVA CRÍTICA: PROHIBICIÓN TOTAL DE INVENTAR ESPACIOS EN EL FONDO EXTERIOR
  const strictExteriorVoidDirective = `ABSOLUTE EXTERIOR VOID & PURE WHITE BACKGROUND MANDATE (FONDO BLANCO PURO #FFFFFF OBLIGATORIO EN TODOS LOS ESTILOS SIN EXCEPCIÓN):
1. The exterior facade walls (and drawn terrace railing, if any) of the apartment shown in the reference blueprint define the absolute boundary of the home.
2. The ENTIRE canvas area OUTSIDE these perimeter facade walls MUST ALWAYS be 100% solid, flat, uniform PURE CHALK WHITE (#FFFFFF / RGB 255,255,255) background with zero drawings and zero tinting.
3. ABSOLUTE PROHIBITION OF NON-WHITE BACKGROUNDS: NEVER render off-white, cream, ivory, beige, alabaster, sand, warm paper, light grey, medium grey, dark grey, charcoal, colored studio backdrops, sky, grass, ground planes, gradients, vignettes, or cast drop shadows onto the outer canvas background — regardless of the chosen interior style, color palette, or lighting preset.
4. The selected interior style and color palette apply STRICTLY AND EXCLUSIVELY INSIDE the apartment perimeter walls, NEVER to the outer canvas background.
5. ABSOLUTELY DO NOT invent wraparound terraces, side balconies, exterior decks, gardens, patio chairs, outdoor tables, or exterior furniture in the margins outside the apartment walls.`;

  const hasMarkers = Boolean(config.roomMarkers && config.roomMarkers.length > 0);
  const hasTerraceMarker = hasMarkers && config.roomMarkers!.some(
    m => m.category === 'terraza_balcon' || /terraza|balc[oó]n|porche|solarium/i.test(m.name)
  );
  const terraceDirective = hasTerraceMarker
    ? `Terrace flooring: ${selectedTerraceFloor.promptKeyword}. Render ONLY the terrace boundary clearly drawn inside the blueprint.`
    : hasMarkers
      ? `STRICT PROHIBITION OF EXTERIOR TERRACES OR BALCONIES: This residence has NO terrace or balcony. DO NOT invent, draw, or render ANY outdoor terrace, balcony, veranda, deck, patio, or outdoor furniture anywhere. All areas outside exterior walls MUST REMAIN 100% PURE EMPTY WHITE BACKGROUND.`
      : `Terrace flooring (ONLY if a terrace or balcony is explicitly drawn inside the source blueprint): ${selectedTerraceFloor.promptKeyword}. Never invent terraces outside the drawn footprint; all exterior areas outside the walls MUST remain 100% pure empty white background.`;

  // MANDATO DE FIDELIDAD ESTRUCTURAL 1:1 (CALCO INMUTABLE Y PRESERVACIÓN DE TABIQUES Y PUERTAS)
  const strictFidelityMandate = config.strictBlueprintFidelity !== false
    ? `CRITICAL ARCHITECTURAL MANDATE — ZERO-HALLUCINATION 1:1 BLUEPRINT FIDELITY & DOORWAY WALL LOCK:
1. TRACE EVERY WALL AND PARTITION 1:1: Every exterior wall AND every thin interior partition wall enclosing bedrooms, corridors, bathrooms, kitchen, and living room is 100% FIXED.
2. DOORWAY & PARTITION INTEGRITY (NEVER DELETE WALLS NEXT TO DOORS): CAD quarter-circle door swing arcs represent a hinged door leaf framed inside a CONTINUOUS solid partition wall on both sides. NEVER erase, shorten, break, or open up any bedroom, corridor, bathroom, living room, or kitchen partition wall beside a doorway swing! Keep every doorway jamb solid and draw every hinged door cleanly.
3. FIXTURE & PLUMBING ANCHOR (ZERO SWAPS): Keep kitchen cabinetry runs, kitchen sink, ceramic cooktop, bathroom toilets, washbasins, showers, and built-in wardrobe bays in their EXACT CAD coordinates and alignment (strictly NEVER swap cooktop and sink positions, and NEVER alter room shapes).
4. ZERO HALLUCINATIONS: Do not add chamfered corners, do not invent extra terraces or balconies, and keep the apartment footprint strictly 1:1 with the CAD blueprint.`
    : `Maintain overall architectural layout, interior partition walls, doorways, and room boundaries from the reference blueprint.`;

  // MANDATO DE MOBILIARIO SEGÚN OPCIÓN DE USUARIO
  const furnitureMandate = config.removeOriginalFurniture === false
    ? `FURNITURE FIDELITY (CONSERVAR MOBILIARIO CAD ORIGINAL): Render textures and finishes DIRECTLY over the exact CAD furniture symbols, fixtures, kitchen sink, cooktop, beds, sofas, and dining table without moving them.`
    : `FURNITURE ALIGNMENT: Furnish every room cleanly matching the main CAD furniture orientation and scale (respecting beds, sofa, dining table, kitchen bar, sink, and cooktop anchor positions from the CAD drawing while keeping 70-80cm clear paths).`;

  const cleanedStyleDna =
    config.styleDnaPrompt && config.styleDnaVersion === 3
      ? config.styleDnaPrompt.trim()
      : '';
  const styleDnaDirective = cleanedStyleDna
    ? `NON-SPATIAL CALIBRATED STYLE FINISH (REPLICATE THIS EXACT WALL HEX, WOOD FINISH, MATERIAL PALETTE & LIGHTING MOOD — NEVER COPY ANY OTHER PLAN'S LAYOUT): ${cleanedStyleDna}`
    : '';
  const cleanedExtraDetails = config.extraDetails
    ? config.extraDetails
        .replace(/cuadro\s*(de)?\s*(superficies?|materiales?)/gi, '')
        .replace(/tabla\s*(de)?\s*(superficies?|materiales?)/gi, '')
        .trim()
    : '';

  // DIRECTIVA ESTRICTA PARA ESTILO VECTORIAL COMERCIAL (se suprimen acabados propios si calidades Lubens Arroyo está blindado)
  const isVectorialStyle = !isLubensArroyoStyle && config.interiorStyle === 'estilo_vectorial';
  const vectorBrochureDirective = isVectorialStyle ? `CRITICAL MANDATE — ESTILO VECTORIAL COMMERCIAL BROCHURE GRAPHICS (ESTILO VECTORIAL REAL ESTATE DOSSIER):
1. STRUCTURAL WALLS: ALL structural exterior walls and interior partitions MUST be rendered as SOLID OPAQUE DARK NAVY BLUE (#0B253A) or ARCHITECTURAL TECHNICAL BLUE (#1E3A8A). Walls must have crisp, razor-sharp straight vector boundaries with zero internal textures, zero noise, and zero gradients.
2. FLOORS (LIVING ROOM, BEDROOMS, HALLS): 100% PURE UNBROKEN SOLID WHITE (#FFFFFF). Absolutely zero wood grain, zero concrete noise, zero shadows, zero glare.
3. FURNITURE SILHOUETTES: All interior furniture (beds, sofas, coffee tables, dining tables, chairs, nightstands) must be rendered as minimalist 2D flat vector silhouettes filled with soft warm champagne-beige / sand tone (#EAE6DF) and bounded by a clean, thin 1px dark contour stroke.
4. BATHROOMS: Pristine white floor surface with a very subtle, thin light-grey 60x60 orthogonal tile grid. Pure solid white rectangular shower tray with a clean transparent glass screen line.
5. KITCHEN: Solid clean white base countertop with strictly the induction cooktop (vitrocerámica) and sink (fregadero) delineated. 100% bare uncluttered worktop. If the kitchen is open-plan or integrated into the living room, it shares the exact same continuous pure white floor as the living room.
6. TERRACE: Warm sand-colored porcelain tiles (#B8ACA0) or clean horizontal slatted exterior wood decking.
7. CAD DOORS: Thin clean 90-degree radial door swing arcs flush with partition openings.
8. WARDROBES & CLOTHES HANGERS (ARMARIOS Y PERCHAS): Built-in wardrobes must show a single longitudinal hanging rail with hanging clothes represented STRICTLY AS SIMPLE STRAIGHT PARALLEL TICK LINES (| | | | | |). NEVER draw triangular coat hangers, loops, hooks, or distorted shapes. They must look like clean, simple CAD straight lines only.
9. EXTERIOR CANVAS BACKGROUND: Strictly 100% solid pure white (#FFFFFF / RGB 255,255,255) outside the apartment perimeter walls (zero tint, zero grey, zero cream).
10. PRESENTATION: Clean, professional commercial property brochure vector floor plan (as seen in Edificio NIRA and NUBA Gardens dossiers).` : '';

  // DIRECTIVAS ESTRICTAS PARA ESTILOS PROMOTORES PRYCONSA Y METROVACESA
  const isPryconsaStyle = !isLubensArroyoStyle && config.interiorStyle === 'estilo_pryconsa';
  const pryconsaBrochureDirective = isPryconsaStyle ? `CRITICAL MANDATE — ESTILO PRYCONSA COMMERCIAL BROCHURE GRAPHICS (ESTILO PRYCONSA RESIDENCIAL SANTA VICTORIA / CAMPUS):
1. STRUCTURAL WALLS: All exterior perimeter walls and interior partitions MUST be rendered in solid dark graphite/anthracite (#4A4D52) with crisp, razor-sharp straight vector boundaries.
2. LIVING ROOM, BEDROOMS & CORRIDORS: Warm light blonde natural oak laminate flooring rendered with clear, delicate, continuous VERTICAL PLANK LINES (#F2EAD8) running longitudinally across each room. If the kitchen is open-plan / integrated with the living room, this exact same vertical oak flooring continues seamlessly across the kitchen area.
3. BATHROOMS: Medium neutral cement-grey ceramic tiles (#8E9298) with solid clean white sanitary fixtures and bathtub/shower tray.
4. TERRACE: Warm dusky terracotta/brick tile grid or reddish-wood outdoor decking (#B88D88).
5. WARDROBES: Built-in closets with a single central longitudinal bar and hanging clothes represented STRICTLY AS SIMPLE STRAIGHT PARALLEL LINES (| | | | | |), zero triangles, zero hooks.
6. FURNITURE: Minimalist crisp white 2D vector silhouettes with thin dark outlines.
7. EXTERIOR CANVAS BACKGROUND: Strictly 100% solid pure white (#FFFFFF / RGB 255,255,255) everywhere outside the perimeter walls (never cream, beige, grey, or warm paper).` : '';

  const isMetrovacesaStyle = !isLubensArroyoStyle && config.interiorStyle === 'estilo_metrovacesa';
  const metrovacesaBrochureDirective = isMetrovacesaStyle ? `CRITICAL MANDATE — ESTILO METROVACESA COMMERCIAL BROCHURE GRAPHICS (ESTILO METROVACESA ALYSSA / MESENA 80):
1. STRUCTURAL WALLS: All structural exterior and interior partition walls MUST be rendered in solid dark slate grey (#484C51) with clean, sharp edges.
2. DRY ZONES FLOOR (LIVING ROOM, BEDROOMS, VESTIBULE, HALLWAYS): Continuous, smooth, seamless light alabaster / off-white floor (#F4F5F7) without joints, clean and uniform.
3. WET ZONES SIGNATURE ACCENT TONE (SELLO DISTINTIVO METROVACESA): In closed kitchens (only if fully separated by walls from the salon), laundry/tendedero, and ALL bathrooms, render floor in soft pastel periwinkle blue (#D0D7EC / #CBD4EE). CRITICAL EXCEPTION: If the kitchen is open-plan or integrated into the living room (salón-cocina), it MUST have the EXACT SAME alabaster floor as the living room, with NO blue wash dividing the open living space.
4. FURNITURE: Pristine white 2D vector shapes with thin crisp dark contour lines.
5. DOORS: Thin 2D CAD radial 90-degree arc swing lines.
6. WARDROBES: Simple straight parallel lines for clothes hanging rail, strictly no triangular hangers.
7. EXTERIOR CANVAS BACKGROUND: Strictly 100% solid pure white (#FFFFFF / RGB 255,255,255) everywhere outside the apartment perimeter walls — the light alabaster (#F4F5F7) applies ONLY to interior dry-zone floors, NEVER to the outer canvas background.` : '';

  // DIRECTIVA ESTRICTA INMUTABLE PARA PROMOCIÓN LUBENS ARROYO (ESTILO ÚNICO BLINDADO)
  const lubensArroyoDirective = isLubensArroyoStyle ? `CRITICAL IMMUTABLE MANDATE — LUBENS ARROYO LOCKED ARCHITECTURAL STYLE (ESTILO ÚNICO BLINDADO LUBENS ARROYO — NO ALTERABLE):
1. PERIMETER & INTERIOR WALLS: ALL structural exterior perimeter walls AND all interior partition walls MUST be solid opaque DARK NAVY BLUE (#0B253A) top fill with clean pure white inner painted room faces along crisp vertical low-relief walls and razor-sharp boundaries.
2. FLOORS (LIVING, DINING, BEDROOMS, HALLWAYS): Continuous natural OAK FLOATING LAMINATE flooring (tarima flotante tipo roble claro horizontal) across all living rooms, dining rooms, bedrooms, corridors, and entrance halls.
3. KITCHEN FLOOR (OPEN vs. CLOSED RULE):
   - If the kitchen is open-plan / integrated with the living room, the kitchen area MUST use the EXACT SAME continuous oak floating laminate flooring as the living room with zero threshold or material change.
   - If the kitchen is an independent closed separate room (not open/joined to the living room), the kitchen floor MUST NEVER be oak laminate — strictly use square 40x40cm LIGHT GREY porcelain gres tiles (#D1D5DB) with crisp thin grout joints.
4. KITCHEN COUNTERTOP & CABINETS (PROHIBICIÓN ABSOLUTA DE MUEBLES SUPERIORES):
   - ONLY low base kitchen units in pure WHITE (#FFFFFF) underneath the countertop — STRICTLY ZERO upper wall-mounted cabinets (muebles superiores), zero hanging cupboards, zero upper wall boxes, zero wall shelves, and zero range hoods. The wall behind the kitchen above the counter is 100% bare empty white wall, and the FULL depth of the countertop is completely unobstructed from above.
   - Countertop is smooth continuous bare LIGHT GREY (#D1D5DB). If there is a kitchen island or peninsula, render ONLY the island/peninsula with the exact same bare LIGHT GREY countertop (#D1D5DB) and low white base.
   - ONLY the bare countertop, island countertop (if any), ceramic/induction cooktop (vitrocerámica), sink (fregadero), and single refrigerator (frigorífico) are visible in their exact CAD positions; zero upper cabinets and zero other appliances or clutter.
5. BATHROOMS & GUEST TOILETS (BAÑOS Y ASEOS — CERO BAÑERAS):
   - Floor in ALL bathrooms and guest toilets: MEDIUM GREY 60x60cm porcelain gres tiles (#8E9298) with subtle thin grout grid.
   - Bathroom & guest toilet walls (interior wall surfaces): WHITE painted walls.
   - SHOWER TRAYS ONLY (NO BATHTUBS IN ANY CASE): Every bathing area MUST be a solid PURE WHITE (#FFFFFF) flat walk-in shower tray. NEVER render a bathtub (bañera) under any circumstance, even if the CAD drawing depicts one — convert every bath area to a pure white shower tray.
   - SHOWER SCREENS: Large shower trays have a FIXED clear glass screen (mampara fija); small shower trays have a SLIDING clear glass screen (mampara corredera).
   - SANITARY FIXTURES & WASHBASINS: ALL toilets/sanitary ware are pure WHITE (#FFFFFF). ALL washbasins are SINGLE-BASIN (1 seno) white sinks mounted on a vanity cabinet matching the exact width of the basin (mueble del tamaño del lavabo).
6. DOORS & BUILT-IN WARDROBES: ALL passage doors AND ALL built-in wardrobe doors are pure WHITE with crisp thin white 90-degree swing arcs. Inside wardrobes show strictly straight vertical parallel CAD hanger lines (| | | | | |) OR clean closed white cabinet doors — ABSOLUTE PROHIBITION of triangular or zig-zag (/\\/\\/\\) coat hangers.
7. WINDOWS: ALL windows are ANTHRACITE GREY (gris antracita RAL 7016, #2B303A) tilt-and-turn casement windows (oscilobatientes), each clearly divided into ONE FIXED glass panel and ONE OPERABLE tilt-and-turn leaf (una parte fija y otra móvil).
8. TERRACE / BALCONY (ONLY IF PRESENT ON BLUEPRINT):
   - Terrace floor: NEUTRAL/DARK GREY 60x60cm outdoor porcelain tiles (#4B5563 / #6B7280).
   - Terrace enclosure: 1.2m tall clear TEMPERED SAFETY GLASS railing with a slim ALUMINUM profile (cerramiento de cristal de seguridad de 1,2m con perfil de aluminio). ABSOLUTE PROHIBITION of vertical bars (barrotes), balusters, grilles, or masonry parapets.
9. EXTERIOR CANVAS BACKGROUND: Strictly 100% solid pure white (#FFFFFF / RGB 255,255,255) outside the apartment perimeter walls.
10. GRAPHIC & FURNITURE STYLING: ${
    config.interiorStyle === 'estilo_lubens_arroyo'
      ? 'Soft warm sand-greige (#D6CFC7) linen sectional sofas, lounge chairs, and upholstered bed headboards, crisp stone-white bedding, natural brushed oak dining/coffee tables and TV console, subtle warm late-afternoon diagonal daylight shadows across rooms — keeping every locked Lubens Arroyo material above 100% immutable.'
      : `Render furniture silhouettes, decor textiles, and line styling matching "${selectedStyle.label}" and color mood "${selectedPalette.label}", WITHOUT overriding or altering ANY locked Lubens Arroyo walls, floors, doors, windows, kitchen, bathroom, or terrace specifications above.`
  }` : '';

  const hasSpecificBrochureStyle = isLubensArroyoStyle || isVectorialStyle || isPryconsaStyle || isMetrovacesaStyle;
  const strictStyleConsistencyMandate = 'CRITICAL ARCHITECTURAL CONSISTENCY & BRANDING ANCHOR: Exactly replicate the established style palette, line weights, wall fill color, and material finishes across all floor plans of this project. Absolute zero stylistic drift, zero creative reinterpretation, and zero material substitutions between floor plans.';

  const lightingPrompt2D = config.furnitureShadows === false
    ? 'Flat even catalog lighting with crisp zero drop shadows under furniture.'
    : 'Subtle soft ambient contact shadows directly beneath furniture only (never tinting the outer white canvas).';

  const lightingPrompt3D = config.lighting === 'night_architectural'
    ? 'Interior architectural evening lighting with warm recessed ceiling spots and table lamps illuminating rooms from within, keeping the outer surrounding canvas background strictly pure #FFFFFF white.'
    : config.lighting === 'golden_hour'
    ? 'Warm late-afternoon golden sunlight entering diagonally through exterior windows with soft interior shadows, keeping the outer surrounding canvas background strictly pure #FFFFFF white.'
    : config.lighting === 'ambient_studio'
    ? 'Even, neutral architectural catalog studio illumination with balanced soft interior shadows, keeping the outer surrounding canvas background strictly pure #FFFFFF white.'
    : 'Warm soft natural daylight streaming through exterior windows with gentle interior ambient occlusion, keeping the outer surrounding canvas background strictly pure #FFFFFF white.';

  const brochure3dDirective = isLubensArroyoStyle
    ? '3D Architectural Palette (Lubens Arroyo Locked Standard): Solid dark navy blue (#0B253A) cut exterior and interior walls, natural oak floating laminate flooring across living/bedrooms/open kitchen (and square 40x40cm light grey porcelain gres #D1D5DB if kitchen is closed/independent), low white base kitchen units ONLY (ABSOLUTELY ZERO upper wall-mounted cabinets, wall above counter 100% bare white, full countertop depth unobstructed from above) with continuous light grey countertop (#D1D5DB) and matching island/peninsula countertop showing solely bare countertop, cooktop, sink, and refrigerator, medium grey 60x60cm bathroom/toilet floors with white painted walls, pure white (#FFFFFF) shower trays ONLY (zero bathtubs anywhere, fixed glass screen on large showers / sliding glass screen on small showers), white toilets and single-basin sinks on exact-width vanity cabinets, pure white passage and wardrobe doors, anthracite grey tilt-and-turn windows (1 fixed + 1 operable leaf), and dark grey 60x60cm terrace floor enclosed by 1.2m clear safety glass with slim aluminum profile (no bars).'
    : isVectorialStyle
    ? '3D Architectural Palette (Vectorial Brochure Translation): Solid dark navy blue (#0B253A) cut walls, crisp pure white matte flooring (#FFFFFF), warm champagne-beige (#EAE6DF) upholstered 3D furniture, subtle light-grey bathroom tiles with pure white shower tray, and sand-toned terrace decking.'
    : isPryconsaStyle
    ? '3D Architectural Palette (Pryconsa Translation): Solid dark graphite (#4A4D52) cut walls, light natural blonde oak plank flooring (#F2EAD8), medium neutral grey bathroom ceramic tiles (#8E9298) with pure white shower tray, warm terracotta terrace tiles (#B88D88), and crisp white contemporary 3D furniture.'
    : isMetrovacesaStyle
    ? '3D Architectural Palette (Metrovacesa Translation): Solid dark slate (#484C51) cut walls, smooth light alabaster flooring (#F4F5F7) in living rooms and bedrooms, soft pastel periwinkle blue (#D0D7EC) flooring strictly in closed kitchens/bathrooms/laundry with pure white shower tray, and clean white minimalist 3D furniture.'
    : '';

  if (is2D) {
    return [
      `Clean top-down 2D architectural presentation floor plan rendered strictly from the reference blueprint layout.`,
      `Zero perspective distortion, completely flat 2D graphic catalog floor plan with furniture symbols placed in top view.`,
      strictStyleConsistencyMandate,
      strictOrthographic2dDirective,
      lubensArroyoDirective,
      vectorBrochureDirective,
      pryconsaBrochureDirective,
      metrovacesaBrochureDirective,
      strictFidelityMandate,
      furnitureMandate,
      strictSinglePlanMandate,
      strictExtractOnlyPlanDirective,
      strictFramingAndOccupancyDirective,
      strictNoTextInRoomsDirective,
      roomsIdentificationClause,
      commercialWardrobes2dDirective,
      !hasSpecificBrochureStyle ? `Interior style (applied ONLY inside the apartment rooms): ${selectedStyle.label}.` : '',
      !hasSpecificBrochureStyle ? `WALL FILL COLOR MANDATE (TOP PRIORITY — OVERRIDES ROOM DECOR PALETTE): Paint ALL interior partition walls strictly in ${selectedInteriorWall.promptKeyword} and ALL exterior perimeter walls strictly in ${selectedExteriorWall.promptKeyword}.` : '',
      !hasSpecificBrochureStyle ? `Flooring living & bedrooms: ${selectedLivingFloor.label}.` : '',
      !hasSpecificBrochureStyle ? `Kitchen flooring: ${kitchenFloorPrompt}.` : '',
      !hasSpecificBrochureStyle ? `Kitchen countertop: ${selectedCountertop.promptKeyword}.` : '',
      kitchenRuleDirective,
      kitchenMinimalistRule,
      !hasSpecificBrochureStyle ? `Bathrooms flooring: ${selectedBathGres60.promptKeyword}.` : '',
      `${showerTrayRule}`,
      !hasSpecificBrochureStyle ? terraceDirective : '',
      isLubensArroyoStyle
        ? 'TERRACE ENCLOSURE 2D GRAPHIC (LUBENS ARROYO LOCKED): Whenever a terrace or balcony exists, draw its floor in dark grey 60x60cm (#4B5563) and its perimeter enclosure strictly as a slim, clean 1.2m clear safety glass line with a sleek aluminum profile (never vertical bars/barrotes, never thick masonry parapet).'
        : `${IMMUTABLE_TERRACE_ENCLOSURE_DIRECTIVE} In 2D plan view, draw any existing terrace/balcony perimeter railing strictly as a slim, clean clear-glass line with a thin dark steel profile handrail (never thick opaque masonry wall, never vertical bars or barred grille).`,
      strictExteriorVoidDirective,
      isLubensArroyoStyle
        ? 'Windows (Lubens Arroyo): Anthracite grey (#2B303A) tilt-and-turn windows with one fixed leaf and one operable leaf.'
        : `Windows: ${selectedWindowType.promptKeyword} in ${selectedWindowFinish.promptKeyword}.`,
      isLubensArroyoStyle
        ? 'Doors & wardrobes (Lubens Arroyo): Pure white satin passage doors and white built-in wardrobe doors.'
        : `Doors & wardrobes: ${selectedDoor.promptKeyword}.`,
      !hasSpecificBrochureStyle ? `Color scheme (applied strictly inside the apartment interior only, NEVER on the outer white background): ${selectedPalette.promptKeyword}.` : '',
      lightingPrompt2D,
      styleDnaDirective,
      cleanedExtraDetails ? `Extra notes: ${cleanedExtraDetails}.` : '',
      strictNoTablesDirective,
      `High-end architectural presentation graphics with clean, pristine, unbroken floor surfaces, top-view furniture, and a 100% pure solid white (#FFFFFF / RGB 255,255,255) outer background outside the perimeter walls.`
    ].filter(Boolean).join(' ');
  }
  // Vista 3D / Cenital 90° Realista
  let angleDesc = '3D isometric cutaway dollhouse maquette view (45-degree axonometric angle)';
  const isCenital90 = config.cameraAngle === 'cenital_90';
  if (isCenital90) {
    angleDesc = 'Strictly vertical top-down 90-degree architectural floor plan view with subtle crisp low-relief cut walls (ZERO perspective tilt, ZERO camera angle lean, preserving every thin interior partition wall and doorway jamb continuously from corner to corner)';
  } else if (config.cameraAngle === 'isometric_cutaway') {
    angleDesc = 'Sectional 3D cutaway architectural perspective';
  } else if (config.cameraAngle === 'isometric_45') {
    const orientation = config.isometricOrientation || 'south_west';
    const rot = typeof config.isometricRotationAngle === 'number' ? config.isometricRotationAngle : 0;

    let directionStr = 'viewed from the South-West corner (standard front-left axonometric vantage point)';
    if (orientation === 'south_east' || rot === 90) {
      directionStr = 'viewed from the South-East corner (front-right axonometric vantage point looking across rooms toward back-left)';
    } else if (orientation === 'north_east' || rot === 180) {
      directionStr = 'viewed from the North-East corner (rear-right axonometric vantage point looking across rooms toward front-left)';
    } else if (orientation === 'north_west' || rot === 270) {
      directionStr = 'viewed from the North-West corner (rear-left axonometric vantage point looking across rooms toward front-right)';
    } else if (orientation === 'south') {
      directionStr = 'viewed from direct South front elevation angle';
    } else if (orientation === 'east') {
      directionStr = 'viewed from direct East side elevation angle';
    } else if (orientation === 'north') {
      directionStr = 'viewed from direct North rear elevation angle';
    } else if (orientation === 'west') {
      directionStr = 'viewed from direct West side elevation angle';
    } else if (rot !== 0) {
      directionStr = `axonometric viewpoint rotated ${rot} degrees clockwise around vertical axis`;
    }

    angleDesc = `3D isometric cutaway dollhouse maquette view (45-degree axonometric angle, ${directionStr})`;
  }
  return [
    `Transform this clean architectural blueprint into ${isCenital90 ? 'a crisp architectural top-down presentation plan' : `an ultra-realistic ${angleDesc}`}.`,
    isCenital90 ? angleDesc : '',
    strictStyleConsistencyMandate,
    lubensArroyoDirective,
    strictFidelityMandate,
    furnitureMandate,
    strictSinglePlanMandate,
    strictExtractOnlyPlanDirective,
    strictFramingAndOccupancyDirective,
    strictNoTextInRoomsDirective,
    roomsIdentificationClause,
    isCenital90
      ? `Low-relief crisp architectural cut walls with razor-sharp vertical edges (NEVER collapse or erase bedroom/corridor/kitchen partition walls next to doorways).`
      : `Walls cut cleanly at 1.2m height showing interior rooms, furniture, and daylight.`,
    brochure3dDirective,
    !hasSpecificBrochureStyle ? `WALL FILL COLOR MANDATE (TOP PRIORITY — OVERRIDES ROOM DECOR PALETTE): Paint ALL interior partition walls strictly in ${selectedInteriorWall.promptKeyword} and ALL exterior perimeter walls strictly in ${selectedExteriorWall.promptKeyword}.` : '',
    !hasSpecificBrochureStyle ? `Interior style (applied STRICTLY inside the apartment rooms only, NEVER on the outer background): ${selectedStyle.promptKeyword}.` : '',
    !hasSpecificBrochureStyle ? `Living room & bedrooms flooring: ${selectedLivingFloor.label}.` : '',
    !hasSpecificBrochureStyle ? `Kitchen flooring: ${kitchenFloorPrompt}.` : '',
    !isLubensArroyoStyle ? `Kitchen countertop work surfaces: ${selectedCountertop.promptKeyword}.` : '',
    kitchenRuleDirective,
    kitchenMinimalistRule,
    !hasSpecificBrochureStyle ? `Bathrooms flooring: ${selectedBathGres60.promptKeyword}.` : '',
    `${showerTrayRule}`,
    !hasSpecificBrochureStyle ? `Terrace flooring: ${selectedTerraceFloor.promptKeyword}.` : '',
    !isLubensArroyoStyle ? IMMUTABLE_TERRACE_ENCLOSURE_DIRECTIVE : '',
    strictExteriorVoidDirective,
    isLubensArroyoStyle
      ? 'Windows (Lubens Arroyo): Anthracite grey (#2B303A) tilt-and-turn windows with one fixed leaf and one operable leaf.'
      : `Windows: ${selectedWindowType.promptKeyword} with ${selectedWindowFinish.promptKeyword}.`,
    isLubensArroyoStyle
      ? 'Doors & wardrobes (Lubens Arroyo): Pure white satin interior passage doors and white built-in wardrobe doors.'
      : `Doors: ${selectedDoor.promptKeyword}.`,
    commercialWardrobes2dDirective,
    !hasSpecificBrochureStyle ? `Color palette (applied strictly inside the apartment interior only, NEVER tinting the outer pure white background): ${selectedPalette.promptKeyword}.` : '',
    lightingPrompt3D,
    config.furnitureShadows === false ? 'Minimal crisp lighting without heavy drop shadows under furniture.' : '',
    styleDnaDirective,
    cleanedExtraDetails ? `Client details: ${cleanedExtraDetails}.` : '',
    strictNoTablesDirective,
    isCenital90
      ? `Clean high-definition commercial real estate architectural dossier render isolated cleanly on a 100% pure solid white (#FFFFFF / RGB 255,255,255) outer background, preserving 100% continuous partition walls, doorway swings, exact CAD kitchen fixture positions, unbroken floors, and zero text.`
      : `Unreal Engine 5 archviz render quality isolated cleanly as a cutout on a 100% pure solid white (#FFFFFF / RGB 255,255,255) background (strictly NO studio grey floor, NO tinted backdrop, NO outer ground plane, NO sky, NO exterior cast shadows outside the perimeter walls), crisp geometry, clean photorealistic textures, unbroken seamless floors with furniture only, ${isLubensArroyoStyle ? 'Lubens Arroyo kitchens strictly showing ONLY bare light grey countertop, island countertop (if any), cooktop, sink, and refrigerator with ZERO upper wall-mounted cabinets.' : 'kitchens strictly showing solely the ceramic cooktop and sink with bare pristine countertops.'}`
  ].filter(Boolean).join(' ');
}

/**
 * Analiza un comando en lenguaje natural (ej. "el suelo de la estancia 8 es de parquet")
 * e identifica automáticamente si hace referencia a una estancia concreta por número o nombre.
 */
export function parseTargetedRoomFromText(
  text: string,
  markers: RoomMarker[]
): {
  matchedMarker: RoomMarker | null;
  roomIndex: number | null;
  cleanNotes: string;
} {
  const normalized = text.toLowerCase().trim();

  // 1. Buscar número de estancia: "estancia 8", "estancia #8", "habitacion 3", "#8", etc.
  const numMatch =
    normalized.match(/(?:estancia|habitaci[oó]n|cuarto|espacio|zona|dormitorio)\s*(?:n[ºo°]?\s*)?#?(\d+)/i) ||
    normalized.match(/#(\d+)/);

  if (numMatch) {
    const targetIdx = parseInt(numMatch[1], 10) - 1; // 1-indexado a 0-indexado
    if (targetIdx >= 0 && targetIdx < markers.length) {
      return {
        matchedMarker: markers[targetIdx],
        roomIndex: targetIdx,
        cleanNotes: text.replace(/(?:en\s+la\s+|el\s+)?(?:estancia|habitaci[oó]n|espacio)\s*#?\d+\s*(?:es|de|:)?/gi, '').trim()
      };
    }
  }

  // 2. Buscar por nombre exacto de estancia registrado en el plano
  for (let i = 0; i < markers.length; i++) {
    const markerName = markers[i].name.toLowerCase();
    if (markerName && normalized.includes(markerName)) {
      return {
        matchedMarker: markers[i],
        roomIndex: i,
        cleanNotes: text
      };
    }
  }

  // 3. Buscar por palabras clave de categorías habituales
  const categoryKeywords: { [key: string]: string[] } = {
    salon_comedor: ['salón', 'salon', 'comedor'],
    cocina: ['cocina'],
    dormitorio_principal: ['dormitorio principal', 'suite'],
    dormitorio_secundario: ['dormitorio', 'habitación', 'habitacion'],
    bano_principal: ['baño', 'bano', 'baño principal'],
    aseo_cortesia: ['aseo', 'toilet'],
    terraza_balcon: ['terraza', 'balcón', 'balcon']
  };

  for (let i = 0; i < markers.length; i++) {
    const cat = markers[i].category;
    const keywords = categoryKeywords[cat] || [];
    if (keywords.some((k) => normalized.includes(k))) {
      return {
        matchedMarker: markers[i],
        roomIndex: i,
        cleanNotes: text
      };
    }
  }

  return {
    matchedMarker: null,
    roomIndex: null,
    cleanNotes: text
  };
}

/**
 * Construye un prompt especializado para corrección puntual / refinamiento Image-to-Image.
 * Le indica a Gemini que debe PRESERVAR el 100% del render actual salvo la orden específica.
 */
export function buildTargetedCorrectionPrompt(
  config: RenderConfig,
  correctionInstruction: string,
  matchedMarker?: RoomMarker | null,
  roomIndex?: number | null,
  defectMark?: DefectMark | null,
  hasBinaryMask?: boolean
): string {
  let roomContext = '';
  if (matchedMarker && typeof roomIndex === 'number') {
    const hPos =
      matchedMarker.x < 35
        ? 'left / west section'
        : matchedMarker.x > 65
        ? 'right / east section'
        : 'central area';
    const vPos =
      matchedMarker.y < 35
        ? 'upper / north part'
        : matchedMarker.y > 65
        ? 'lower / south part'
        : 'middle area';
    roomContext = `CRITICAL FOCUS: The targeted area is Space #${roomIndex + 1} ("${matchedMarker.name}") located at the ${hPos}, ${vPos} of the layout.`;
  }

  let defectLocationClause = '';
  if (defectMark) {
    const xRound = Math.round(defectMark.x);
    const yRound = Math.round(defectMark.y);
    const hPos = xRound < 35 ? 'left / west section' : xRound > 65 ? 'right / east section' : 'central horizontal section';
    const vPos = yRound < 35 ? 'upper / north section' : yRound > 65 ? 'lower / south section' : 'middle vertical section';
    const roomDesc = defectMark.roomName ? ` inside/near "${defectMark.roomName}"` : '';
    defectLocationClause = `CRITICAL DEFECT LOCATION (VISUALLY MARKED BY USER): The user has pointed out a flaw/defect at coordinates horizontal: ${xRound}%, vertical: ${yRound}% (${hPos}, ${vPos})${roomDesc}. FOCUS THE CORRECTION ON THIS EXACT SPOT.`;
  }

  let maskClause = '';
  if (hasBinaryMask) {
    maskClause = `CRITICAL BINARY MASK INSTRUCTIONS (PRECISE INPAINTING): You are provided with a black-and-white MASK image alongside the BASE RENDER image. TASK: Apply the requested modification ("${correctionInstruction}") STRICTLY AND EXCLUSIVELY inside the WHITE areas of the mask. The BLACK areas of the mask are 100% PROTECTED AND MUST REMAIN COMPLETELY UNCHANGED, preserving their exact walls, colors, furniture, and lighting. Seamlessly blend the modified white region into the surrounding black areas.`;
  }

  const isLubensArroyoCorrection =
    config.calidadesMode === 'lubens_arroyo' ||
    (config.interiorStyle as string) === 'estilo_lubens_arroyo' ||
    (config.colorPalette as string) === 'lubens_arroyo_oficial';

  return [
    `IMAGE-TO-IMAGE TARGETED ARCHITECTURAL RETOUCH AND EDITING:`,
    `You are editing the provided architectural 3D render image.`,
    maskClause,
    defectLocationClause,
    `USER MODIFICATION COMMAND (MUST BE APPLIED CLEARLY): "${correctionInstruction}".`,
    roomContext,
    `ABSOLUTE PRESERVATION MANDATE: Strictly preserve 100% of the existing camera angle, lighting, 1.2m cutaway wall heights, structural layout, and the flooring, partitions, and furniture in ALL OTHER ROOMS of the house that are not mentioned. Do NOT re-imagine or alter unrelated areas.`,
    `Seamlessly integrate the requested change into the interior style (${config.interiorStyle || 'contemporary'}) with high archviz realism.`,
    isLubensArroyoCorrection
      ? `LUBENS ARROYO IMMUTABLE SPECIFICATION: Keep dark navy blue (#0B253A) walls, oak laminate flooring (and 40x40cm light grey porcelain gres #D1D5DB strictly in independent closed kitchens), low white base kitchen units ONLY with ABSOLUTELY ZERO upper wall-mounted cabinets (wall above counter 100% bare white, full countertop depth unobstructed from above) and bare light grey countertop (#D1D5DB, same on island/peninsula) showing solely bare countertop, cooktop, sink, and refrigerator, medium grey 60x60cm bathroom floors with white painted walls, pure white shower trays ONLY (ZERO bathtubs), fixed glass screen on large showers / sliding screen on small showers, white toilets and single-basin sinks on exact-width vanity cabinets, white passage & wardrobe doors, anthracite tilt-and-turn windows (1 fixed + 1 operable leaf), and dark grey 60x60cm terrace with 1.2m clear safety glass & aluminum profile (no bars).`
      : `KITCHEN STANDARD: In all kitchens, strictly ensure ONLY the ceramic cooktop (vitrocerámica) and the sink (fregadero) are visible, and the rest is strictly bare, clean countertop with zero other appliances, zero refrigerators, and zero clutter.`,
    isLubensArroyoCorrection ? '' : IMMUTABLE_TERRACE_ENCLOSURE_DIRECTIVE,
    `SURFACE FINISHES: All room floors are seamless, continuous, pristine surfaces with furniture only. No typography or printed labels anywhere on the floor surfaces.`,
    `CAMERA & CANVAS OCCUPANCY: Ensure the entire floor plan fits comfortably within the frame with generous, 100% pure solid white (#FFFFFF / RGB 255,255,255) margins around all perimeter walls (zero off-white, cream, grey, or colored outer background), ensuring no walls, rooms, or furniture touch or spill outside the image borders.`,
    `MANDATORY ZERO-CROPPING RULE: Never crop or cut off any room, bed, desk, or perimeter wall.`,
    `Photorealistic archviz quality, crisp geometry, clean textures, Unreal Engine 5 rendering fidelity.`
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * Añade una pequeña variación de entropía y token temporal para evitar respuestas cacheadas en Gemini
 */
export function appendPromptVariation(basePrompt: string, _forceEntropy = false): string {
  // Deterministic prompt output - suppresses random entropy variations and timestamps to guarantee 100% stylistic consistency across successive renders
  return basePrompt.trim();
}

/**
 * Envuelve el prompt arquitectónico con instrucciones multimodales estrictas
 * cuando se adjunta una segunda imagen (IMAGE 2) como Referencia Maestra de Estilo visual.
 */
export function buildBatchAnchoredPrompt(basePrompt: string, hasStyleReferenceImage: boolean): string {
  if (!hasStyleReferenceImage) {
    return basePrompt.trim();
  }
  return [
    `DUAL-IMAGE BATCH STYLE LOCK (ANCLAJE VISUAL OBLIGATORIO — MÁXIMA PRIORIDAD DE ESTILO):`,
    `- IMAGE 1 (FIRST IMAGE): The target architectural floor plan blueprint to render. 100% of the walls, partitions, structural geometry, doors, windows, room boundaries, terrace shapes, and room count MUST come EXCLUSIVELY from IMAGE 1 with exact 1:1 structural trace.`,
    `- IMAGE 2 (SECOND IMAGE): The APPROVED GRAPHIC STYLE MASTER REFERENCE for this real estate promotion. DO NOT copy any room shape, wall position, or apartment layout from IMAGE 2.`,
    `- VISUAL PRECEDENCE OF IMAGE 2: IMAGE 2 overrides any subtle prose ambiguity. You MUST replicate 100% IDENTICALLY the visual graphic language of IMAGE 2 onto IMAGE 1's geometry: exact wall fill color and line thickness, exact wood/flooring color tone and plank scale/direction, exact bathroom tile color and texture, exact pure white shower tray contrast, exact kitchen counter rendering, exact furniture illustration style (2D flat vector vs 3D depth, line weight, shading, palette, sofa/bed/table styling), camera angle, lighting, and 100% pure solid white (#FFFFFF / RGB 255,255,255) exterior margins outside the perimeter walls.`,
    `- Both IMAGE 2 and your output for IMAGE 1 MUST look as if they were drafted on the exact same page of the exact same real estate sales brochure with zero stylistic drift.`,
    basePrompt.trim()
  ].join(' ');
}


/**
 * Genera el prompt para un render en primera persona (a pie de habitación)
 * desde el punto de vista de la estancia seleccionada.
 */
export function buildFirstPersonInteriorPrompt(
  config: RenderConfig,
  marker: RoomMarker,
  roomIndex: number
): string {
  const selectedPalette = COLOR_PALETTE_SCHEMES.find(p => p.id === config.colorPalette) || COLOR_PALETTE_SCHEMES[0];
  const selectedStyle = INTERIOR_STYLES.find(s => s.id === config.interiorStyle) || INTERIOR_STYLES[0];
  const selectedLivingFloor = FLOORING_LIVING_OPTIONS.find(f => f.id === config.flooringLiving) || FLOORING_LIVING_OPTIONS[0];
  const selectedKitchenFloor = KITCHEN_FLOORING_OPTIONS.find(k => k.id === config.flooringKitchen) || KITCHEN_FLOORING_OPTIONS[0];
  const selectedKitchenGresColor = KITCHEN_GRES_COLORS.find(c => c.id === config.kitchenGresColor) || KITCHEN_GRES_COLORS[0];
  const selectedBathGres60 = BATHROOM_GRES_60X60_TONES.find(b => b.id === config.flooringBathroomGres60) || BATHROOM_GRES_60X60_TONES[0];
  const selectedTerraceFloor = TERRACE_FLOORING_OPTIONS.find(t => t.id === config.flooringTerrace) || TERRACE_FLOORING_OPTIONS[0];
  const selectedWindowType = WINDOW_TYPE_OPTIONS.find(w => w.id === config.windowType) || WINDOW_TYPE_OPTIONS[0];
  const selectedWindowFinish = WINDOW_FRAME_OPTIONS.find(w => w.id === config.windowFrames) || WINDOW_FRAME_OPTIONS[0];
  const selectedDoor = DOOR_FINISH_OPTIONS.find(d => d.id === config.doorFinish) || DOOR_FINISH_OPTIONS[0];
  const selectedInteriorWall = WALL_COLOR_OPTIONS.find(w => w.id === config.interiorWallColor) || WALL_COLOR_OPTIONS[0];
  const selectedCountertop = KITCHEN_COUNTERTOP_OPTIONS.find(c => c.id === config.kitchenCountertop) || KITCHEN_COUNTERTOP_OPTIONS[0];

  const isKitchen = marker.category === 'cocina' || marker.name.toLowerCase().includes('cocina');
  const isBathroom = marker.category === 'bano_principal' || marker.category === 'aseo_cortesia' || marker.name.toLowerCase().includes('baño') || marker.name.toLowerCase().includes('aseo');
  const isTerrace = marker.category === 'terraza_balcon' || marker.name.toLowerCase().includes('terraza');

  const isLubensArroyoFp =
    config.calidadesMode === 'lubens_arroyo' ||
    (config.interiorStyle as string) === 'estilo_lubens_arroyo' ||
    (config.colorPalette as string) === 'lubens_arroyo_oficial';

  let roomMaterialSpecs = '';
  if (isKitchen) {
    const kitchenFloor = isLubensArroyoFp
      ? 'oak floating laminate flooring if open to the living room, or square 40x40cm light grey porcelain gres tiles (#D1D5DB) if an independent closed separate kitchen'
      : (config.flooringKitchen === 'gres_porcelanico_cocina' || config.flooringKitchen === 'porcelain_gres_kitchen')
        ? selectedKitchenGresColor.promptKeyword
        : `${selectedKitchenFloor.label} flooring`;
    roomMaterialSpecs = isLubensArroyoFp
      ? `
      ROOM SPECIFICS (LUBENS ARROYO KITCHEN):
      - Flooring: ${kitchenFloor}.
      - Cabinetry: Low white base units ONLY (ABSOLUTELY ZERO upper wall-mounted cabinets, zero hanging cupboards, wall above counter 100% bare empty white wall); island or peninsula (if any) uses the exact same bare light grey countertop.
      - Countertops: Smooth matte light grey countertop (#D1D5DB).
      - CRITICAL KITCHEN RULE: Show ONLY the continuous bare countertop, island countertop (if any), integrated ceramic/induction cooktop, sink, and refrigerator. Zero upper wall cabinets and zero clutter.`
      : `
      ROOM SPECIFICS (KITCHEN):
      - Flooring: ${kitchenFloor}.
      - Countertops: ${selectedCountertop.promptKeyword}.
      - CRITICAL KITCHEN RULE: The kitchen worktop has ONLY the integrated ceramic/induction cooktop and sink. All other countertop surfaces are clean, bare, and uncluttered. Sleek modern cabinetry.`;
  } else if (isBathroom) {
    roomMaterialSpecs = isLubensArroyoFp
      ? `
      ROOM SPECIFICS (LUBENS ARROYO BATHROOM / TOILET):
      - Flooring: Medium grey 60x60cm porcelain gres tiles (#8E9298).
      - Walls: White painted bathroom walls.
      - Shower tray: ALWAYS solid pure white (#FFFFFF) shower tray ONLY (strictly ZERO bathtubs in any case), with a fixed clear glass screen on large showers or sliding clear glass screen on small showers.
      - Sanitary ware: Pure white toilet, single-basin (1 seno) white sink mounted on a vanity cabinet of the exact same width as the sink, backlit mirror.`
      : `
      ROOM SPECIFICS (BATHROOM):
      - Flooring: ${selectedBathGres60.promptKeyword} 60x60cm tiles.
      - Shower tray: ALWAYS solid chalk pure white mineral resin tray with a minimalist transparent glass enclosure screen.
      - Vanity unit with modern basin, chrome/matte black tapware, backlit LED mirror.`;
  } else if (isTerrace) {
    roomMaterialSpecs = isLubensArroyoFp
      ? `
      ROOM SPECIFICS (LUBENS ARROYO TERRACE/BALCONY):
      - Flooring: Dark grey 60x60cm non-slip outdoor porcelain tiles (#4B5563).
      - Enclosure: 1.2m tall clear tempered safety glass balustrade with a slim aluminum profile ONLY (strictly NO vertical bars/barrotes, NO metal spindles, NO masonry parapet), outdoor lounge furniture, natural exterior daylight.`
      : `
      ROOM SPECIFICS (TERRACE/BALCONY):
      - Flooring: ${selectedTerraceFloor.promptKeyword}.
      - Continuous clear tempered glass balustrade with a sleek steel profile/handrail ONLY (strictly NO vertical bars/barrotes, NO metal spindles, NO masonry parapet, and NO other railing types), outdoor lounge furniture, beautiful natural exterior daylight.`;
  } else {
    roomMaterialSpecs = isLubensArroyoFp
      ? `
      ROOM SPECIFICS (LUBENS ARROYO LIVING / BEDROOM):
      - Flooring: Natural oak floating laminate flooring (tarima flotante tipo roble).
      - Doors & wardrobes: Pure white satin passage doors and white built-in wardrobe doors.
      - Windows: Anthracite grey (#2B303A) tilt-and-turn windows with one fixed glass panel and one operable sash.`
      : `
      ROOM SPECIFICS (LIVING / BEDROOM):
      - Flooring: ${selectedLivingFloor.label} (${selectedLivingFloor.desc}).
      - High-end furniture matching ${selectedStyle.label} style, cozy textured textiles, elegant lighting.`;
  }

  const lightingDesc = config.lighting === 'night_architectural'
    ? 'Atmospheric evening scene with warm artificial interior lighting (recessed LED downlights, accent lamps) and dark sky outside windows.'
    : config.lighting === 'golden_hour'
    ? 'Warm late afternoon golden hour sunlight streaming in through the windows with long soft shadows.'
    : 'Bright, crisp natural morning daylight illuminating the entire room with realistic architectural bounce light and soft shadows.';

  return [
    `Generate a photorealistic FIRST-PERSON VIEW interior architectural photograph from the exact viewpoint of Room #${roomIndex + 1} ("${marker.name}") located at the red viewpoint marker on the reference floor plan.`,
    `VIEWPOINT & CAMERA MANDATE:`,
    `- Camera position: Inside "${marker.name}" at human eye-level height (approx. 1.60 meters).`,
    `- Camera angle: Ground-level horizontal interior photograph looking across the furnished room.`,
    `- ABSOLUTE PROHIBITION OF TOP-DOWN OR AERIAL VIEWS: Do NOT render an aerial view, cutaway axonometric model, or floor plan drawing. The final output MUST BE a normal interior photograph as seen by a person standing inside the room.`,
    `INTERIOR DESIGN & MATERIAL SPECIFICATIONS:`,
    `- Interior Style: ${selectedStyle.label} (${selectedStyle.desc}).`,
    `- Color Palette: ${selectedPalette.label} (${selectedPalette.desc}).`,
    `- Walls: ${isLubensArroyoFp ? (isBathroom ? 'pure matte white painted bathroom walls' : 'clean bright neutral white interior walls') : selectedInteriorWall.promptKeyword}.`,
    `- Doors: ${selectedDoor.promptKeyword}.`,
    `- Windows: ${isLubensArroyoFp ? 'Anthracite grey (#2B303A) tilt-and-turn windows divided into one fixed glass leaf and one operable tilt-and-turn leaf' : `${selectedWindowType.label} with ${selectedWindowFinish.promptKeyword}`}.`,

    roomMaterialSpecs,
    `LIGHTING: ${lightingDesc}`,
    `PHOTOGRAPHY QUALITY: Crisp 8k architectural editorial photograph, Architectural Digest quality, hyper-realistic textures, clean finishes, zero clutter, zero people, zero text or watermarks.`
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * Superpone un marcador de punto de vista visual (círculo rojo con número blanco)
 * sobre el plano de planta para guiar a Gemini hacia la estancia exacta.
 */
export async function createFloorPlanWithViewpointMarker(
  base64Data: string,
  mimeType: string = 'image/png',
  xPercent: number,
  yPercent: number,
  roomIndex: number
): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return resolve({ base64: base64Data, mimeType });
      }

      ctx.drawImage(img, 0, 0);

      const pxX = (xPercent / 100) * canvas.width;
      const pxY = (yPercent / 100) * canvas.height;
      const radius = Math.max(22, Math.min(canvas.width, canvas.height) * 0.035);

      // Sombra exterior para máxima legibilidad sobre cualquier fondo
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 4;

      // Círculo rojo de punto de vista
      ctx.beginPath();
      ctx.arc(pxX, pxY, radius, 0, 2 * Math.PI);
      ctx.fillStyle = '#EF4444'; // Red-500 llamativo
      ctx.fill();
      ctx.restore();

      // Borde blanco nítido
      ctx.lineWidth = Math.max(3.5, radius * 0.16);
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      // Número identificativo centrado
      ctx.font = `bold ${Math.round(radius * 1.05)}px system-ui, -apple-system, sans-serif`;
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(roomIndex + 1), pxX, pxY);

      const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
      const parts = dataUrl.split(',');
      resolve({
        base64: parts[1] || base64Data,
        mimeType: 'image/jpeg'
      });
    };
    img.onerror = () => resolve({ base64: base64Data, mimeType });
    img.src = `data:${mimeType};base64,${base64Data}`;
  });
}