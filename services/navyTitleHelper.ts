export function parseNavyBrochureTitles(unitIdentifier?: string): { line1: string; line2: string } {
  if (!unitIdentifier || !unitIdentifier.trim()) {
    return { line1: 'Portal 9', line2: 'Letra A' };
  }

  const raw = unitIdentifier.trim();

  // Si tiene paréntesis con la tipología ej: "Portal 11 - Letra B (2 Dormitorios)", limpiar la parte entre paréntesis
  const clean = raw.replace(/\s*\([^)]*\)/g, '').trim();
  if (!clean) {
    return { line1: 'Portal 9', line2: '' };
  }

  // Caso 1: Separadores explícitos ("\n", "·", " - ") divididos en el primer separador
  for (const sep of ['\n', '·', ' - ']) {
    const idx = clean.indexOf(sep);
    if (idx !== -1) {
      const part1 = clean.slice(0, idx).trim();
      const part2 = clean.slice(idx + sep.length).trim();
      return { line1: part1 || clean, line2: part2 };
    }
  }

  // Caso 2: Detectar "Portal X ..." sin inventar "Letra A" si falta la letra
  const portalMatch = clean.match(/^(Portal\s*[0-9a-zA-Z]+)(?:\s+(.*))?$/i);
  if (portalMatch) {
    return {
      line1: portalMatch[1].trim(),
      line2: (portalMatch[2] || '').trim()
    };
  }

  return { line1: clean, line2: '' };
}

export function formatPlanUnitIdentifier(
  portal?: string | null,
  unitIdentifier?: string | null,
  typology?: string | null
): string {
  const p = (portal || '').trim();
  const u = (unitIdentifier || '').trim();
  const t = (typology || '').trim();

  const head = [p, u].filter(Boolean).join(' - ');
  if (head && t) return `${head} (${t})`;
  if (head) return head;
  if (t) return t;
  return '';
}

export function extractPortalAndUnitFromFilename(
  fileName: string,
  defaultPortal: string
): { portal: string; unit_identifier: string } {
  const baseNoExt = fileName.replace(/\.[^.]+$/, '');
  const normalized = baseNoExt.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();

  let autoPortal = defaultPortal;
  const portalMatch = normalized.match(/\bPORTAL\s*([0-9]+|[A-Z])\b/i);
  if (portalMatch) {
    autoPortal = `Portal ${portalMatch[1].toUpperCase()}`;
  }

  // Retirar "PORTAL X", referencias "2D"/"3D" y palabras de tipología para no confundir la letra
  const cleanedForUnit = normalized
    .replace(/\bPORTAL\s*(?:[0-9]+|[A-Z])\b/gi, ' ')
    .replace(/\b[23]D\b/gi, ' ')
    .replace(/\b\d+\s*(?:DORMITORIOS?|DORM|HABITACIONES?|HAB|BAÑOS?|BANOS?)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  let autoUnit = '';
  const letraMatch = cleanedForUnit.match(/\bLETRA\s*([A-Z](?:\s+OPCIONAL)?)\b/i);
  if (letraMatch) {
    autoUnit = `Letra ${letraMatch[1].trim().toUpperCase()}`;
  } else {
    const vivMatch = cleanedForUnit.match(/\b(?:VIVIENDA|VIV|PUERTA|PTA)\s*([0-9]*[ºª]?\s*[A-Z])\b/i);
    if (vivMatch) {
      const val = vivMatch[1].trim().toUpperCase();
      autoUnit = /^[A-Z]$/.test(val) ? `Letra ${val}` : val;
    } else {
      const floorLetterMatch = cleanedForUnit.match(/\b([0-9]+[ºª]?\s*[-]?\s*[A-Z])\b/i);
      if (floorLetterMatch) {
        autoUnit = floorLetterMatch[1].replace(/\s*-\s*/g, ' ').trim().toUpperCase();
      } else {
        const trailingLetterMatch = cleanedForUnit.match(/(?:^|[\s\-·])([A-Z](?:\s+OPCIONAL)?)$/i);
        if (trailingLetterMatch) {
          autoUnit = `Letra ${trailingLetterMatch[1].trim().toUpperCase()}`;
        }
      }
    }
  }

  return { portal: autoPortal, unit_identifier: autoUnit };
}
