import { RoomMarker, RoomCategory } from '../types';
import { cleanBase64Data } from './downloadHelper';
import { sortRoomMarkers } from './roomSorter';
import { cleanPlanTextsFromBoxes, TextBoxDetection } from './planTextEraser';

export interface PlanAnalysisResult {
  rooms: RoomMarker[];
  totalUsefulArea?: number;
  terraceArea?: number;
  constructedArea?: number;
  textBoxes?: TextBoxDetection[];
  blueprintBoundingBox?: [number, number, number, number];
  cleanedImageBase64?: string;
  rawResponse?: string;
}

function normalizeCategory(rawCategory: string): RoomCategory {
  const norm = (rawCategory || '').toLowerCase().trim();
  if (norm === 'lavadero' || norm === 'galeria' || norm === 'tendedero' || norm === 'lavadero_galeria') return 'lavadero_galeria';
  if (norm === 'bano' || norm === 'baño' || norm === 'bano_principal') return 'bano_principal';
  if (norm === 'aseo' || norm === 'aseo_cortesia') return 'aseo_cortesia';
  if (norm === 'salon' || norm === 'comedor' || norm === 'salon_comedor') return 'salon_comedor';
  if (norm === 'cocina') return 'cocina';
  if (norm === 'dormitorio_principal' || norm === 'suite' || norm === 'matrimonio') return 'dormitorio_principal';
  if (norm === 'dormitorio_secundario' || norm === 'dormitorio' || norm === 'habitacion') return 'dormitorio_secundario';
  if (norm === 'terraza_balcon' || norm === 'terraza' || norm === 'balcon') return 'terraza_balcon';
  if (norm === 'recibidor_distribuidor' || norm === 'vestibulo' || norm === 'pasillo' || norm === 'distribuidor') return 'recibidor_distribuidor';
  if (norm === 'despacho_estudio' || norm === 'despacho' || norm === 'estudio') return 'despacho_estudio';
  if (norm === 'vestidor') return 'vestidor';
  return 'otro';
}

async function fetchGeminiVisionWithFallback(apiKey: string, payload: any): Promise<any> {
  const candidateModels = [
    'gemini-2.5-flash',
    'gemini-2.0-flash',
    'gemini-1.5-flash',
    'gemini-2.0-flash-exp'
  ];

  let lastErrorMsg = '';

  for (const model of candidateModels) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        if (response.ok) {
          return await response.json();
        }

        const errText = await response.text();
        lastErrorMsg = `Modelo ${model} (${response.status}): ${errText}`;

        if (response.status === 429 || response.status === 500 || response.status === 503) {
          await new Promise((r) => setTimeout(r, 1000 * attempt));
          continue;
        }
        break;
      } catch (netErr: any) {
        lastErrorMsg = netErr?.message || 'Error de red con Gemini';
        await new Promise((r) => setTimeout(r, 800 * attempt));
      }
    }
  }

  throw new Error(`No se pudo analizar el plano con Gemini: ${lastErrorMsg}`);
}

export async function analyzeBlueprintRooms(
  base64Data: string,
  mimeType: string = 'image/png'
): Promise<PlanAnalysisResult> {
  const apiKey = (import.meta as any).env?.VITE_GEMINI_API_KEY;
  if (!apiKey || apiKey.includes('tu_api_key')) {
    throw new Error('Configura tu clave de Gemini válida en VITE_GEMINI_API_KEY del archivo .env para analizar planos automáticamente.');
  }

  const { cleanBase64 } = cleanBase64Data(base64Data);
  const dataUrl = `data:${mimeType || 'image/png'};base64,${cleanBase64}`;

  const prompt = `Actúa como arquitecto técnico y delineante experto.
Analiza detenidamente esta imagen de un plano arquitectónico o plano de ventas comercial.
Tu tarea es leer con máxima precisión las estancias rotuladas y sus superficies útiles en m² (metros cuadrados).

INSTRUCCIONES CLAVE:
0. REGLA FUNDAMENTAL DE PLANO LIMPIO: Si el dibujo del plano NO tiene textos rotulados de estancias ni números de superficies en m² (es un dibujo limpio, esquema CAD o plano mudo sin cotas escritas), NO extraigas nada ni inventes textos o cajas. Devuelve estrictamente "rooms": [] y "textBoxes": [] para que el dibujo se mantenga 100% puro y se renderice directamente sin tocar los muros ni el dibujo.
1. Si y solo si el plano tiene textos escritos, lee todos los textos y números que indican superficies en cada habitación (ejemplo: "Vestíbulo 4.14", "Salón-comedor-cocina 30.74", "Dormitorio 1", "Dormitorio 2 10.43", "Dormitorio 3 10.74", "Pasillo 7.48", "Aseo 3.56", "Baño 4.34", "Terraza 10.70", etc.).
2. Fíjate en los resúmenes o totales si aparecen (ejemplo: "S. Util 83.95 m2", "S terraza 10.70 m2", "S.const 109.43 m2").
3. Si una estancia tiene el nombre rotulado pero no se lee claramente su superficie, y dispones del total de superficie útil ("S. Util"), deduce la superficie de esa estancia restando las demás del total para que la suma sea coherente.
4. Para cada estancia, proporciona:
   - "name": Nombre en mayúsculas (ej. "SALÓN - COMEDOR - COCINA", "DORMITORIO 1", "DORMITORIO 2", "DORMITORIO 3", "BAÑO", "ASEO", "VESTÍBULO", "PASILLO", "TERRAZA").
   - "areaSqMeters": Número flotante con los m² útiles (ej: 4.14).
   - "category": Una de las siguientes categorías válidas: "salon_comedor", "cocina", "dormitorio_principal", "dormitorio_secundario", "bano_principal", "aseo_cortesia", "terraza_balcon", "recibidor_distribuidor", "despacho_estudio", "lavadero_galeria", "vestidor", "otro".
   - "x": Posición porcentual horizontal (0 a 100) del centro de la estancia en el plano.
   - "y": Posición porcentual vertical (0 a 100) del centro de la estancia en el plano.
5. ORDEN ESTRICTO OBLIGATORIO EN EL ARRAY "rooms":
   Ordena las estancias exactamente con esta jerarquía:
   1º Salón - Comedor - Cocina
   2º Dormitorio 1 o principal
   3º Dormitorio 2
   4º Dormitorio 3
   5º Baño
   6º Aseo
   7º Vestíbulo
   8º Pasillo / Distribuidor
   9º Terraza (o Terraza 1, Terraza 2 si hay varias)
   Si no hay 3 dormitorios, el Baño pasa a la posición 4 y así sucesivamente de forma natural.
6. DETECCIÓN Y BORRADO TOTAL DE NOMBRES DE ESTANCIAS Y SUPERFICIES (textBoxes):
   Detecta las cajas delimitadoras [ymin, xmin, ymax, xmax] en escala 0-1000 de TODO bloque de texto, nombre de estancia, números de superficie (m²) y rótulos presentes en el plano.
   - Si una estancia tiene su nombre y superficie juntos (ej: "Vestíbulo 4.14", "Dormitorio 1 12.79", "Salón-comedor 30.74"), abárcalos preferentemente en una caja que cubra el bloque completo para asegurar su borrado total.
   - Incluye también cajas para tablas o cuadros de superficies externas ("S. Util", "S. const", "S. terraza", etc.).
7. DETECCIÓN Y AISLAMIENTO DEL PLANO (BLUEPRINT BOUNDING BOX):
   Detecta la caja delimitadora [ymin, xmin, ymax, xmax] en escala 0-1000 que encuadra EXCLUSIVAMENTE los muros exteriores y el perímetro de la vivienda / plano arquitectónico ('blueprintBoundingBox').
   REGLA ESTRICTA DE EXCLUSIÓN: Si la imagen contiene columnas de texto externas, listados de precios (ejemplo: '5º B 250.000', '4º B 245.000', listas de importes), logotipos, leyendas, márgenes vacíos o dibujos secundarios fuera de la vivienda: EXCLÚYELOS de la caja. El 'blueprintBoundingBox' debe encuadrar ÚNICA Y EXCLUSIVAMENTE el plano de la vivienda.

Devuelve estrictamente un objeto JSON con el siguiente esquema:
{
  "rooms": [
    {
      "name": "VESTÍBULO",
      "areaSqMeters": 4.14,
      "category": "recibidor_distribuidor",
      "x": 20,
      "y": 78
    }
  ],
  "textBoxes": [
    {
      "text": "Vestíbulo",
      "box2d": [591, 62, 608, 103]
    }
  ],
  "blueprintBoundingBox": [150, 480, 880, 850],
  "totalUsefulArea": 83.95,
  "terraceArea": 10.70,
  "constructedArea": 109.43
}`;

  const payload = {
    contents: [
      {
        parts: [
          {
            inlineData: {
              mimeType: mimeType || 'image/png',
              data: cleanBase64
            }
          },
          { text: prompt }
        ]
      }
    ],
    generationConfig: {
      responseMimeType: 'application/json'
    }
  };

  const data = await fetchGeminiVisionWithFallback(apiKey, payload);
  const textContent = data.candidates?.[0]?.content?.parts?.[0]?.text;

  if (!textContent) {
    throw new Error('Gemini no devolvió respuesta para el análisis del plano.');
  }

  let parsed: any;
  try {
    const cleanText = textContent.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '').trim();
    parsed = JSON.parse(cleanText);
  } catch (parseErr) {
    console.error('Error parseando JSON de Gemini Vision:', parseErr, textContent);
    throw new Error('La respuesta del modelo de visión no contiene un JSON estructurado válido.');
  }

  const formattedRooms: RoomMarker[] = (parsed.rooms || []).map((r: any, idx: number) => ({
    id: `room_detected_${Date.now()}_${idx}`,
    name: r.name || `Estancia ${idx + 1}`,
    category: normalizeCategory(r.category),
    x: typeof r.x === 'number' ? Math.max(5, Math.min(95, r.x)) : 50,
    y: typeof r.y === 'number' ? Math.max(5, Math.min(95, r.y)) : 50,
    areaSqMeters: typeof r.areaSqMeters === 'number' ? r.areaSqMeters : undefined,
    notes: r.notes || ''
  }));

  // Limpiar y borrar textos del plano SÓLO SI se han detectado cajas de texto reales en la imagen
  let cleanedBase64Result: string | undefined = undefined;
  const detectedBoxes: TextBoxDetection[] = Array.isArray(parsed.textBoxes)
    ? parsed.textBoxes.filter((b: any) => b && Array.isArray(b.box2d) && b.box2d.length === 4)
    : [];

  // Si no hay textos rotulados en el plano, NO tocar ni alterar la imagen original
  if (detectedBoxes.length > 0) {
    try {
      const cleanedDataUrl = await cleanPlanTextsFromBoxes(dataUrl, detectedBoxes);
      const cleaned = cleanBase64Data(cleanedDataUrl);
      cleanedBase64Result = cleaned.cleanBase64;
    } catch (cleanErr) {
      console.warn('Advertencia al limpiar textos del plano:', cleanErr);
    }
  }

  return {
    rooms: sortRoomMarkers(formattedRooms),
    totalUsefulArea: parsed.totalUsefulArea,
    terraceArea: parsed.terraceArea,
    constructedArea: parsed.constructedArea,
    textBoxes: detectedBoxes,
    blueprintBoundingBox: Array.isArray(parsed.blueprintBoundingBox) && parsed.blueprintBoundingBox.length === 4
      ? parsed.blueprintBoundingBox
      : undefined,
    cleanedImageBase64: cleanedBase64Result,
    rawResponse: textContent
  };
}
