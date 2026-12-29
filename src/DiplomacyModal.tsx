import React, { useMemo, useState } from 'react';
import {
  X,
  Flag,
  Search,
  ArrowUpDown,
  Shield,
  TrendingUp,
  Handshake,
  Ban,
  Navigation,
  Swords,
  Globe2,
  FileSignature,
  MessageSquare,
  ArrowLeftRight,
  Send,
  CheckCircle2,
} from 'lucide-react';
import { COUNTRIES, CountryFlag } from './countries';
import { MilitaryBase, getUnitCategory } from './militaryBases';
import type { AiCountryAgent } from './aiLearningSystem';
import type { PlacedStructure } from './structuresStore';
import type { StrategicCity } from './citiesData';
import {
  DiplomacyState,
  generateLeaderReply,
  saveDiplomacyState,
} from './diplomacyStore';

export type RelationTier =
  | 'Sovereign'
  | 'At War'
  | 'Allied'
  | 'Friendly'
  | 'Neutral'
  | 'Tense'
  | 'Hostile';

interface DiplomacyRow {
  code: string;
  name: string;
  flagUrl: string;
  isPlayer: boolean;
  isAtWar: boolean;
  hasTreaty: boolean;
  hasOccupiedCity: boolean;
  militaryPower: number;
  relation: number; // 0-100
  relationTier: RelationTier;
  netProfitPerMin: number; // USD
  gdpBillions: number;
  basesCount: number;
  totalUnits: number;
  airCount: number;
  armorCount: number;
  missileCount: number;
  infantryCount: number;
  defenseBudgetPct: number;
  threatLevel: string;
  primaryLat?: number;
  primaryLng?: number;
  builtSites: number;
  tradeCount: number;
}

type SortKey =
  | 'name'
  | 'militaryPower'
  | 'relation'
  | 'netProfitPerMin'
  | 'gdpBillions'
  | 'totalUnits'
  | 'basesCount';

function hashCodeSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function getRelationTier(relation: number, isPlayer: boolean, isAtWar: boolean): RelationTier {
  if (isPlayer) return 'Sovereign';
  if (isAtWar) return 'At War';
  if (relation >= 80) return 'Allied';
  if (relation >= 60) return 'Friendly';
  if (relation >= 40) return 'Neutral';
  if (relation >= 20) return 'Tense';
  return 'Hostile';
}

function formatMoneyPerMin(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '+';
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B/m`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(1)}M/m`;
  return `${sign}$${Math.round(abs / 1_000).toLocaleString()}K/m`;
}

const TRADE_PACKAGES = [
  { id: 'steel', name: 'Steel & Ore Export', profitPerMin: 6_500_000, cost: 15_000_000, relBonus: 6 },
  { id: 'energy', name: 'Fuel & Power Grid Deal', profitPerMin: 11_000_000, cost: 28_000_000, relBonus: 8 },
  { id: 'industrial', name: 'Joint Industrial Pact', profitPerMin: 18_500_000, cost: 48_000_000, relBonus: 12 },
];

interface DiplomacyModalProps {
  userCountry: CountryFlag;
  money: number;
  allBases: MilitaryBase[];
  aiAgents: Record<string, AiCountryAgent>;
  placedStructures: PlacedStructure[];
  occupiedCityIds: string[];
  cities: StrategicCity[];
  diplomacyState: DiplomacyState;
  onUpdateDiplomacy: (next: DiplomacyState) => void;
  onDeductMoney: (amount: number) => void;
  onRewardMoney: (amount: number) => void;
  onFlyToLocation: (lat: number, lng: number, zoom?: number) => void;
  onDeclareWarTriggered?: (targetCountryCode: string, targetCountryName: string) => void;
  onAddNotification: (title: string, message: string) => void;
  onClose: () => void;
}

export default function DiplomacyModal({
  userCountry,
  money,
  allBases,
  aiAgents,
  placedStructures,
  occupiedCityIds,
  cities,
  diplomacyState,
  onUpdateDiplomacy,
  onDeductMoney,
  onRewardMoney,
  onFlyToLocation,
  onDeclareWarTriggered,
  onAddNotification,
  onClose,
}: DiplomacyModalProps) {
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState<'ALL' | RelationTier>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('militaryPower');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [statusToast, setStatusToast] = useState<string | null>(null);

  // Floating mini page state when tapping a country row
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [miniView, setMiniView] = useState<'overview' | 'leader' | 'trade'>('overview');
  const [leaderInput, setLeaderInput] = useState('');

  const showToast = (msg: string) => {
    setStatusToast(msg);
    setTimeout(() => setStatusToast((prev) => (prev === msg ? null : prev)), 3000);
  };

  const commitState = (next: DiplomacyState) => {
    saveDiplomacyState(next);
    onUpdateDiplomacy(next);
  };

  const adjustRelation = (countryCode: string, countryName: string, delta: number, label: string) => {
    const current = diplomacyState.relations[countryCode] ?? 50;
    const nextVal = Math.max(0, Math.min(100, current + delta));
    const next: DiplomacyState = {
      ...diplomacyState,
      relations: { ...diplomacyState.relations, [countryCode]: nextVal },
    };
    commitState(next);
    showToast(`${countryName}: ${label} (${nextVal}%)`);
    onAddNotification(`Diplomacy: ${countryName}`, `${label}. Relation now ${nextVal}%.`);
  };

  const handleSignOrBreakTreaty = (row: DiplomacyRow) => {
    if (row.isPlayer) return;
    if (row.isAtWar) {
      showToast(`Cannot sign a treaty with ${row.name} during war. Propose ceasefire first.`);
      return;
    }

    if (row.hasTreaty) {
      const nextTreaties = { ...diplomacyState.treaties };
      delete nextTreaties[row.code];
      const nextRel = Math.max(0, row.relation - 15);
      commitState({
        ...diplomacyState,
        treaties: nextTreaties,
        relations: { ...diplomacyState.relations, [row.code]: nextRel },
      });
      showToast(`Treaty broken with ${row.name} (-15% relation)`);
      onAddNotification(`Treaty Revoked`, `Non-aggression treaty with ${row.name} was terminated.`);
      return;
    }

    const nextRel = Math.min(100, row.relation + 15);
    commitState({
      ...diplomacyState,
      treaties: {
        ...diplomacyState.treaties,
        [row.code]: {
          signedAt: new Date().toISOString(),
          type: nextRel >= 80 ? 'alliance' : 'non-aggression',
        },
      },
      relations: { ...diplomacyState.relations, [row.code]: nextRel },
    });
    showToast(`Treaty signed with ${row.name} (+15% relation)`);
    onAddNotification(
      'Treaty Signed',
      `Mutual non-aggression treaty ratified with ${row.name}. AI forces will stand down unless provoked.`
    );
  };

  const handleDeclareWarOrCeasefire = (row: DiplomacyRow) => {
    if (row.isPlayer) return;

    if (row.isAtWar) {
      // Ceasefire!
      const nextWars = { ...diplomacyState.wars };
      delete nextWars[row.code];
      const nextRel = Math.min(100, row.relation + 18);
      commitState({
        ...diplomacyState,
        wars: nextWars,
        relations: { ...diplomacyState.relations, [row.code]: nextRel },
        ceasefireUntil: {
          ...diplomacyState.ceasefireUntil,
          [row.code]: Date.now() + 1000 * 60 * 5,
        },
      });
      showToast(`Ceasefire agreed with ${row.name}`);
      onAddNotification(
        `CEASEFIRE: ${row.name}`,
        `Hostilities suspended with ${row.name}. Both commands ordered stand-down for truce period.`
      );
      return;
    }

    // Declare War!
    const nextTreaties = { ...diplomacyState.treaties };
    delete nextTreaties[row.code];
    const nextRel = Math.max(0, row.relation - 45);
    commitState({
      ...diplomacyState,
      wars: { ...diplomacyState.wars, [row.code]: true },
      treaties: nextTreaties,
      relations: { ...diplomacyState.relations, [row.code]: nextRel },
    });
    showToast(`WAR DECLARED ON ${row.name.toUpperCase()}!`);
    onAddNotification(
      `WAR DECLARED: ${row.name}`,
      `${userCountry.name} declared war on ${row.name}! Enemy bases are mobilizing to retaliate.`
    );
    if (onDeclareWarTriggered) {
      onDeclareWarTriggered(row.code, row.name);
    }
  };

  const handleSendLeaderMessage = (
    row: DiplomacyRow,
    text: string,
    intent: 'peace' | 'trade' | 'warning' | 'intel' | 'custom'
  ) => {
    if (!text.trim()) return;
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const playerMsg = {
      id: `msg-p-${Date.now()}`,
      sender: 'player' as const,
      text: text.trim(),
      timestamp: now,
    };
    const replyText = generateLeaderReply(row.name, intent, row.relation, row.isAtWar, row.hasTreaty);
    const leaderMsg = {
      id: `msg-l-${Date.now() + 1}`,
      sender: 'leader' as const,
      text: replyText,
      timestamp: now,
    };
    const existing = diplomacyState.messages[row.code] || [];
    commitState({
      ...diplomacyState,
      messages: {
        ...diplomacyState.messages,
        [row.code]: [...existing, playerMsg, leaderMsg].slice(-20),
      },
    });
    setLeaderInput('');
    onAddNotification(`Dispatch from ${row.name}`, replyText);
  };

  const handleSignTrade = (row: DiplomacyRow, pkg: (typeof TRADE_PACKAGES)[number]) => {
    if (row.isAtWar) {
      showToast(`Trade embargoed during war with ${row.name}.`);
      return;
    }
    if (money < pkg.cost) {
      showToast(`Insufficient funds. Requires $${pkg.cost.toLocaleString()}.`);
      return;
    }
    onDeductMoney(pkg.cost);
    // Immediate trade signing bonus dividend
    onRewardMoney(Math.round(pkg.profitPerMin * 2));
    const existing = diplomacyState.tradeDeals[row.code] || [];
    const nextRel = Math.min(100, row.relation + pkg.relBonus);
    commitState({
      ...diplomacyState,
      relations: { ...diplomacyState.relations, [row.code]: nextRel },
      tradeDeals: {
        ...diplomacyState.tradeDeals,
        [row.code]: [
          ...existing,
          {
            id: `trade-${Date.now()}`,
            name: pkg.name,
            profitPerMin: pkg.profitPerMin,
            signedAt: new Date().toISOString(),
          },
        ],
      },
    });
    showToast(`Trade signed: ${pkg.name} with ${row.name} (+$${(pkg.profitPerMin / 1e6).toFixed(1)}M/m)`);
    onAddNotification(
      `Trade Contract Signed`,
      `${pkg.name} established with ${row.name}. Net profit boosted by +$${(pkg.profitPerMin / 1e6).toFixed(1)}M/min.`
    );
  };

  const occupiedCountryCodes = useMemo(() => {
    const set = new Set<string>();
    for (const c of cities) {
      if (occupiedCityIds.includes(c.id)) {
        set.add(c.countryCode.toUpperCase());
      }
    }
    return set;
  }, [cities, occupiedCityIds]);

  const rows: DiplomacyRow[] = useMemo(() => {
    const playerCode = userCountry.code.toUpperCase();

    return COUNTRIES.map((country) => {
      const code = country.code.toUpperCase();
      const isPlayer = code === playerCode;
      const isAtWar = Boolean(diplomacyState.wars[code]);
      const hasTreaty = Boolean(diplomacyState.treaties[code]);
      const seed = hashCodeSeed(code);
      const agent = aiAgents[country.code] || aiAgents[code];

      const countryBases = allBases.filter((b) => b.countryCode.toUpperCase() === code);
      let airCount = 0;
      let armorCount = 0;
      let missileCount = 0;
      let infantryCount = 0;
      let totalUnits = 0;
      let unitPower = 0;

      for (const base of countryBases) {
        for (const u of base.units) {
          const cat = getUnitCategory(u);
          totalUnits += u.count;
          if (cat === 'air') {
            airCount += u.count;
            unitPower += u.count * 22;
          } else if (cat === 'missile') {
            missileCount += u.count;
            unitPower += u.count * 35;
          } else if (cat === 'armor') {
            armorCount += u.count;
            unitPower += u.count * 12;
          } else if (cat === 'air-defense') {
            unitPower += u.count * 10;
          } else {
            infantryCount += u.count;
            unitPower += u.count * 2;
          }
        }
      }

      const countryStructures = placedStructures.filter(
        (s) =>
          s.countryCode.toUpperCase() === code ||
          (isPlayer && s.ownerCountryCode.toUpperCase() === playerCode)
      );
      let structureIncome = 0;
      let structureDefense = 0;
      for (const s of countryStructures) {
        if (s.status === 'destroyed' || s.hp <= 0) continue;
        const eff = s.status === 'damaged' ? Math.max(0.25, s.hp / s.maxHp) : 1;
        structureIncome += s.incomePerMin * eff;
        structureDefense += s.defenseBonus * eff;
      }

      const deals = diplomacyState.tradeDeals[code] || [];
      const tradeProfit = deals.reduce((s, d) => s + d.profitPerMin, 0);
      const allPlayerTradeProfit = isPlayer
        ? Object.values(diplomacyState.tradeDeals)
            .flat()
            .reduce((s, d) => s + d.profitPerMin, 0)
        : 0;

      const readinessFactor = agent ? agent.warfareReadiness / 75 : 1.08;
      const militaryPower = Math.round(
        (unitPower > 0 ? unitPower : 1400 + (seed % 4800)) * readinessFactor + structureDefense * 4
      );

      const econBase = agent ? agent.economicScore : 82;
      const gdpBillions = Math.round(
        (140 + (seed % 1800)) * (econBase / 65) + countryBases.length * 160
      );

      const grossPerMin =
        econBase * 340_000 +
        (seed % 14_000_000) +
        structureIncome +
        tradeProfit +
        allPlayerTradeProfit;
      const upkeepPerMin = totalUnits * 1_650 + countryBases.length * 1_200_000;
      const netProfitPerMin = Math.round(grossPerMin - upkeepPerMin);

      const relation = isPlayer ? 100 : diplomacyState.relations[code] ?? 50;
      const relationTier = getRelationTier(relation, isPlayer, isAtWar);

      const primaryBase = countryBases[0];
      const primaryCity = cities.find((c) => c.countryCode.toUpperCase() === code);

      return {
        code,
        name: country.name,
        flagUrl: country.flagUrl,
        isPlayer,
        isAtWar,
        hasTreaty,
        hasOccupiedCity: occupiedCountryCodes.has(code),
        militaryPower,
        relation,
        relationTier,
        netProfitPerMin,
        gdpBillions,
        basesCount: countryBases.length,
        totalUnits,
        airCount,
        armorCount,
        missileCount,
        infantryCount,
        defenseBudgetPct: agent?.defenseBudgetPercent ?? 18 + (seed % 12),
        threatLevel: isPlayer
          ? 'Command'
          : isAtWar
          ? 'At War'
          : agent?.threatAssessment ?? (militaryPower > 8500 ? 'Elevated' : 'Moderate'),
        primaryLat: primaryBase?.lat ?? primaryCity?.lat,
        primaryLng: primaryBase?.lng ?? primaryCity?.lng,
        builtSites: countryStructures.length,
        tradeCount: deals.length,
      };
    });
  }, [userCountry.code, allBases, aiAgents, placedStructures, diplomacyState, occupiedCountryCodes, cities]);

  const selectedRow = useMemo(
    () => (selectedCode ? rows.find((r) => r.code === selectedCode) ?? null : null),
    [rows, selectedCode]
  );

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (tierFilter !== 'ALL' && r.relationTier !== tierFilter) return false;
      if (q && !r.name.toLowerCase().includes(q) && !r.code.toLowerCase().includes(q)) return false;
      return true;
    });

    const mult = sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      if (sortKey === 'name') return a.name.localeCompare(b.name) * mult;
      return (a[sortKey] - b[sortKey]) * mult;
    });
    return list;
  }, [rows, search, tierFilter, sortKey, sortDir]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' ? 'asc' : 'desc');
    }
  };

  const summary = useMemo(() => {
    const foreign = rows.filter((r) => !r.isPlayer);
    const allied = foreign.filter((r) => r.relationTier === 'Allied').length;
    const wars = foreign.filter((r) => r.isAtWar).length;
    const treaties = foreign.filter((r) => r.hasTreaty).length;
    const avgRel =
      foreign.length > 0
        ? Math.round(foreign.reduce((acc, r) => acc + r.relation, 0) / foreign.length)
        : 0;
    const playerRow = rows.find((r) => r.isPlayer);
    return {
      total: rows.length,
      allied,
      wars,
      treaties,
      avgRel,
      playerPower: playerRow?.militaryPower ?? 0,
      playerProfit: playerRow?.netProfitPerMin ?? 0,
    };
  }, [rows]);

  const tierBadgeClass = (tier: RelationTier) => {
    switch (tier) {
      case 'Sovereign':
        return 'bg-cyan-950 text-cyan-300 border-cyan-600/60';
      case 'At War':
        return 'bg-red-900/90 text-red-100 border-red-400 animate-pulse';
      case 'Allied':
        return 'bg-emerald-950 text-emerald-300 border-emerald-600/60';
      case 'Friendly':
        return 'bg-sky-950 text-sky-300 border-sky-600/60';
      case 'Neutral':
        return 'bg-zinc-800 text-zinc-300 border-zinc-600/60';
      case 'Tense':
        return 'bg-amber-950 text-amber-300 border-amber-600/60';
      case 'Hostile':
        return 'bg-red-950 text-red-300 border-red-600/60';
    }
  };

  const relBarColor = (rel: number, isPlayer: boolean, isAtWar: boolean) => {
    if (isAtWar) return 'bg-red-600';
    if (isPlayer) return 'bg-cyan-400';
    if (rel >= 80) return 'bg-emerald-400';
    if (rel >= 60) return 'bg-sky-400';
    if (rel >= 40) return 'bg-zinc-400';
    if (rel >= 20) return 'bg-amber-400';
    return 'bg-red-500';
  };

  const renderSortHeader = (label: string, key: SortKey, align = 'left') => (
    <th
      onClick={() => handleSort(key)}
      className={`px-3 py-2.5 text-[10px] font-mono font-bold uppercase tracking-wider text-zinc-400 hover:text-cyan-300 cursor-pointer select-none whitespace-nowrap ${
        align === 'right' ? 'text-right' : 'text-left'
      }`}
    >
      <span className={`inline-flex items-center gap-1 ${align === 'right' ? 'justify-end' : ''}`}>
        {label}
        <ArrowUpDown className={`w-3 h-3 ${sortKey === key ? 'text-cyan-400' : 'text-zinc-600'}`} />
      </span>
    </th>
  );

  return (
    <div
      id="diplomacy-full-page"
      className="fixed inset-0 z-[100] flex flex-col bg-zinc-950/95 backdrop-blur-2xl text-zinc-100 select-none animate-in fade-in duration-200"
    >
      {/* Header */}
      <header className="flex items-center justify-between px-3 py-2.5 sm:px-6 sm:py-3.5 bg-zinc-900/90 border-b border-zinc-800 shrink-0">
        <div className="flex items-center gap-2.5 sm:gap-3">
          <div className="p-2 rounded-xl bg-sky-950/70 border border-sky-600/60 text-sky-400 shrink-0">
            <Flag className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-lg font-bold font-mono uppercase tracking-wider text-zinc-100">
                Diplomacy
              </h1>
              <span className="px-2 py-0.5 rounded text-[9px] sm:text-[10px] font-mono bg-sky-900/40 text-sky-300 border border-sky-700/50">
                {summary.total} NATIONS
              </span>
              {summary.wars > 0 && (
                <span className="px-2 py-0.5 rounded text-[9px] sm:text-[10px] font-mono bg-red-900/70 text-red-200 border border-red-500/60 animate-pulse">
                  {summary.wars} ACTIVE WAR{summary.wars > 1 ? 'S' : ''}
                </span>
              )}
            </div>
            <p className="text-[10px] sm:text-xs font-mono text-zinc-400 hidden sm:block">
              Tap any country to open diplomatic actions: Sign Treaty, Declare War / Ceasefire, Contact Leader &amp; Trade.
            </p>
          </div>
        </div>

        <button
          id="close-diplomacy-modal-btn"
          onClick={onClose}
          aria-label="Close Diplomacy Modal"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 hover:text-white border border-zinc-700 text-xs font-mono font-semibold cursor-pointer transition-colors"
        >
          <X className="w-4 h-4" />
          <span>CLOSE</span>
        </button>
      </header>

      {/* Inline Action Toast */}
      {statusToast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[130] px-4 py-1.5 rounded-full bg-sky-950/95 border border-sky-500/70 text-sky-200 text-xs font-mono font-bold shadow-2xl">
          {statusToast}
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className="px-3 sm:px-6 py-2.5 bg-zinc-900/50 border-b border-zinc-800/80 grid grid-cols-2 sm:grid-cols-5 gap-2 shrink-0">
        <div className="px-3 py-1.5 rounded-lg bg-zinc-950/80 border border-zinc-800 font-mono">
          <div className="text-[9px] text-zinc-500 uppercase">Your Power</div>
          <div className="text-xs sm:text-sm font-bold text-amber-300">
            {summary.playerPower.toLocaleString()}
          </div>
        </div>
        <div className="px-3 py-1.5 rounded-lg bg-zinc-950/80 border border-zinc-800 font-mono">
          <div className="text-[9px] text-zinc-500 uppercase">Your Net Profit</div>
          <div
            className={`text-xs sm:text-sm font-bold ${
              summary.playerProfit >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {formatMoneyPerMin(summary.playerProfit)}
          </div>
        </div>
        <div className="px-3 py-1.5 rounded-lg bg-zinc-950/80 border border-zinc-800 font-mono">
          <div className="text-[9px] text-zinc-500 uppercase">Avg Relation</div>
          <div className="text-xs sm:text-sm font-bold text-sky-300">{summary.avgRel}%</div>
        </div>
        <div className="px-3 py-1.5 rounded-lg bg-zinc-950/80 border border-zinc-800 font-mono">
          <div className="text-[9px] text-zinc-500 uppercase">Treaties</div>
          <div className="text-xs sm:text-sm font-bold text-emerald-400">{summary.treaties} Active</div>
        </div>
        <div className="px-3 py-1.5 rounded-lg bg-zinc-950/80 border border-zinc-800 font-mono hidden sm:block">
          <div className="text-[9px] text-zinc-500 uppercase">Active Wars</div>
          <div className="text-xs sm:text-sm font-bold text-red-400">{summary.wars} Nations</div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="px-3 sm:px-6 py-2.5 bg-zinc-950/70 border-b border-zinc-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search country name or ISO code..."
            className="w-full pl-8 pr-3 py-1.5 text-xs font-mono bg-zinc-900 border border-zinc-700 rounded-lg text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-sky-500"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
          {(
            ['ALL', 'At War', 'Allied', 'Friendly', 'Neutral', 'Tense', 'Hostile', 'Sovereign'] as const
          ).map((tier) => (
            <button
              key={tier}
              onClick={() => setTierFilter(tier)}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold uppercase whitespace-nowrap border cursor-pointer transition-colors ${
                tierFilter === tier
                  ? 'bg-sky-500/20 text-sky-300 border-sky-500/60'
                  : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200'
              }`}
            >
              {tier}
            </button>
          ))}
        </div>
      </div>

      {/* Tabular World Nations Roster */}
      <div className="flex-1 overflow-auto bg-zinc-950/40 relative">
        <table className="w-full text-left border-collapse min-w-[980px]">
          <thead className="sticky top-0 z-10 bg-zinc-900 border-b border-zinc-700">
            <tr>
              <th className="px-3 py-2.5 text-[10px] font-mono font-bold uppercase tracking-wider text-zinc-500 w-10">
                #
              </th>
              {renderSortHeader('Country', 'name')}
              {renderSortHeader('Military Power', 'militaryPower', 'right')}
              {renderSortHeader('Relation (0-100%)', 'relation')}
              {renderSortHeader('Net Profit / Min', 'netProfitPerMin', 'right')}
              {renderSortHeader('GDP', 'gdpBillions', 'right')}
              {renderSortHeader('Bases', 'basesCount', 'right')}
              {renderSortHeader('Units', 'totalUnits', 'right')}
              <th className="px-3 py-2.5 text-[10px] font-mono font-bold uppercase tracking-wider text-zinc-400 whitespace-nowrap">
                Air / Armor / Msl / Trp
              </th>
              <th className="px-3 py-2.5 text-[10px] font-mono font-bold uppercase tracking-wider text-zinc-400 whitespace-nowrap">
                Posture / Budget
              </th>
              <th className="px-3 py-2.5 text-[10px] font-mono font-bold uppercase tracking-wider text-zinc-400 text-right whitespace-nowrap">
                Quick
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 font-mono text-xs">
            {filteredAndSorted.map((row, idx) => (
              <tr
                key={row.code}
                onClick={() => {
                  setSelectedCode(row.code);
                  setMiniView('overview');
                }}
                className={`transition-colors cursor-pointer ${
                  row.isAtWar
                    ? 'bg-red-950/25 hover:bg-red-950/45'
                    : row.isPlayer
                    ? 'bg-cyan-950/25 hover:bg-cyan-950/40'
                    : 'hover:bg-zinc-900/85'
                }`}
              >
                <td className="px-3 py-2.5 text-zinc-500 text-[11px]">{idx + 1}</td>

                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={row.flagUrl}
                      alt={row.name}
                      loading="lazy"
                      className="w-6 h-4 object-cover rounded border border-zinc-700 shrink-0"
                      referrerPolicy="no-referrer"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-zinc-100 whitespace-nowrap">{row.name}</span>
                        <span className="text-[9px] text-zinc-500">{row.code}</span>
                        {row.isPlayer && (
                          <span className="px-1.5 py-0.2 rounded text-[8px] font-bold bg-cyan-950 text-cyan-300 border border-cyan-600/60">
                            YOU
                          </span>
                        )}
                        {row.hasTreaty && !row.isAtWar && (
                          <span className="px-1.5 py-0.2 rounded text-[8px] font-bold bg-emerald-950 text-emerald-300 border border-emerald-600/60">
                            TREATY
                          </span>
                        )}
                        {row.hasOccupiedCity && (
                          <span className="px-1.5 py-0.2 rounded text-[8px] font-bold bg-red-950 text-red-300 border border-red-600/60">
                            OCCUPIED
                          </span>
                        )}
                      </div>
                      {(row.builtSites > 0 || row.tradeCount > 0) && (
                        <div className="text-[9px] text-amber-400">
                          {row.builtSites > 0 ? `${row.builtSites} built site${row.builtSites > 1 ? 's' : ''}` : ''}
                          {row.builtSites > 0 && row.tradeCount > 0 ? ' • ' : ''}
                          {row.tradeCount > 0 ? `${row.tradeCount} trade deal${row.tradeCount > 1 ? 's' : ''}` : ''}
                        </div>
                      )}
                    </div>
                  </div>
                </td>

                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-1 font-bold text-amber-300">
                    <Shield className="w-3 h-3 text-amber-400" />
                    <span>{row.militaryPower.toLocaleString()}</span>
                  </div>
                </td>

                <td className="px-3 py-2.5 whitespace-nowrap min-w-[175px]">
                  <div className="flex items-center gap-2">
                    <span className="w-8 text-right font-bold text-zinc-200">{row.relation}%</span>
                    <div className="w-16 h-1.5 rounded-full bg-zinc-800 overflow-hidden shrink-0">
                      <div
                        className={`h-full ${relBarColor(row.relation, row.isPlayer, row.isAtWar)}`}
                        style={{ width: `${row.relation}%` }}
                      />
                    </div>
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase ${tierBadgeClass(
                        row.relationTier
                      )}`}
                    >
                      {row.relationTier}
                    </span>
                  </div>
                </td>

                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  <span
                    className={`font-bold ${
                      row.netProfitPerMin >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {formatMoneyPerMin(row.netProfitPerMin)}
                  </span>
                </td>

                <td className="px-3 py-2.5 text-right whitespace-nowrap text-zinc-300">
                  <span className="inline-flex items-center gap-1">
                    <TrendingUp className="w-3 h-3 text-emerald-500" />
                    ${row.gdpBillions.toLocaleString()}B
                  </span>
                </td>

                <td className="px-3 py-2.5 text-right whitespace-nowrap text-zinc-300">
                  {row.basesCount}
                </td>

                <td className="px-3 py-2.5 text-right whitespace-nowrap font-bold text-zinc-200">
                  {row.totalUnits.toLocaleString()}
                </td>

                <td className="px-3 py-2.5 whitespace-nowrap text-[10px] text-zinc-400">
                  <span className="text-sky-300">{row.airCount}</span>
                  {' / '}
                  <span className="text-amber-300">{row.armorCount}</span>
                  {' / '}
                  <span className="text-red-300">{row.missileCount}</span>
                  {' / '}
                  <span className="text-emerald-300">{row.infantryCount}</span>
                </td>

                <td className="px-3 py-2.5 whitespace-nowrap text-[10px]">
                  <span
                    className={`font-bold ${
                      row.isAtWar || row.threatLevel === 'Critical'
                        ? 'text-red-400'
                        : row.threatLevel === 'Elevated'
                        ? 'text-amber-400'
                        : row.threatLevel === 'Command'
                        ? 'text-cyan-300'
                        : 'text-zinc-300'
                    }`}
                  >
                    {row.threatLevel}
                  </span>
                  <span className="text-zinc-500 ml-1.5">({row.defenseBudgetPct}% def)</span>
                </td>

                <td
                  className="px-3 py-2.5 text-right whitespace-nowrap"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="inline-flex items-center gap-1">
                    {!row.isPlayer && (
                      <>
                        <button
                          onClick={() => adjustRelation(row.code, row.name, 8, 'Diplomatic Aid (+8%)')}
                          title="Send Aid (+8% Relation)"
                          className="p-1.5 rounded bg-emerald-950/70 hover:bg-emerald-900 text-emerald-300 border border-emerald-700/60 cursor-pointer"
                        >
                          <Handshake className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => adjustRelation(row.code, row.name, -12, 'Trade Sanction (-12%)')}
                          title="Sanction (-12% Relation)"
                          className="p-1.5 rounded bg-red-950/70 hover:bg-red-900 text-red-300 border border-red-700/60 cursor-pointer"
                        >
                          <Ban className="w-3 h-3" />
                        </button>
                      </>
                    )}
                    {row.primaryLat !== undefined && row.primaryLng !== undefined && (
                      <button
                        onClick={() => {
                          onFlyToLocation(row.primaryLat!, row.primaryLng!, 5);
                          onClose();
                        }}
                        title="Locate Nation on Map"
                        className="p-1.5 rounded bg-cyan-950/70 hover:bg-cyan-900 text-cyan-300 border border-cyan-700/60 cursor-pointer"
                      >
                        <Navigation className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}

            {filteredAndSorted.length === 0 && (
              <tr>
                <td colSpan={11} className="px-6 py-12 text-center text-zinc-500 text-xs font-mono">
                  <Globe2 className="w-6 h-6 mx-auto mb-2 text-zinc-600" />
                  No countries match your search or filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* FLOATING MINI PAGE WHEN A COUNTRY IS TAPPED */}
      {selectedRow && (
        <div
          id="diplomacy-country-mini-page"
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setSelectedCode(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md rounded-2xl bg-zinc-900/95 border shadow-2xl overflow-hidden font-mono animate-in zoom-in-95 duration-150 ${
              selectedRow.isAtWar ? 'border-red-500/80' : 'border-sky-500/60'
            }`}
          >
            {/* Mini Page Header */}
            <div className="px-4 py-3.5 bg-zinc-950/90 border-b border-zinc-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={selectedRow.flagUrl}
                  alt={selectedRow.name}
                  className="w-10 h-7 object-cover rounded border border-zinc-700 shrink-0"
                  referrerPolicy="no-referrer"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm sm:text-base font-bold text-zinc-100 truncate">
                      {selectedRow.name}
                    </h2>
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase ${tierBadgeClass(
                        selectedRow.relationTier
                      )}`}
                    >
                      {selectedRow.relationTier}
                    </span>
                  </div>
                  <div className="text-[10px] text-zinc-400">
                    Relation: <strong className="text-zinc-100">{selectedRow.relation}%</strong> • Power:{' '}
                    <strong className="text-amber-300">{selectedRow.militaryPower.toLocaleString()}</strong> • Profit:{' '}
                    <strong className="text-emerald-400">{formatMoneyPerMin(selectedRow.netProfitPerMin)}</strong>
                  </div>
                </div>
              </div>
              <button
                onClick={() => setSelectedCode(null)}
                className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 cursor-pointer"
                aria-label="Close country mini page"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 space-y-4">
              {selectedRow.isPlayer ? (
                <div className="p-3 rounded-xl bg-cyan-950/40 border border-cyan-700/60 text-xs text-cyan-200">
                  This is your sovereign nation. Tap any foreign country to negotiate treaties, declare war, contact its leader, or establish trade.
                </div>
              ) : (
                <>
                  {/* 4 Primary Diplomatic Buttons */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      onClick={() => handleSignOrBreakTreaty(selectedRow)}
                      className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold uppercase cursor-pointer transition-all ${
                        selectedRow.hasTreaty
                          ? 'bg-emerald-950/80 border-emerald-500/70 text-emerald-300 hover:bg-emerald-900/80'
                          : 'bg-zinc-950 border-zinc-700 text-zinc-100 hover:border-emerald-500/70 hover:text-emerald-300'
                      }`}
                    >
                      <FileSignature className="w-4 h-4" />
                      <span>{selectedRow.hasTreaty ? 'Break Treaty' : 'Sign Treaty'}</span>
                    </button>

                    <button
                      onClick={() => handleDeclareWarOrCeasefire(selectedRow)}
                      className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold uppercase cursor-pointer transition-all ${
                        selectedRow.isAtWar
                          ? 'bg-amber-500 hover:bg-amber-400 border-amber-300 text-zinc-950'
                          : 'bg-red-600/90 hover:bg-red-500 border-red-400 text-white'
                      }`}
                    >
                      <Swords className="w-4 h-4" />
                      <span>{selectedRow.isAtWar ? 'Ceasefire' : 'Declare War'}</span>
                    </button>

                    <button
                      onClick={() => setMiniView(miniView === 'leader' ? 'overview' : 'leader')}
                      className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold uppercase cursor-pointer transition-all ${
                        miniView === 'leader'
                          ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                          : 'bg-zinc-950 border-zinc-700 text-zinc-100 hover:border-sky-400/70 hover:text-sky-300'
                      }`}
                    >
                      <MessageSquare className="w-4 h-4" />
                      <span>Contact Leader</span>
                    </button>

                    <button
                      onClick={() => setMiniView(miniView === 'trade' ? 'overview' : 'trade')}
                      className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold uppercase cursor-pointer transition-all ${
                        miniView === 'trade'
                          ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                          : 'bg-zinc-950 border-zinc-700 text-zinc-100 hover:border-emerald-400/70 hover:text-emerald-300'
                      }`}
                    >
                      <ArrowLeftRight className="w-4 h-4" />
                      <span>Trade</span>
                    </button>
                  </div>

                  {/* Overview telemetry */}
                  {miniView === 'overview' && (
                    <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800 space-y-2 text-[11px]">
                      <div className="flex items-center justify-between text-zinc-400">
                        <span>Bases / Total Units</span>
                        <span className="text-zinc-100 font-bold">
                          {selectedRow.basesCount} bases • {selectedRow.totalUnits.toLocaleString()} units
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-zinc-400">
                        <span>GDP / Defense Budget</span>
                        <span className="text-zinc-100 font-bold">
                          ${selectedRow.gdpBillions.toLocaleString()}B ({selectedRow.defenseBudgetPct}%)
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-zinc-400">
                        <span>Active Trade Deals</span>
                        <span className="text-emerald-400 font-bold">
                          {selectedRow.tradeCount} active
                        </span>
                      </div>
                      {selectedRow.hasTreaty && (
                        <div className="flex items-center gap-1.5 text-emerald-300 pt-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Non-aggression treaty in effect</span>
                        </div>
                      )}
                      {selectedRow.isAtWar && (
                        <div className="text-red-300 pt-1 font-bold">
                          At War: Enemy bases are actively reacting and retaliating.
                        </div>
                      )}
                    </div>
                  )}

                  {/* Contact Leader inline panel */}
                  {miniView === 'leader' && (
                    <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          onClick={() => handleSendLeaderMessage(selectedRow, 'Requesting peace talks and mutual stability.', 'peace')}
                          className="px-2 py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[10px] text-emerald-300 cursor-pointer"
                        >
                          Peace Talks
                        </button>
                        <button
                          onClick={() => handleSendLeaderMessage(selectedRow, 'Proposing expanded bilateral trade.', 'trade')}
                          className="px-2 py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[10px] text-sky-300 cursor-pointer"
                        >
                          Trade Offer
                        </button>
                        <button
                          onClick={() => handleSendLeaderMessage(selectedRow, 'Requesting intelligence cooperation.', 'intel')}
                          className="px-2 py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[10px] text-amber-300 cursor-pointer"
                        >
                          Intel Share
                        </button>
                        <button
                          onClick={() => handleSendLeaderMessage(selectedRow, 'Stand down from our borders immediately.', 'warning')}
                          className="px-2 py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[10px] text-red-300 cursor-pointer"
                        >
                          Warn Leader
                        </button>
                      </div>

                      <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                        {(diplomacyState.messages[selectedRow.code] || []).length === 0 ? (
                          <div className="text-[10px] text-zinc-500 text-center py-3">
                            No messages yet. Send a dispatch to {selectedRow.name}&apos;s leadership.
                          </div>
                        ) : (
                          (diplomacyState.messages[selectedRow.code] || []).map((msg) => (
                            <div
                              key={msg.id}
                              className={`p-2 rounded-lg text-[10px] ${
                                msg.sender === 'player'
                                  ? 'bg-sky-950/60 border border-sky-700/50 text-sky-100 ml-4'
                                  : 'bg-zinc-900 border border-zinc-700 text-zinc-200 mr-4'
                              }`}
                            >
                              <div className="text-[8px] text-zinc-400 mb-0.5 uppercase">
                                {msg.sender === 'player' ? userCountry.name : `${selectedRow.name} Leader`} • {msg.timestamp}
                              </div>
                              <div>{msg.text}</div>
                            </div>
                          ))
                        )}
                      </div>

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleSendLeaderMessage(selectedRow, leaderInput, 'custom');
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <input
                          type="text"
                          value={leaderInput}
                          onChange={(e) => setLeaderInput(e.target.value)}
                          placeholder="Write diplomatic message..."
                          className="flex-1 bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-[11px] text-zinc-100 outline-none focus:border-sky-400"
                        />
                        <button
                          type="submit"
                          className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white cursor-pointer"
                          aria-label="Send message"
                        >
                          <Send className="w-3.5 h-3.5" />
                        </button>
                      </form>
                    </div>
                  )}

                  {/* Trade inline panel */}
                  {miniView === 'trade' && (
                    <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2">
                      {selectedRow.isAtWar ? (
                        <div className="text-[11px] text-red-300">
                          Trade is blocked while at war with {selectedRow.name}. Negotiate a ceasefire first.
                        </div>
                      ) : (
                        TRADE_PACKAGES.map((pkg) => (
                          <div
                            key={pkg.id}
                            className="p-2.5 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-between gap-2"
                          >
                            <div>
                              <div className="text-[11px] font-bold text-zinc-100">{pkg.name}</div>
                              <div className="text-[10px] text-emerald-400">
                                +${(pkg.profitPerMin / 1e6).toFixed(1)}M/min • +{pkg.relBonus}% rel
                              </div>
                            </div>
                            <button
                              onClick={() => handleSignTrade(selectedRow, pkg)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer shrink-0"
                            >
                              Sign (${Math.round(pkg.cost / 1e6)}M)
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </>
              )}

              {selectedRow.primaryLat !== undefined && selectedRow.primaryLng !== undefined && (
                <button
                  onClick={() => {
                    onFlyToLocation(selectedRow.primaryLat!, selectedRow.primaryLng!, 5);
                    setSelectedCode(null);
                    onClose();
                  }}
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-cyan-300 text-xs font-bold uppercase cursor-pointer"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Locate {selectedRow.name} on Map</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
