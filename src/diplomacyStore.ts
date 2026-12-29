import { COUNTRIES } from './countries';
import { calculateHaversineDistanceKm } from './missionService';
import type { MilitaryBase } from './militaryBases';

export interface DiplomaticMessage {
  id: string;
  sender: 'player' | 'leader';
  text: string;
  timestamp: string;
}

export interface TradeDeal {
  id: string;
  name: string;
  profitPerMin: number;
  signedAt: string;
}

export interface DiplomacyState {
  relations: Record<string, number>;
  wars: Record<string, boolean>;
  treaties: Record<string, { signedAt: string; type: 'non-aggression' | 'alliance' }>;
  tradeDeals: Record<string, TradeDeal[]>;
  messages: Record<string, DiplomaticMessage[]>;
  ceasefireUntil: Record<string, number>;
}

const DIPLOMACY_KEY = 'base_warfare_diplomacy_state_v1';
const LEGACY_RELATIONS_KEY = 'base_warfare_diplomacy_relations_v1';
const BASE_INTEGRITY_KEY = 'base_warfare_base_integrity_v1';

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function computeConditionPercent(strength: number, maxStrength: number): number {
  if (maxStrength <= 0) return 0;
  if (strength <= 0) return 0;
  return Math.max(1, Math.min(100, Math.round((strength / maxStrength) * 100)));
}

export function defaultRelationFor(userCountryCode: string, targetCode: string): number {
  if (userCountryCode.toUpperCase() === targetCode.toUpperCase()) return 100;
  const seed = hashSeed(`${userCountryCode.toUpperCase()}-${targetCode.toUpperCase()}`);
  return 18 + (seed % 71);
}

export function loadDiplomacyState(userCountryCode: string): DiplomacyState {
  try {
    const raw = localStorage.getItem(DIPLOMACY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DiplomacyState>;
      const relations: Record<string, number> = { ...(parsed.relations || {}) };
      for (const c of COUNTRIES) {
        if (typeof relations[c.code] !== 'number') {
          relations[c.code] = defaultRelationFor(userCountryCode, c.code);
        }
      }
      return {
        relations,
        wars: parsed.wars || {},
        treaties: parsed.treaties || {},
        tradeDeals: parsed.tradeDeals || {},
        messages: parsed.messages || {},
        ceasefireUntil: parsed.ceasefireUntil || {},
      };
    }
  } catch {
    // fallback
  }

  const relations: Record<string, number> = {};
  try {
    const legacy = localStorage.getItem(LEGACY_RELATIONS_KEY);
    if (legacy) {
      const parsedLegacy = JSON.parse(legacy);
      if (parsedLegacy && typeof parsedLegacy === 'object') {
        Object.assign(relations, parsedLegacy);
      }
    }
  } catch {
    // ignore
  }

  for (const c of COUNTRIES) {
    if (typeof relations[c.code] !== 'number') {
      relations[c.code] = defaultRelationFor(userCountryCode, c.code);
    }
  }

  return {
    relations,
    wars: {},
    treaties: {},
    tradeDeals: {},
    messages: {},
    ceasefireUntil: {},
  };
}

export function saveDiplomacyState(state: DiplomacyState): void {
  try {
    localStorage.setItem(DIPLOMACY_KEY, JSON.stringify(state));
    localStorage.setItem(LEGACY_RELATIONS_KEY, JSON.stringify(state.relations));
  } catch {
    // ignore quota errors
  }
}

export function generateLeaderReply(
  countryName: string,
  intent: 'peace' | 'trade' | 'warning' | 'intel' | 'custom',
  relation: number,
  isAtWar: boolean,
  hasTreaty: boolean
): string {
  if (isAtWar) {
    if (intent === 'peace') {
      return relation >= 25
        ? `High Command of ${countryName}: Our generals are willing to hear a ceasefire proposal. End your strikes first.`
        : `Office of ${countryName}: Your forces provoked this war. Expect relentless retaliation until you withdraw!`;
    }
    return `Ministry of Defense (${countryName}): Diplomatic channels are frozen during active conflict. Declare a ceasefire to negotiate.`;
  }

  if (intent === 'trade') {
    return relation >= 50
      ? `Trade Ministry of ${countryName}: We welcome mutually profitable trade contracts with your nation.`
      : `Trade Ministry of ${countryName}: Relations are tense (${relation}%). Offer diplomatic aid to unlock better rates.`;
  }
  if (intent === 'warning') {
    return relation >= 65
      ? `${countryName} Leadership: This aggressive posture surprises us. Let us resolve disputes through our alliance.`
      : `${countryName} High Command: Do not threaten our borders. Our air defenses and strike wings are fully armed.`;
  }
  if (intent === 'intel') {
    return hasTreaty || relation >= 70
      ? `${countryName} Intelligence: Sharing regional radar sweeps under mutual cooperation protocol.`
      : `${countryName} Intelligence: Classified defense data is only shared with trusted allies (70%+ relation).`;
  }
  if (intent === 'peace') {
    return hasTreaty
      ? `${countryName} Leadership: Our signed treaty guarantees peace and mutual respect between our capitals.`
      : `${countryName} Leadership: We are open to signing a non-aggression treaty to stabilize the region.`;
  }
  return relation >= 60
    ? `${countryName} Office: Dispatch received. We value our constructive ties (${relation}%).`
    : `${countryName} Office: Message logged. Our command is monitoring your movements closely.`;
}

// ============================================================================
// BASE INTEGRITY (STRENGTH 1-1000+ & CONDITION 1-100%)
// ============================================================================

export interface BaseIntegrityRecord {
  strength: number;
  maxStrength: number;
  destroyed?: boolean;
}

export function loadBaseIntegrityMap(): Record<string, BaseIntegrityRecord> {
  try {
    const raw = localStorage.getItem(BASE_INTEGRITY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveBaseIntegrityMap(map: Record<string, BaseIntegrityRecord>): void {
  try {
    localStorage.setItem(BASE_INTEGRITY_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

export function getDefaultBaseMaxStrength(base: MilitaryBase): number {
  const unitBonus = Math.min(800, Math.round(base.units.reduce((s, u) => s + u.count, 0) * 1.4));
  const capitalBonus = base.isCapital ? 400 : 150;
  return 800 + capitalBonus + unitBonus;
}

export function getBaseIntegrity(
  base: MilitaryBase,
  integrityMap: Record<string, BaseIntegrityRecord>
): { strength: number; maxStrength: number; condition: number; destroyed: boolean } {
  const existing = integrityMap[base.id];
  if (existing) {
    const maxStrength = Math.max(1, existing.maxStrength);
    const strength = Math.max(0, existing.strength);
    return {
      strength,
      maxStrength,
      condition: computeConditionPercent(strength, maxStrength),
      destroyed: Boolean(existing.destroyed || strength <= 0),
    };
  }
  const maxStrength = getDefaultBaseMaxStrength(base);
  return {
    strength: maxStrength,
    maxStrength,
    condition: 100,
    destroyed: false,
  };
}

export function damageBasesAtCoordinate(
  bases: MilitaryBase[],
  integrityMap: Record<string, BaseIntegrityRecord>,
  targetLat: number,
  targetLng: number,
  damagePoints: number,
  attackerCountryCode: string,
  radiusKm = 35
): {
  updatedMap: Record<string, BaseIntegrityRecord>;
  hits: {
    base: MilitaryBase;
    damageDealt: number;
    strength: number;
    maxStrength: number;
    condition: number;
    destroyed: boolean;
  }[];
} {
  const updatedMap: Record<string, BaseIntegrityRecord> = { ...integrityMap };
  const hits: {
    base: MilitaryBase;
    damageDealt: number;
    strength: number;
    maxStrength: number;
    condition: number;
    destroyed: boolean;
  }[] = [];

  for (const base of bases) {
    if (base.countryCode.toUpperCase() === attackerCountryCode.toUpperCase()) continue;
    const current = getBaseIntegrity(base, updatedMap);
    if (current.destroyed) continue;

    const dist = calculateHaversineDistanceKm(targetLat, targetLng, base.lat, base.lng);
    if (dist > radiusKm) continue;

    const falloff = dist <= 8 ? 1 : Math.max(0.65, 1 - (dist - 8) / (radiusKm * 1.5));
    const dmg = Math.max(30, Math.round(damagePoints * falloff));
    const nextStrength = Math.max(0, current.strength - dmg);
    const destroyed = nextStrength <= 0;
    const condition = computeConditionPercent(nextStrength, current.maxStrength);

    updatedMap[base.id] = {
      strength: nextStrength,
      maxStrength: current.maxStrength,
      destroyed,
    };

    hits.push({
      base,
      damageDealt: dmg,
      strength: nextStrength,
      maxStrength: current.maxStrength,
      condition,
      destroyed,
    });
  }

  return { updatedMap, hits };
}

export function computeUnitSquadStrength(units: { category: string; count: number }[]): number {
  let total = 0;
  for (const u of units) {
    let perUnit = 10;
    if (u.category === 'missile') perUnit = 40;
    else if (u.category === 'air') perUnit = 38;
    else if (u.category === 'armor') perUnit = 26;
    else if (u.category === 'naval') perUnit = 55;
    else if (u.category === 'air-defense') perUnit = 22;
    total += Math.max(1, u.count) * perUnit;
  }
  return Math.max(250, Math.min(2500, Math.round(total + 150)));
}
