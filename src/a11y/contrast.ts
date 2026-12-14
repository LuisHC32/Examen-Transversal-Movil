export interface HexColorPair {
  name: string;
  foreground: string;
  background: string;
  minRatio: number;
}

function parseHexChannel(hex: string, start: number): number {
  return parseInt(hex.slice(start, start + 2), 16) / 255;
}

function linearize(channel: number): number {
  return channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
}

export function normalizeHex(hex: string): string {
  const cleaned = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return (
      cleaned[0] + cleaned[0] + cleaned[1] + cleaned[1] + cleaned[2] + cleaned[2]
    ).toUpperCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return cleaned.toUpperCase();
  }
  throw new Error(`Color hexadecimal inválido: ${hex}`);
}

export function relativeLuminance(hex: string): number {
  const full = normalizeHex(hex);
  const r = linearize(parseHexChannel(full, 0));
  const g = linearize(parseHexChannel(full, 2));
  const b = linearize(parseHexChannel(full, 4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function checkContrastPairs(
  pairs: readonly HexColorPair[]
): Array<HexColorPair & { ratio: number; pass: boolean }> {
  return pairs.map((pair) => {
    const ratio = contrastRatio(pair.foreground, pair.background);
    return {
      ...pair,
      ratio,
      pass: ratio >= pair.minRatio,
    };
  });
}
