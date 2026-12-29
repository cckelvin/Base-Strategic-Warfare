// Autonomous NPC Nation Engine:
// Gives foreign countries full parity with the player:
// - Own industrial, energy, defense, and offshore sea facilities (live on map, destructible)
// - Autonomous construction of new land & sea Military Bases (3D models on map)
// - Autonomous unit reinforcement / purchasing
// - Autonomous NPC-vs-NPC wars, strikes, deployments, and ceasefires

import { COUNTRIES } from './countries';
import { formatDecimalToDMS } from './coordinates';
import {
  MilitaryBase,
  saveConstructedBase,
  deployUnitsToBase,
  getUnitCategory,
} from './militaryBases';
import {
  PlacedStructure,
  createPlacedStructure,
} from './structuresStore';
import { ActiveMission, createMission, MissionSquadUnit } from './missionService';
import { StrategicCity } from './citiesData';
import {
  BaseIntegrityRecord,
  getBaseIntegrity,
  DiplomacyState,
} from './diplomacyStore';

const NPC_STATE_KEY = 'base_warfare_npc_world_v1';

export interface NpcWorldState {
  seeded: boolean;
  treasuries: Record<string, number>;
  npcWars: Record<string, boolean>; // key: "AAA::BBB" sorted alphabetically
  lastActionAt: number;
}

const MAJOR_NPC_CODES = [
  'US', 'RU', 'CN', 'GB', 'FR', 'DE', 'JP', 'IN',
  'BR', 'KR', 'TR', 'IL', 'UA', 'SA', 'IR', 'PK',
  'AU', 'CA', 'NG', 'EG', 'PL', 'IT', 'ES', 'ID',
];

// Realistic offshore sea platform coordinates near major maritime powers
const OFFSHORE_SEA_SPOTS: Record<string, { lat: number; lng: number; label: string }[]> = {
  US: [
    { lat: 27.4, lng: -89.8, label: 'Gulf of Mexico (Sea)' },
    { lat: 36.2, lng: -73.8, label: 'Atlantic Shelf (Sea)' },
  ],
  CN: [
    { lat: 18.6, lng: 113.8, label: 'South China Sea Platform' },
    { lat: 34.4, lng: 122.4, label: 'Yellow Sea Sector' },
  ],
  GB: [
    { lat: 57.5, lng: 1.8, label: 'North Sea Rig Sector' },
  ],
  RU: [
    { lat: 70.2, lng: 36.5, label: 'Barents Sea Sector' },
  ],
  JP: [
    { lat: 31.8, lng: 141.4, label: 'Philippine Sea Platform' },
  ],
  BR: [
    { lat: -24.2, lng: -41.5, label: 'Santos Basin Offshore' },
  ],
  NG: [
    { lat: 3.4, lng: 5.8, label: 'Gulf of Guinea Rig' },
  ],
  SA: [
    { lat: 26.8, lng: 51.2, label: 'Persian Gulf Rig' },
  ],
  NO: [
    { lat: 60.4, lng: 2.9, label: 'North Sea Platform' },
  ],
  AU: [
    { lat: -19.2, lng: 115.6, label: 'Timor Sea Platform' },
  ],
  IN: [
    { lat: 18.4, lng: 70.6, label: 'Arabian Sea Rig' },
  ],
};

// Default rival pairs so the world occasionally sees authentic geopolitical skirmishes
const RIVAL_PAIRS: [string, string][] = [
  ['RU', 'UA'],
  ['IR', 'IL'],
  ['IN', 'PK'],
  ['CN', 'TW'],
  ['KR', 'KP'],
  ['US', 'CN'],
  ['US', 'RU'],
  ['US', 'IR'],
  ['SA', 'IR'],
  ['TR', 'IL'],
];

export function makeWarPairKey(a: string, b: string): string {
  return [a.toUpperCase(), b.toUpperCase()].sort().join('::');
}

export function loadNpcWorldState(): NpcWorldState {
  try {
    const raw = localStorage.getItem(NPC_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<NpcWorldState>;
      return {
        seeded: Boolean(parsed.seeded),
        treasuries: parsed.treasuries || {},
        npcWars: parsed.npcWars || {},
        lastActionAt: parsed.lastActionAt || 0,
      };
    }
  } catch {
    // ignore
  }
  const treasuries: Record<string, number> = {};
  MAJOR_NPC_CODES.forEach((code) => {
    treasuries[code] = 450_000_000 + Math.floor(Math.random() * 650_000_000);
  });
  return {
    seeded: false,
    treasuries,
    npcWars: {
      [makeWarPairKey('RU', 'UA')]: true,
    },
    lastActionAt: 0,
  };
}

export function saveNpcWorldState(state: NpcWorldState): void {
  try {
    localStorage.setItem(NPC_STATE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

interface NpcBlueprintSpec {
  id: string;
  name: string;
  category: PlacedStructure['category'];
  cost: number;
  maxHp: number;
  incomePerMin: number;
  defenseBonus: number;
  energyOutputMw: number;
  steelOutputTonsDay: number;
  productionLabel: string;
}

const NPC_BLUEPRINTS: NpcBlueprintSpec[] = [
  {
    id: 'ind-steel-mill',
    name: 'Integrated Steel Mill',
    category: 'industrial',
    cost: 48_000_000,
    maxHp: 500,
    incomePerMin: 9_500_000,
    defenseBonus: 35,
    energyOutputMw: -140,
    steelOutputTonsDay: 14500,
    productionLabel: '14,500 t/day structural steel',
  },
  {
    id: 'ind-oil-refinery',
    name: 'Petrochemical Oil Refinery',
    category: 'industrial',
    cost: 62_000_000,
    maxHp: 450,
    incomePerMin: 12_800_000,
    defenseBonus: 15,
    energyOutputMw: 220,
    steelOutputTonsDay: 0,
    productionLabel: '240,000 bbl/day fuel',
  },
  {
    id: 'ind-power-plant',
    name: 'Industrial Power Station',
    category: 'industrial',
    cost: 55_000_000,
    maxHp: 480,
    incomePerMin: 6_400_000,
    defenseBonus: 10,
    energyOutputMw: 1650,
    steelOutputTonsDay: 0,
    productionLabel: '+1,650 MW grid power',
  },
  {
    id: 'mil-sam-battery',
    name: 'Patriot SAM Air-Defense Battery',
    category: 'military',
    cost: 60_000_000,
    maxHp: 520,
    incomePerMin: 0,
    defenseBonus: 420,
    energyOutputMw: -40,
    steelOutputTonsDay: 0,
    productionLabel: '500km SAM dome',
  },
  {
    id: 'mil-drone-hive',
    name: 'Autonomous Drone Swarm Hive',
    category: 'military',
    cost: 140_000_000,
    maxHp: 680,
    incomePerMin: 0,
    defenseBonus: 360,
    energyOutputMw: -70,
    steelOutputTonsDay: 0,
    productionLabel: '350km swarm interdict',
  },
  {
    id: 'mil-ballistic-silo',
    name: 'Hardened ICBM Deterrence Silo',
    category: 'military',
    cost: 450_000_000,
    maxHp: 1250,
    incomePerMin: 0,
    defenseBonus: 1200,
    energyOutputMw: -110,
    steelOutputTonsDay: 0,
    productionLabel: 'Auto ICBM counter',
  },
];

function getCountryInfo(code: string) {
  const upper = code.toUpperCase();
  const c = COUNTRIES.find((x) => x.code.toUpperCase() === upper);
  return {
    code: upper,
    name: c?.name || upper,
    flagUrl: c?.flagUrl || `https://flagcdn.com/w80/${upper.toLowerCase()}.png`,
  };
}

/**
 * Seeds initial real-world facilities (Steel Mills, Refineries, SAM Domes, Offshore Sea Platforms)
 * for major NPC countries so the world map is alive right from the first launch.
 */
export function seedInitialNpcFacilities(
  playerCountryCode: string,
  allBases: MilitaryBase[],
  existingStructures: PlacedStructure[]
): PlacedStructure[] {
  const playerUpper = playerCountryCode.toUpperCase();
  const created: PlacedStructure[] = [];

  for (const code of MAJOR_NPC_CODES.slice(0, 12)) {
    if (code === playerUpper) continue;
    // Skip if this nation already has facilities
    if (existingStructures.some((s) => s.ownerCountryCode.toUpperCase() === code)) continue;

    const base = allBases.find((b) => b.countryCode.toUpperCase() === code);
    if (!base) continue;

    const info = getCountryInfo(code);
    // 1) Industrial facility near capital base
    const indBp = Math.random() > 0.4 ? NPC_BLUEPRINTS[0] : NPC_BLUEPRINTS[1];
    created.push(
      createPlacedStructure({
        blueprintId: indBp.id,
        name: `${info.name} ${indBp.name}`,
        category: indBp.category,
        countryCode: code,
        ownerCountryCode: code,
        ownerCountryName: info.name,
        ownerFlagUrl: info.flagUrl,
        lat: Number((base.lat + (Math.random() - 0.5) * 1.6).toFixed(4)),
        lng: Number((base.lng + (Math.random() - 0.5) * 1.6).toFixed(4)),
        maxHp: indBp.maxHp,
        incomePerMin: indBp.incomePerMin,
        defenseBonus: indBp.defenseBonus,
        energyOutputMw: indBp.energyOutputMw,
        steelOutputTonsDay: indBp.steelOutputTonsDay,
        productionLabel: indBp.productionLabel,
      })
    );

    // 2) Active air-defense SAM dome guarding their territory
    const samBp = NPC_BLUEPRINTS[3];
    created.push(
      createPlacedStructure({
        blueprintId: samBp.id,
        name: `${info.name} SAM Battery`,
        category: 'military',
        countryCode: code,
        ownerCountryCode: code,
        ownerCountryName: info.name,
        ownerFlagUrl: info.flagUrl,
        lat: Number((base.lat + (Math.random() - 0.5) * 0.9).toFixed(4)),
        lng: Number((base.lng + (Math.random() - 0.5) * 0.9).toFixed(4)),
        maxHp: samBp.maxHp,
        incomePerMin: 0,
        defenseBonus: samBp.defenseBonus,
        energyOutputMw: samBp.energyOutputMw,
        steelOutputTonsDay: 0,
        productionLabel: samBp.productionLabel,
      })
    );

    // 3) Offshore sea oil refinery / platform if nation has a known maritime spot
    const seaSpot = OFFSHORE_SEA_SPOTS[code]?.[0];
    if (seaSpot) {
      const rigBp = NPC_BLUEPRINTS[1];
      created.push(
        createPlacedStructure({
          blueprintId: rigBp.id,
          name: `${info.name} Offshore Rig`,
          category: 'industrial',
          countryCode: code,
          ownerCountryCode: code,
          ownerCountryName: info.name,
          ownerFlagUrl: info.flagUrl,
          cityName: seaSpot.label,
          lat: seaSpot.lat,
          lng: seaSpot.lng,
          maxHp: rigBp.maxHp + 100,
          incomePerMin: rigBp.incomePerMin,
          defenseBonus: 30,
          energyOutputMw: rigBp.energyOutputMw,
          steelOutputTonsDay: 0,
          productionLabel: `${rigBp.productionLabel} (Offshore)`,
        })
      );
    }
  }

  return created;
}

export interface NpcTickContext {
  playerCountryCode: string;
  npcState: NpcWorldState;
  allBases: MilitaryBase[];
  baseIntegrityMap: Record<string, BaseIntegrityRecord>;
  placedStructures: PlacedStructure[];
  activeMissions: ActiveMission[];
  cities: StrategicCity[];
  diplomacyState: DiplomacyState;
}

export interface NpcTickResult {
  nextNpcState: NpcWorldState;
  newStructure?: PlacedStructure;
  newBase?: MilitaryBase;
  newMission?: ActiveMission;
  basesModified?: boolean;
  notification?: {
    title: string;
    summary: string;
    detail: string;
    severity: 'info' | 'alert' | 'critical';
  };
}

/**
 * Executes one autonomous world simulation tick for NPC nations:
 * earns economy income, constructs new facilities (land or sea), constructs new
 * 3D military bases, reinforces garrisons, starts/ends NPC-vs-NPC wars, and
 * launches strikes/deployments against rivals.
 */
export function runNpcAutonomousTick(ctx: NpcTickContext): NpcTickResult {
  const playerCode = ctx.playerCountryCode.toUpperCase();
  const nextTreasuries: Record<string, number> = { ...ctx.npcState.treasuries };
  const nextNpcWars: Record<string, boolean> = { ...ctx.npcState.npcWars };

  // 1) Passive income for all major NPC nations (base GDP + operational facilities)
  const npcCodes = MAJOR_NPC_CODES.filter((c) => c !== playerCode);
  for (const code of npcCodes) {
    let income = 18_000_000;
    for (const s of ctx.placedStructures) {
      if (s.ownerCountryCode.toUpperCase() === code && s.status !== 'destroyed') {
        income += Math.round(s.incomePerMin * 0.45);
      }
    }
    nextTreasuries[code] = Math.min(8_000_000_000, (nextTreasuries[code] ?? 400_000_000) + income);
  }

  const nextNpcState: NpcWorldState = {
    seeded: true,
    treasuries: nextTreasuries,
    npcWars: nextNpcWars,
    lastActionAt: Date.now(),
  };

  // Pick a random active NPC country to take an autonomous turn
  const actorCode = npcCodes[Math.floor(Math.random() * npcCodes.length)];
  if (!actorCode) return { nextNpcState };

  const actorInfo = getCountryInfo(actorCode);
  const actorBases = ctx.allBases.filter(
    (b) =>
      b.countryCode.toUpperCase() === actorCode &&
      !getBaseIntegrity(b, ctx.baseIntegrityMap).destroyed
  );
  if (actorBases.length === 0) return { nextNpcState };

  const actorTreasury = nextTreasuries[actorCode] ?? 400_000_000;
  const npcExtraBases = ctx.allBases.filter(
    (b) => b.isConstructed && b.countryCode.toUpperCase() !== playerCode
  );
  const npcStructures = ctx.placedStructures.filter(
    (s) => s.ownerCountryCode.toUpperCase() !== playerCode
  );
  const activeNpcMissions = ctx.activeMissions.filter(
    (m) =>
      m.isAiMission &&
      m.status !== 'completed'
  );

  const roll = Math.random();

  // Action A: Construct a new land or offshore sea Military Base (capped at 14 NPC-built extra bases)
  if (roll < 0.16 && actorTreasury >= 220_000_000 && npcExtraBases.length < 14) {
    const useSea =
      Boolean(OFFSHORE_SEA_SPOTS[actorCode]?.length) && Math.random() < 0.4;
    let lat: number;
    let lng: number;
    let regionLabel: string;

    if (useSea) {
      const spots = OFFSHORE_SEA_SPOTS[actorCode];
      const spot = spots[Math.floor(Math.random() * spots.length)];
      lat = Number((spot.lat + (Math.random() - 0.5) * 2.2).toFixed(4));
      lng = Number((spot.lng + (Math.random() - 0.5) * 2.2).toFixed(4));
      regionLabel = `${spot.label}`;
    } else {
      const actorCities = ctx.cities.filter((c) => c.countryCode.toUpperCase() === actorCode);
      if (actorCities.length > 0) {
        const city = actorCities[Math.floor(Math.random() * actorCities.length)];
        lat = Number((city.lat + (Math.random() - 0.5) * 0.9).toFixed(4));
        lng = Number((city.lng + (Math.random() - 0.5) * 0.9).toFixed(4));
        regionLabel = city.name;
      } else {
        const home = actorBases[0];
        lat = Number((home.lat + (Math.random() - 0.5) * 2.4).toFixed(4));
        lng = Number((home.lng + (Math.random() - 0.5) * 2.4).toFixed(4));
        regionLabel = actorInfo.name;
      }
    }

    const baseId = `npc-base-${actorCode.toLowerCase()}-${Date.now()}`;
    const dms = formatDecimalToDMS(lat, lng);
    const newBase: MilitaryBase = {
      id: baseId,
      name: useSea
        ? `${actorInfo.name} Offshore Sea Base`
        : `${regionLabel} Forward Base`,
      codeName: useSea ? 'NPC-SEA-CITADEL' : 'NPC-FOB',
      countryName: actorInfo.name,
      countryCode: actorCode,
      flagUrl: actorInfo.flagUrl,
      lat,
      lng,
      dms,
      status: 'Operational',
      isCapital: false,
      isConstructed: true,
      region: regionLabel,
      reports: [
        {
          id: `rep-${Date.now()}`,
          timeAgo: 'Just now',
          type: 'intel',
          text: `${actorInfo.name} autonomously constructed this ${useSea ? 'offshore sea' : 'forward military'} base.`,
        },
      ],
      units: [
        { id: `${baseId}-inf`, name: 'Garrison Infantry', count: 900, type: 'infantry', code: 'GARRISON' },
        { id: `${baseId}-air`, name: 'Strike Fighters', count: 20, type: 'aircraft', code: 'AIR-WING' },
        { id: `${baseId}-tnk`, name: 'Battle Tanks', count: 28, type: 'armor', code: 'ARMOR' },
        { id: `${baseId}-sam`, name: 'SAM Defense Battery', count: 8, type: 'air-defense', code: 'SAM-NET' },
        { id: `${baseId}-msl`, name: 'Cruise Missiles', count: 24, type: 'missile', code: 'SALVO' },
      ],
    };

    saveConstructedBase(newBase);
    nextTreasuries[actorCode] = actorTreasury - (useSea ? 240_000_000 : 180_000_000);

    return {
      nextNpcState,
      newBase,
      basesModified: true,
      notification: {
        title: `${actorInfo.name.toUpperCase()} BUILT NEW BASE`,
        summary: `Satellite radar detected new ${useSea ? 'offshore sea' : 'military'} base at ${regionLabel}.`,
        detail: `${newBase.name} (${dms}) is now active with aircraft, armor, SAMs, and cruise missiles.`,
        severity: 'alert',
      },
    };
  }

  // Action B: Construct a new facility (Industrial, SAM, Drone Hive, ICBM, or Sea Rig)
  if (roll < 0.42 && actorTreasury >= 85_000_000 && npcStructures.length < 50) {
    const affordable = NPC_BLUEPRINTS.filter((bp) => actorTreasury >= bp.cost);
    if (affordable.length > 0) {
      const bp = affordable[Math.floor(Math.random() * affordable.length)];
      const useSea =
        Boolean(OFFSHORE_SEA_SPOTS[actorCode]?.length) &&
        (bp.id === 'ind-oil-refinery' || bp.id === 'mil-sam-battery') &&
        Math.random() < 0.35;

      let lat: number;
      let lng: number;
      let locLabel: string | undefined;

      if (useSea) {
        const spots = OFFSHORE_SEA_SPOTS[actorCode];
        const spot = spots[Math.floor(Math.random() * spots.length)];
        lat = Number((spot.lat + (Math.random() - 0.5) * 1.8).toFixed(4));
        lng = Number((spot.lng + (Math.random() - 0.5) * 1.8).toFixed(4));
        locLabel = spot.label;
      } else {
        const actorCities = ctx.cities.filter((c) => c.countryCode.toUpperCase() === actorCode);
        if (actorCities.length > 0) {
          const city = actorCities[Math.floor(Math.random() * actorCities.length)];
          lat = Number((city.lat + (Math.random() - 0.5) * 1.2).toFixed(4));
          lng = Number((city.lng + (Math.random() - 0.5) * 1.2).toFixed(4));
          locLabel = city.name;
        } else {
          const base = actorBases[Math.floor(Math.random() * actorBases.length)];
          lat = Number((base.lat + (Math.random() - 0.5) * 2.0).toFixed(4));
          lng = Number((base.lng + (Math.random() - 0.5) * 2.0).toFixed(4));
          locLabel = actorInfo.name;
        }
      }

      const newStructure = createPlacedStructure({
        blueprintId: bp.id,
        name: `${actorInfo.name} ${bp.name}`,
        category: bp.category,
        countryCode: actorCode,
        ownerCountryCode: actorCode,
        ownerCountryName: actorInfo.name,
        ownerFlagUrl: actorInfo.flagUrl,
        cityName: locLabel,
        lat,
        lng,
        maxHp: bp.maxHp,
        incomePerMin: bp.incomePerMin,
        defenseBonus: bp.defenseBonus,
        energyOutputMw: bp.energyOutputMw,
        steelOutputTonsDay: bp.steelOutputTonsDay,
        productionLabel: useSea ? `${bp.productionLabel} (Offshore)` : bp.productionLabel,
      });

      nextTreasuries[actorCode] = actorTreasury - bp.cost;
      return {
        nextNpcState,
        newStructure,
        notification: {
          title: `${actorInfo.name.toUpperCase()} CONSTRUCTED FACILITY`,
          summary: `Built ${bp.name}${locLabel ? ` near ${locLabel}` : ''}.`,
          detail: `Live on map at ${newStructure.dms}. Active economy/defense bonus applied.`,
          severity: 'info',
        },
      };
    }
  }

  // Action C: Reinforce garrison units at an NPC base
  if (roll < 0.58 && actorTreasury >= 50_000_000) {
    const base = actorBases[Math.floor(Math.random() * actorBases.length)];
    const reinforceTypes: { name: string; count: number; cat: 'aircraft' | 'armor' | 'missile' | 'infantry'; code: string; cost: number }[] = [
      { name: 'Strike Fighters', count: 4, cat: 'aircraft', code: 'AIR-REINF', cost: 40_000_000 },
      { name: 'Main Battle Tanks', count: 6, cat: 'armor', code: 'ARMOR-REINF', cost: 28_000_000 },
      { name: 'Tactical Cruise Missiles', count: 6, cat: 'missile', code: 'MSL-REINF', cost: 35_000_000 },
      { name: 'Infantry Battalion', count: 250, cat: 'infantry', code: 'INF-REINF', cost: 18_000_000 },
    ];
    const pick = reinforceTypes[Math.floor(Math.random() * reinforceTypes.length)];
    deployUnitsToBase(base.id, pick.name, pick.count, pick.cat, pick.code);
    nextTreasuries[actorCode] = Math.max(0, actorTreasury - pick.cost);
    return {
      nextNpcState,
      basesModified: true,
    };
  }

  // Action D: NPC-vs-NPC Diplomacy (start war or negotiate ceasefire)
  if (roll < 0.72) {
    const candidatePairs = RIVAL_PAIRS.filter(
      ([a, b]) => a !== playerCode && b !== playerCode
    );
    if (candidatePairs.length > 0) {
      const [a, b] = candidatePairs[Math.floor(Math.random() * candidatePairs.length)];
      const key = makeWarPairKey(a, b);
      const aInfo = getCountryInfo(a);
      const bInfo = getCountryInfo(b);
      const activeWarsCount = Object.values(nextNpcWars).filter(Boolean).length;

      if (!nextNpcWars[key] && activeWarsCount < 3) {
        nextNpcWars[key] = true;
        return {
          nextNpcState,
          notification: {
            title: `GLOBAL WAR: ${aInfo.name.toUpperCase()} vs ${bInfo.name.toUpperCase()}`,
            summary: `Hostilities erupted between ${aInfo.name} and ${bInfo.name}.`,
            detail: `Neutral foreign vectors appear in GREEN on satellite map while both nations exchange strikes.`,
            severity: 'alert',
          },
        };
      } else if (nextNpcWars[key] && Math.random() < 0.25) {
        nextNpcWars[key] = false;
        return {
          nextNpcState,
          notification: {
            title: `CEASEFIRE: ${aInfo.name.toUpperCase()} & ${bInfo.name.toUpperCase()}`,
            summary: `${aInfo.name} and ${bInfo.name} signed a temporary ceasefire.`,
            detail: `Direct foreign combat operations suspended between these nations.`,
            severity: 'info',
          },
        };
      }
    }
  }

  // Action E: NPC-vs-NPC active warfare strike (green lines if neutral to player!)
  if (activeNpcMissions.length < 6) {
    const activePairs = Object.entries(nextNpcWars)
      .filter(([, active]) => active)
      .map(([k]) => k.split('::'));
    if (activePairs.length > 0) {
      const pair = activePairs[Math.floor(Math.random() * activePairs.length)];
      const swap = Math.random() > 0.5;
      const attackerCode = swap ? pair[1] : pair[0];
      const defenderCode = swap ? pair[0] : pair[1];
      if (attackerCode === playerCode || defenderCode === playerCode) {
        return { nextNpcState };
      }

      const attackerBases = ctx.allBases.filter(
        (b) =>
          b.countryCode.toUpperCase() === attackerCode &&
          !getBaseIntegrity(b, ctx.baseIntegrityMap).destroyed
      );
      const defenderTargets: { lat: number; lng: number; name: string }[] = [];
      ctx.allBases
        .filter(
          (b) =>
            b.countryCode.toUpperCase() === defenderCode &&
            !getBaseIntegrity(b, ctx.baseIntegrityMap).destroyed
        )
        .forEach((b) => defenderTargets.push({ lat: b.lat, lng: b.lng, name: b.name }));
      ctx.placedStructures
        .filter((s) => s.ownerCountryCode.toUpperCase() === defenderCode)
        .forEach((s) => defenderTargets.push({ lat: s.lat, lng: s.lng, name: s.name }));

      if (attackerBases.length > 0 && defenderTargets.length > 0) {
        const launchBase = attackerBases[Math.floor(Math.random() * attackerBases.length)];
        const target = defenderTargets[Math.floor(Math.random() * defenderTargets.length)];
        const usable = launchBase.units.filter((u) => u.count > 0);
        if (usable.length > 0) {
          const picked = usable.slice(0, Math.min(2, usable.length));
          const units: MissionSquadUnit[] = picked.map((u) => {
            const cat = getUnitCategory(u);
            return {
              unitId: u.id,
              name: u.name,
              category: cat,
              count: Math.max(1, Math.min(u.count, cat === 'missile' ? 2 : cat === 'air' ? 2 : 3)),
            };
          });

          const newMission = createMission({
            type: 'strike',
            baseId: launchBase.id,
            baseName: launchBase.name,
            countryCode: attackerCode,
            units,
            primaryCategory: units[0].category,
            startLat: launchBase.lat,
            startLng: launchBase.lng,
            targetLat: target.lat,
            targetLng: target.lng,
            targetName: target.name,
            isAiMission: true,
          });

          return {
            nextNpcState,
            newMission,
            notification: {
              title: `${getCountryInfo(attackerCode).name.toUpperCase()} STRIKES ${getCountryInfo(defenderCode).name.toUpperCase()}`,
              summary: `${launchBase.name} launched sortie against ${target.name}.`,
              detail: `Live vector active on satellite map (${newMission.cruisingSpeedKmH} km/h, 5x real-time).`,
              severity: 'info',
            },
          };
        }
      }
    }
  }

  return { nextNpcState };
}
