import { STRATEGIC_CITIES, StrategicCity } from './citiesData';
import type { CountryFlag } from './countries';
import { calculateHaversineDistanceKm } from './missionService';

const CACHE_KEY = 'base_warfare_live_cities_v1';

interface CachedCountryCities {
  fetchedAt: number;
  cities: StrategicCity[];
  source: 'osm' | 'baseline';
}

type CityCacheMap = Record<string, CachedCountryCities>;

const CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days

function readCache(): CityCacheMap {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeCache(map: CityCacheMap): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function slugify(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
}

function formatPop(rawPop?: string | number): string {
  if (!rawPop) return 'Metro Area';
  const n = typeof rawPop === 'number' ? rawPop : parseInt(String(rawPop).replace(/[^0-9]/g, ''), 10);
  if (!Number.isFinite(n) || n <= 0) return 'Metro Area';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)} Million`;
  if (n >= 1_000) return `${Math.round(n / 1_000).toLocaleString()}k`;
  return n.toLocaleString();
}

function estimateGdpFromPop(rawPop?: string | number, seed = 1): string {
  const n = typeof rawPop === 'number' ? rawPop : parseInt(String(rawPop || '').replace(/[^0-9]/g, ''), 10);
  const pop = Number.isFinite(n) && n > 10000 ? n : 350000 + (seed % 1800000);
  const billions = Math.max(8, Math.round((pop / 1_000_000) * (28 + (seed % 45))));
  if (billions >= 1000) return `$${(billions / 1000).toFixed(2)} Trillion`;
  return `$${billions} Billion`;
}

function hashSeed(input: string): number {
  let h = 5381;
  for (let i = 0; i < input.length; i++) {
    h = (h * 33) ^ input.charCodeAt(i);
  }
  return Math.abs(h);
}

export function getCachedCitiesForCountry(countryCode: string): StrategicCity[] {
  const code = countryCode.toUpperCase();
  const baseline = STRATEGIC_CITIES.filter((c) => c.countryCode.toUpperCase() === code);
  const cache = readCache();
  const entry = cache[code];
  if (!entry || !Array.isArray(entry.cities) || entry.cities.length === 0) {
    return baseline;
  }
  return mergeCityLists(baseline, entry.cities);
}

function mergeCityLists(primary: StrategicCity[], secondary: StrategicCity[]): StrategicCity[] {
  const seen = new Set<string>();
  const merged: StrategicCity[] = [];
  for (const c of [...primary, ...secondary]) {
    const key = `${c.countryCode.toUpperCase()}:${c.name.toLowerCase().trim()}`;
    if (seen.has(key)) continue;
    // Also skip near-duplicates within 18km with very similar names
    const tooClose = merged.some(
      (m) =>
        m.countryCode.toUpperCase() === c.countryCode.toUpperCase() &&
        calculateHaversineDistanceKm(m.lat, m.lng, c.lat, c.lng) < 12
    );
    if (tooClose) continue;
    seen.add(key);
    merged.push(c);
  }
  return merged;
}

interface NominatimCityItem {
  place_id: number;
  lat: string;
  lon: string;
  name?: string;
  display_name?: string;
  type?: string;
  class?: string;
  importance?: number;
  address?: {
    city?: string;
    town?: string;
    state?: string;
    county?: string;
    country?: string;
    country_code?: string;
  };
  extratags?: {
    population?: string;
    capital?: string;
  };
}

/**
 * Fetches real cities for any country directly from OpenStreetMap Nominatim (zero API key),
 * merges them with our strategic baseline, and caches them in localStorage for offline use.
 */
export async function fetchRealCitiesForCountry(
  country: CountryFlag,
  forceRefresh = false
): Promise<{ cities: StrategicCity[]; source: 'osm' | 'cache' | 'baseline' }> {
  const code = country.code.toUpperCase();
  const baseline = STRATEGIC_CITIES.filter((c) => c.countryCode.toUpperCase() === code);
  const cache = readCache();
  const existing = cache[code];

  if (
    !forceRefresh &&
    existing &&
    existing.source === 'osm' &&
    existing.cities.length > 0 &&
    Date.now() - existing.fetchedAt < CACHE_TTL_MS
  ) {
    return {
      cities: mergeCityLists(baseline, existing.cities),
      source: 'cache',
    };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      cities: existing ? mergeCityLists(baseline, existing.cities) : baseline,
      source: existing ? 'cache' : 'baseline',
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const url =
      `https://nominatim.openstreetmap.org/search?` +
      `countrycodes=${encodeURIComponent(country.code.toLowerCase())}` +
      `&featuretype=city&format=jsonv2&addressdetails=1&extratags=1&limit=50&accept-language=en`;

    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
      },
    });
    clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`Nominatim HTTP ${res.status}`);
    }

    const data = (await res.json()) as NominatimCityItem[];
    if (!Array.isArray(data) || data.length === 0) {
      throw new Error('No cities returned');
    }

    const parsed: StrategicCity[] = data
      .map((item): StrategicCity | null => {
        const lat = parseFloat(item.lat);
        const lng = parseFloat(item.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

        const name =
          item.name ||
          item.address?.city ||
          item.address?.town ||
          item.display_name?.split(',')[0]?.trim();
        if (!name) return null;

        const stateName = item.address?.state || item.address?.county || '';
        const popRaw = item.extratags?.population;
        const seed = hashSeed(`${code}-${name}`);
        const isCapital = item.extratags?.capital === 'yes';

        const defenseStatus: StrategicCity['defenseStatus'] = isCapital
          ? 'Fortified'
          : (item.importance || 0) > 0.72
          ? 'Defended'
          : 'Active';

        return {
          id: `osm-${code.toLowerCase()}-${slugify(name)}`,
          name,
          country: country.name,
          countryCode: code,
          flagUrl: country.flagUrl,
          lat,
          lng,
          population: formatPop(popRaw),
          economicOutput: estimateGdpFromPop(popRaw, seed),
          militaryReadiness: isCapital ? 'DEFCON 2' : (item.importance || 0) > 0.65 ? 'Sector Alert' : 'Standby',
          defenseStatus,
          description: stateName
            ? `Real-world municipality in ${stateName}, ${country.name} synced from live satellite map telemetry.`
            : `Real-world municipality in ${country.name} synced from live satellite map telemetry.`,
        };
      })
      .filter((c): c is StrategicCity => c !== null);

    const merged = mergeCityLists(baseline, parsed);

    cache[code] = {
      fetchedAt: Date.now(),
      cities: parsed,
      source: 'osm',
    };
    writeCache(cache);

    return { cities: merged, source: 'osm' };
  } catch {
    return {
      cities: existing ? mergeCityLists(baseline, existing.cities) : baseline,
      source: existing ? 'cache' : 'baseline',
    };
  }
}

export function getAllKnownCities(extraCities: StrategicCity[] = []): StrategicCity[] {
  const cache = readCache();
  const cachedAll: StrategicCity[] = [];
  for (const entry of Object.values(cache)) {
    if (Array.isArray(entry.cities)) {
      cachedAll.push(...entry.cities);
    }
  }
  return mergeCityLists(STRATEGIC_CITIES, [...cachedAll, ...extraCities]);
}

export interface TerritoryCheckResult {
  allowed: boolean;
  countryCode: string | null;
  countryName: string | null;
  cityName?: string;
  isSea?: boolean;
  verifiedBy: 'osm' | 'proximity';
  reason: string;
}

/**
 * Verifies whether a build coordinate lies inside the player's sovereign country
 * or an occupied city/territory. Uses Nominatim reverse-geocode when online,
 * with an offline proximity fallback to sovereign/occupied cities & bases.
 */
export async function checkBuildTerritory(
  lat: number,
  lng: number,
  userCountry: CountryFlag,
  occupiedCityIds: string[],
  knownCities: StrategicCity[],
  playerBaseCoords: { lat: number; lng: number }[] = []
): Promise<TerritoryCheckResult> {
  const userCode = userCountry.code.toUpperCase();
  const occupiedCities = knownCities.filter((c) => occupiedCityIds.includes(c.id));

  // Quick check: if within 160km of an occupied city, always allow building there
  for (const oc of occupiedCities) {
    if (calculateHaversineDistanceKm(lat, lng, oc.lat, oc.lng) <= 160) {
      return {
        allowed: true,
        countryCode: oc.countryCode.toUpperCase(),
        countryName: oc.country,
        cityName: oc.name,
        verifiedBy: 'proximity',
        reason: `Inside occupied sector near ${oc.name} (${oc.country}).`,
      };
    }
  }

  // Try live reverse-geocoding via Nominatim when online
  if (typeof navigator !== 'undefined' && navigator.onLine) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=jsonv2&zoom=8&accept-language=en`;
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      clearTimeout(timer);

      if (res.ok) {
        const data = await res.json();
        const cc = String(data?.address?.country_code || '').toUpperCase() || null;
        const countryName = data?.address?.country || null;
        const cityName =
          data?.address?.city ||
          data?.address?.town ||
          data?.address?.state ||
          data?.address?.county ||
          undefined;

        if (!cc) {
          return {
            allowed: true,
            countryCode: userCode,
            countryName: userCountry.name,
            cityName: 'International Waters (Sea)',
            isSea: true,
            verifiedBy: 'osm',
            reason: `Open sea coordinate authorized for ${userCountry.name} offshore platform / naval base construction.`,
          };
        }

        if (cc === userCode) {
          return {
            allowed: true,
            countryCode: cc,
            countryName: countryName || userCountry.name,
            cityName,
            verifiedBy: 'osm',
            reason: `Verified inside sovereign ${userCountry.name}${cityName ? ` (${cityName})` : ''}.`,
          };
        }

        // Check if player occupies any city in this country
        const hasOccupiedInCountry = occupiedCities.some(
          (oc) => oc.countryCode.toUpperCase() === cc
        );
        if (hasOccupiedInCountry) {
          return {
            allowed: true,
            countryCode: cc,
            countryName,
            cityName,
            verifiedBy: 'osm',
            reason: `Verified inside occupied territory in ${countryName || cc}${cityName ? ` (${cityName})` : ''}.`,
          };
        }

        return {
          allowed: false,
          countryCode: cc,
          countryName,
          cityName,
          verifiedBy: 'osm',
          reason: `Coordinate is inside foreign territory (${countryName || cc}). Occupy a city there first to build industry.`,
        };
      }
    } catch {
      // Fall through to offline proximity check
    }
  }

  // Offline proximity fallback: allow if near any sovereign/occupied city or sovereign base
  const sovereignCities = knownCities.filter((c) => c.countryCode.toUpperCase() === userCode);
  for (const c of [...sovereignCities, ...occupiedCities]) {
    if (calculateHaversineDistanceKm(lat, lng, c.lat, c.lng) <= 500) {
      return {
        allowed: true,
        countryCode: c.countryCode.toUpperCase(),
        countryName: c.country,
        cityName: c.name,
        verifiedBy: 'proximity',
        reason: `Offline check: within sector range of ${c.name} (${c.country}).`,
      };
    }
  }

  for (const b of playerBaseCoords) {
    if (calculateHaversineDistanceKm(lat, lng, b.lat, b.lng) <= 550) {
      return {
        allowed: true,
        countryCode: userCode,
        countryName: userCountry.name,
        verifiedBy: 'proximity',
        reason: `Offline check: within sovereign command perimeter of ${userCountry.name}.`,
      };
    }
  }

  // Offline fallback: also allow open sea / international waters construction anywhere
  return {
    allowed: true,
    countryCode: userCode,
    countryName: userCountry.name,
    cityName: 'Offshore Sector (Sea)',
    isSea: true,
    verifiedBy: 'proximity',
    reason: `Open sea / strategic sector authorized for ${userCountry.name} offshore construction.`,
  };
}
