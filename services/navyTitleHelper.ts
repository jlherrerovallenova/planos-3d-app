export function parseNavyBrochureTitles(unitIdentifier?: string): { line1: string; line2: string } {
  if (!unitIdentifier || !unitIdentifier.trim()) {
    return { line1: 'Portal 9', line2: 'Letra A' };
  }

  const raw = unitIdentifier.trim();

  // Si tiene paréntesis con la tipología ej: "Portal 11 - Letra B (2 Dormitorios)", limpiar la parte entre paréntesis
  const clean = raw.replace(/\s*\([^)]*\)/g, '').trim();

  // Caso 1: Tiene " - " o " · " o "\n"
  if (clean.includes('\n')) {
    const parts = clean.split('\n');
    return { line1: parts[0].trim(), line2: parts[1]?.trim() || '' };
  }
  if (clean.includes('·')) {
    const parts = clean.split('·');
    return { line1: parts[0].trim(), line2: parts[1]?.trim() || '' };
  }
  if (clean.includes(' - ')) {
    const parts = clean.split(' - ');
    return { line1: parts[0].trim(), line2: parts[1]?.trim() || '' };
  }

  // Caso 2: Detectar "Portal X Letra Y"
  const portalLetraMatch = clean.match(/^(Portal\s*\d+)\s*(.*)$/i);
  if (portalLetraMatch) {
    return {
      line1: portalLetraMatch[1].trim(),
      line2: portalLetraMatch[2].trim() || 'Letra A'
    };
  }

  return { line1: clean, line2: '' };
}
