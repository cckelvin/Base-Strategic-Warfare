import L from 'leaflet';
import { calculateHaversineDistanceKm } from './missionService';
import { formatDecimalToDMS } from './coordinates';
import type { StrategicCity } from './citiesData';

export type ConstructCategory =
  | 'residential'
  | 'commercial'
  | 'industrial'
  | 'special'
  | 'military';

export type StructureStatus = 'operational' | 'damaged' | 'destroyed';

export interface PlacedStructure {
  id: string;
  blueprintId: string;
  name: string;
  category: ConstructCategory;
  countryCode: string;
  ownerCountryCode: string;
  ownerCountryName: string;
  ownerFlagUrl: string;
  cityId?: string;
  cityName?: string;
  lat: number;
  lng: number;
  dms: string;
  hp: number;
  maxHp: number;
  status: StructureStatus;
  incomePerMin: number; // in USD
  defenseBonus: number;
  energyOutputMw: number;
  steelOutputTonsDay: number;
  productionLabel: string;
  builtAt: string;
  lastAttackedAt?: string;
}

export interface CityInfrastructureStats {
  powerGridMw: number;
  powerDemandMw: number;
  steelOutputTonsDay: number;
  industrialOutputPerMin: number;
  defenseRating: number;
  logisticsIndex: number; // 0-100
  operationalCount: number;
  damagedCount: number;
  destroyedCount: number;
  totalBuildings: number;
  byCategory: Record<ConstructCategory, number>;
}

const STORAGE_KEY = 'base_warfare_placed_structures_v1';

export function loadPlacedStructures(): PlacedStructure[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PlacedStructure =>
        Boolean(item && typeof item.id === 'string' && typeof item.lat === 'number' && typeof item.lng === 'number')
    );
  } catch {
    return [];
  }
}

export function savePlacedStructures(structures: PlacedStructure[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(structures));
  } catch {
    // ignore storage quota errors
  }
}

export function findNearestCity(
  lat: number,
  lng: number,
  cities: StrategicCity[],
  maxKm = 450
): StrategicCity | undefined {
  let best: StrategicCity | undefined;
  let bestDist = Infinity;
  for (const city of cities) {
    const d = calculateHaversineDistanceKm(lat, lng, city.lat, city.lng);
    if (d < bestDist && d <= maxKm) {
      bestDist = d;
      best = city;
    }
  }
  return best;
}

export interface StrikeDamageResult {
  updated: PlacedStructure[];
  hits: {
    structure: PlacedStructure;
    damageDealt: number;
    previousHp: number;
    becameDestroyed: boolean;
  }[];
}

/**
 * Calculates strike damage on the 1-1000+ strength scale from an attacking mission payload.
 * E.g. attacking a 500-strength Steel Mill with a medium salvo deals ~200 damage → 300/500 (60% condition).
 */
export function computeMissionStrikeDamage(
  units: { category: string; count: number }[]
): number {
  let total = 0;
  for (const u of units) {
    const c = u.category;
    let weight = 18;
    if (c === 'missile') weight = 95;
    else if (c === 'air') weight = 65;
    else if (c === 'armor') weight = 36;
    else if (c === 'naval') weight = 55;
    else if (c === 'air-defense') weight = 12;
    total += Math.max(0, u.count) * weight;
  }
  return Math.max(95, Math.min(550, Math.round(total * 0.45 + 95)));
}

/**
 * Applies strike damage to all placed structures within `radiusKm` of target coordinate.
 * Any structure whose strength drops to 0 (condition 0%) is permanently removed so it disappears from the map.
 */
export function damageStructuresAtCoordinate(
  structures: PlacedStructure[],
  targetLat: number,
  targetLng: number,
  damagePoints: number,
  radiusKm = 28
): StrikeDamageResult {
  const hits: StrikeDamageResult['hits'] = [];
  const nowIso = new Date().toISOString();
  const survivors: PlacedStructure[] = [];

  for (const s of structures) {
    const dist = calculateHaversineDistanceKm(targetLat, targetLng, s.lat, s.lng);
    if (dist > radiusKm) {
      survivors.push(s);
      continue;
    }

    const falloff = dist <= 6 ? 1 : Math.max(0.65, 1 - (dist - 6) / (radiusKm * 1.5));
    const appliedDamage = Math.max(40, Math.round(damagePoints * falloff));
    const previousHp = s.hp;
    const nextHp = Math.max(0, previousHp - appliedDamage);
    const becameDestroyed = nextHp <= 0;

    const nextStructure: PlacedStructure = {
      ...s,
      hp: nextHp,
      status: becameDestroyed ? 'destroyed' : nextHp < s.maxHp ? 'damaged' : 'operational',
      lastAttackedAt: nowIso,
    };

    hits.push({
      structure: nextStructure,
      damageDealt: appliedDamage,
      previousHp,
      becameDestroyed,
    });

    // If strength/condition hits zero, it disappears from the map!
    if (!becameDestroyed) {
      survivors.push(nextStructure);
    }
  }

  return { updated: survivors, hits };
}

export function repairStructureInList(
  structures: PlacedStructure[],
  structureId: string
): PlacedStructure[] {
  return structures.map((s) =>
    s.id === structureId
      ? {
          ...s,
          hp: s.maxHp,
          status: 'operational',
        }
      : s
  );
}

export function removeStructureFromList(
  structures: PlacedStructure[],
  structureId: string
): PlacedStructure[] {
  return structures.filter((s) => s.id !== structureId);
}

export function createPlacedStructure(
  input: Omit<PlacedStructure, 'id' | 'dms' | 'hp' | 'status' | 'builtAt'> & {
    maxHp: number;
  }
): PlacedStructure {
  return {
    ...input,
    id: `struct-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    dms: formatDecimalToDMS(input.lat, input.lng),
    hp: input.maxHp,
    status: 'operational',
    builtAt: new Date().toISOString(),
  };
}

/**
 * Returns placed buildings located inside or associated with the given city/state.
 */
export function getStructuresForCity(
  structures: PlacedStructure[],
  city: StrategicCity,
  matchRadiusKm = 180
): PlacedStructure[] {
  return structures.filter((s) => {
    if (s.cityId && s.cityId === city.id) return true;
    const dist = calculateHaversineDistanceKm(city.lat, city.lng, s.lat, s.lng);
    return dist <= matchRadiusKm;
  });
}

/**
 * Computes a deterministic baseline hash from a city ID so every real city
 * pulled from the map displays realistic, stable municipal infrastructure stats.
 */
function hashCitySeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function computeCityInfrastructureStats(
  city: StrategicCity,
  cityStructures: PlacedStructure[]
): CityInfrastructureStats {
  const seed = hashCitySeed(`${city.countryCode}-${city.name}`);
  const popMatch = city.population.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*(M|Million|K)?/i);
  let popFactor = 1.4;
  if (popMatch) {
    const n = parseFloat(popMatch[1]);
    const unit = (popMatch[2] || '').toUpperCase();
    if (unit === 'M' || unit === 'MILLION') popFactor = Math.max(0.5, Math.min(8, n / 2));
    else if (unit === 'K') popFactor = Math.max(0.35, Math.min(3, n / 800));
    else if (n > 10000) popFactor = Math.max(0.4, Math.min(8, n / 2000000));
  }

  // Deterministic baseline municipal infrastructure
  let powerGridMw = Math.round((850 + (seed % 1400)) * popFactor);
  let powerDemandMw = Math.round(powerGridMw * (0.62 + ((seed % 22) / 100)));
  let steelOutputTonsDay = Math.round((1200 + (seed % 2800)) * popFactor);
  let industrialOutputPerMin = Math.round((4500000 + (seed % 8500000)) * popFactor);
  let defenseRating =
    (city.defenseStatus === 'Fortified' ? 420 : city.defenseStatus === 'Defended' ? 280 : 180) +
    (seed % 110);
  let logisticsIndex = Math.min(98, 52 + (seed % 34));

  const byCategory: Record<ConstructCategory, number> = {
    residential: 0,
    commercial: 0,
    industrial: 0,
    special: 0,
    military: 0,
  };

  let operationalCount = 0;
  let damagedCount = 0;
  let destroyedCount = 0;

  for (const s of cityStructures) {
    byCategory[s.category] = (byCategory[s.category] || 0) + 1;
    if (s.status === 'operational') operationalCount++;
    else if (s.status === 'damaged') damagedCount++;
    else destroyedCount++;

    // Only operational or damaged structures contribute (damaged at 50%)
    const efficiency =
      s.status === 'destroyed' ? 0 : s.status === 'damaged' ? Math.max(0.25, s.hp / s.maxHp) : 1;

    industrialOutputPerMin += Math.round(s.incomePerMin * efficiency);
    defenseRating += Math.round(s.defenseBonus * efficiency);
    if (s.energyOutputMw >= 0) {
      powerGridMw += Math.round(s.energyOutputMw * efficiency);
    } else {
      powerDemandMw += Math.round(Math.abs(s.energyOutputMw) * efficiency);
    }
    steelOutputTonsDay += Math.round(s.steelOutputTonsDay * efficiency);
    if (s.category === 'commercial' || s.category === 'industrial') {
      logisticsIndex = Math.min(100, logisticsIndex + Math.round(2 * efficiency));
    }
  }

  return {
    powerGridMw,
    powerDemandMw,
    steelOutputTonsDay,
    industrialOutputPerMin,
    defenseRating,
    logisticsIndex,
    operationalCount,
    damagedCount,
    destroyedCount,
    totalBuildings: cityStructures.length,
    byCategory,
  };
}

function getStructureSvgGlyph(blueprintId: string, category: ConstructCategory, color: string): string {
  if (blueprintId === 'ind-steel-mill' || blueprintId === 'ind-aluminum-smelter') {
    // Steel mill with smokestacks & molten roof glow
    return `
      <rect x="6" y="15" width="20" height="12" rx="1.5" fill="#18181b" stroke="${color}" stroke-width="2"/>
      <rect x="9" y="6" width="4" height="10" fill="#27272a" stroke="${color}" stroke-width="1.5"/>
      <rect x="16" y="8" width="4" height="8" fill="#27272a" stroke="${color}" stroke-width="1.5"/>
      <path d="M10 27v-5h4v5M18 27v-5h4v5" stroke="${color}" stroke-width="1.6"/>
      <circle cx="11" cy="4.5" r="1.6" fill="#f97316"/>
      <circle cx="18" cy="6" r="1.4" fill="#fb923c"/>
    `;
  }
  if (blueprintId === 'ind-oil-refinery') {
    return `
      <rect x="7" y="18" width="18" height="9" rx="1" fill="#18181b" stroke="${color}" stroke-width="2"/>
      <rect x="10" y="9" width="4" height="9" rx="2" fill="#27272a" stroke="${color}" stroke-width="1.5"/>
      <rect x="18" y="11" width="5" height="7" rx="1.5" fill="#27272a" stroke="${color}" stroke-width="1.5"/>
      <path d="M12 6c1.5 1.5 1.5 2.8 0 3.2-1.5-.4-1.5-1.7 0-3.2z" fill="#f59e0b"/>
    `;
  }
  if (blueprintId === 'ind-power-plant' || blueprintId === 'spe-fusion-reactor') {
    return `
      <path d="M9 27l2-13h10l2 13H9z" fill="#18181b" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>
      <path d="M17 7l-4 7h4l-2 7 5-8h-4l1-6z" fill="#facc15"/>
    `;
  }
  if (category === 'industrial') {
    return `
      <polygon points="5,27 5,14 12,18 12,14 19,18 19,14 27,18 27,27" fill="#18181b" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>
      <rect x="21" y="7" width="4" height="10" fill="#27272a" stroke="${color}" stroke-width="1.5"/>
    `;
  }
  if (category === 'residential') {
    return `
      <polygon points="16,6 5,15 8,15 8,27 24,27 24,15 27,15" fill="#18181b" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>
      <rect x="13" y="19" width="6" height="8" fill="${color}" fill-opacity="0.35"/>
    `;
  }
  if (category === 'commercial') {
    return `
      <rect x="7" y="9" width="9" height="18" fill="#18181b" stroke="${color}" stroke-width="2"/>
      <rect x="16" y="14" width="9" height="13" fill="#18181b" stroke="${color}" stroke-width="2"/>
      <path d="M10 13h3M10 17h3M10 21h3M19 18h3M19 22h3" stroke="${color}" stroke-width="1.5"/>
    `;
  }
  if (category === 'military') {
    return `
      <path d="M16 5l10 4v8c0 6-4.5 9.5-10 11-5.5-1.5-10-5-10-11V9l10-4z" fill="#18181b" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>
      <circle cx="16" cy="16" r="3" fill="${color}"/>
    `;
  }
  return `
    <polygon points="16,4 26,16 16,28 6,16" fill="#18181b" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="16" cy="16" r="3.5" fill="${color}"/>
  `;
}

/**
 * Lightweight, GPU-friendly Leaflet DivIcon for live buildings/industries on the map.
 * Avoids CSS drop-shadow/blur/ping spam so panning stays smooth even with dozens of sites.
 */
export function createStructureMapIcon(structure: PlacedStructure): L.DivIcon {
  const hpPct = Math.max(0, Math.min(100, Math.round((structure.hp / structure.maxHp) * 100)));

  let accentColor = '#f59e0b'; // industrial amber
  if (structure.category === 'residential') accentColor = '#10b981';
  else if (structure.category === 'commercial') accentColor = '#06b6d4';
  else if (structure.category === 'special') accentColor = '#a855f7';
  else if (structure.category === 'military') accentColor = '#ef4444';

  if (structure.status === 'damaged') accentColor = '#f97316';
  if (structure.status === 'destroyed') accentColor = '#71717a';

  const hpBarColor =
    structure.status === 'destroyed'
      ? '#52525b'
      : hpPct > 60
      ? '#10b981'
      : hpPct > 30
      ? '#f59e0b'
      : '#ef4444';

  const badgeHtml =
    structure.status === 'destroyed'
      ? `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:16px;color:#ef4444;line-height:1;">✕</div>`
      : '';

  const shortLabel = structure.name.length > 18 ? `${structure.name.slice(0, 16)}…` : structure.name;

  return L.divIcon({
    className: 'placed-structure-marker-icon',
    iconSize: [34, 42],
    iconAnchor: [17, 21],
    html: `
      <div style="position:relative;width:34px;height:42px;display:flex;flex-direction:column;align-items:center;cursor:pointer;" title="${shortLabel} (${structure.status.toUpperCase()})">
        <div style="position:relative;width:30px;height:30px;border-radius:7px;background:rgba(9,9,11,0.92);border:1.8px solid ${accentColor};display:flex;align-items:center;justify-content:center;">
          <svg width="24" height="24" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" style="opacity:${structure.status === 'destroyed' ? '0.45' : '1'};">
            ${getStructureSvgGlyph(structure.blueprintId, structure.category, accentColor)}
          </svg>
          ${badgeHtml}
          <img src="${structure.ownerFlagUrl}" loading="lazy" decoding="async" alt="" style="position:absolute;top:-5px;right:-6px;width:13px;height:9px;object-fit:cover;border-radius:2px;border:1px solid #000;" />
        </div>
        <div style="width:28px;height:3px;border-radius:2px;background:#27272a;margin-top:2px;overflow:hidden;border:0.5px solid #09090b;">
          <div style="width:${hpPct}%;height:100%;background:${hpBarColor};"></div>
        </div>
      </div>
    `,
  });
}
