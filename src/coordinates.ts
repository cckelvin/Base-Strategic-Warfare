export interface ParsedCoord {
  lat: number;
  lng: number;
}

/**
 * Validates that latitude and longitude are within Earth planetary bounds.
 */
export function isValidCoord(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Normalizes fancy Unicode degree/prime/quote symbols into plain ASCII characters
 * so copy-pasted Google Maps / Apple Maps / military DMS strings always parse cleanly.
 */
function normalizeCoordText(raw: string): string {
  return raw
    .replace(/[\u00B0\u00BA\u02DA\u2070]/g, '°')
    .replace(/[\u2032\u2019\u2018\u00B4`]/g, "'")
    .replace(/[\u2033\u201D\u201C]/g, '"')
    .replace(/\u2212/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses a single DMS token like `39°40'32.8"N`, `87°42'17.0"W`, `39 40 32.8 N`, or decimal `-87.704722`.
 */
export function parseSingleCoordinate(
  input: string,
  axis?: 'lat' | 'lng'
): number | null {
  if (!input || !input.trim()) return null;
  const text = normalizeCoordText(input).toUpperCase();

  // 1) Try DMS format: deg° min' sec" [NSEW] (seconds and quotes optional)
  const dmsRegex =
    /^([+-]?)(\d{1,3})\s*(?:°|DEG|D|\s)\s*(\d{1,2})?\s*(?:'|MIN|M|\s)?\s*(\d{1,2}(?:\.\d+)?)?\s*(?:"|SEC|S)?\s*([NSEW])?$/;
  const dmsMatch = text.match(dmsRegex);

  if (dmsMatch) {
    const [, signChar, degStr, minStr, secStr, hemi] = dmsMatch;
    const deg = parseFloat(degStr);
    const min = minStr ? parseFloat(minStr) : 0;
    const sec = secStr ? parseFloat(secStr) : 0;

    if (!Number.isFinite(deg) || min < 0 || min >= 60 || sec < 0 || sec >= 60) {
      return null;
    }

    let decimal = deg + min / 60 + sec / 3600;
    if (hemi === 'S' || hemi === 'W' || signChar === '-') {
      decimal = -Math.abs(decimal);
    }

    if (axis === 'lat' && (decimal < -90 || decimal > 90)) return null;
    if (axis === 'lng' && (decimal < -180 || decimal > 180)) return null;
    if (!axis && (decimal < -180 || decimal > 180)) return null;
    return decimal;
  }

  // 2) Try plain decimal with optional trailing hemisphere letter (e.g. "39.6758N")
  const decRegex = /^([+-]?\d{1,3}(?:\.\d+)?)\s*°?\s*([NSEW])?$/;
  const decMatch = text.match(decRegex);
  if (decMatch) {
    const [, numStr, hemi] = decMatch;
    let val = parseFloat(numStr);
    if (!Number.isFinite(val)) return null;
    if (hemi === 'S' || hemi === 'W') val = -Math.abs(val);
    if (axis === 'lat' && (val < -90 || val > 90)) return null;
    if (axis === 'lng' && (val < -180 || val > 180)) return null;
    return val;
  }

  return null;
}

/**
 * Parses a full coordinate pair string into `{ lat, lng }`.
 * Supports:
 *  - DMS:     `39°40'32.8"N  87°42'17.0"W`
 *  - DMS:     `39° 40' 32.8" N, 87° 42' 17.0" W`
 *  - DMS:     `39°40'N 87°42'W`
 *  - Decimal: `39.675778, -87.704722`
 *  - Decimal: `39.675778 -87.704722`
 *  - Decimal w/ hemi: `39.6758N 87.7047W`
 */
export function parseCoordinatePair(rawInput: string): ParsedCoord | null {
  if (!rawInput || !rawInput.trim()) return null;
  const text = normalizeCoordText(rawInput).toUpperCase();

  // Strip optional parenthesized secondary format like "39°40'32.8"N 87°42'17.0"W (39.675778, -87.704722)"
  const cleaned = text.replace(/\(.*?\)/g, ' ').trim();

  // Pattern A: Two full DMS tokens with hemisphere letters (handles arbitrary whitespace / comma)
  const dmsToken =
    `(\\d{1,3})\\s*°\\s*(\\d{1,2})\\s*'\\s*(?:(\\d{1,2}(?:\\.\\d+)?)\\s*"?\\s*)?([NSEW])`;
  const pairDmsRegex = new RegExp(`^${dmsToken}[\\s,;]+${dmsToken}$`);
  const pairDmsMatch = cleaned.match(pairDmsRegex);

  if (pairDmsMatch) {
    const [, d1, m1, s1, h1, d2, m2, s2, h2] = pairDmsMatch;
    const v1 =
      (parseFloat(d1) + parseFloat(m1) / 60 + (s1 ? parseFloat(s1) : 0) / 3600) *
      (h1 === 'S' || h1 === 'W' ? -1 : 1);
    const v2 =
      (parseFloat(d2) + parseFloat(m2) / 60 + (s2 ? parseFloat(s2) : 0) / 3600) *
      (h2 === 'S' || h2 === 'W' ? -1 : 1);

    // Handle reversed lng/lat if user pasted W/E first
    if ((h1 === 'E' || h1 === 'W') && (h2 === 'N' || h2 === 'S')) {
      return isValidCoord(v2, v1) ? { lat: v2, lng: v1 } : null;
    }
    return isValidCoord(v1, v2) ? { lat: v1, lng: v2 } : null;
  }

  // Pattern B: Two decimal tokens with optional hemisphere letters
  const decPairRegex =
    /^([+-]?\d{1,3}(?:\.\d+)?)\s*°?\s*([NSEW])?[\s,;]+([+-]?\d{1,3}(?:\.\d+)?)\s*°?\s*([NSEW])?$/;
  const decPairMatch = cleaned.match(decPairRegex);

  if (decPairMatch) {
    const [, n1, h1, n2, h2] = decPairMatch;
    let v1 = parseFloat(n1);
    let v2 = parseFloat(n2);
    if (h1 === 'S' || h1 === 'W') v1 = -Math.abs(v1);
    if (h2 === 'S' || h2 === 'W') v2 = -Math.abs(v2);

    if ((h1 === 'E' || h1 === 'W') && (h2 === 'N' || h2 === 'S')) {
      return isValidCoord(v2, v1) ? { lat: v2, lng: v1 } : null;
    }
    return isValidCoord(v1, v2) ? { lat: v1, lng: v2 } : null;
  }

  // Pattern C: Comma-separated fallback (e.g. mixed formats)
  if (cleaned.includes(',')) {
    const parts = cleaned.split(',').map((p) => p.trim()).filter(Boolean);
    if (parts.length === 2) {
      const lat = parseSingleCoordinate(parts[0], 'lat');
      const lng = parseSingleCoordinate(parts[1], 'lng');
      if (lat !== null && lng !== null && isValidCoord(lat, lng)) {
        return { lat, lng };
      }
    }
  }

  return null;
}

/**
 * Converts decimal degrees to compact DMS string (e.g. `39°40'32.8"N  87°42'17.0"W`).
 */
export function formatDecimalToDMS(lat: number, lng: number): string {
  const toDMS = (val: number, posHemi: string, negHemi: string) => {
    const abs = Math.abs(val);
    const deg = Math.floor(abs);
    const minFloat = (abs - deg) * 60;
    const min = Math.floor(minFloat);
    const sec = ((minFloat - min) * 60).toFixed(1);
    const hemi = val >= 0 ? posHemi : negHemi;
    return `${deg}°${String(min).padStart(2, '0')}'${sec.padStart(4, '0')}"${hemi}`;
  };
  return `${toDMS(lat, 'N', 'S')}  ${toDMS(lng, 'E', 'W')}`;
}
