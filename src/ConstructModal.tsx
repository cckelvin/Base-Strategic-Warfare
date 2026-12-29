import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  Menu,
  Hammer,
  Home,
  Briefcase,
  Factory,
  Sparkles,
  ShieldAlert,
  DollarSign,
  TrendingUp,
  CheckCircle2,
  AlertCircle,
  Building,
  Zap,
  Layers,
  HardHat,
  MapPin,
  Wrench,
  Navigation,
  Flame,
  ShieldCheck,
  Loader2,
  Trash2,
} from 'lucide-react';
import type { CountryFlag } from './countries';
import type { StrategicCity } from './citiesData';
import { parseCoordinatePair, formatDecimalToDMS } from './coordinates';
import {
  ConstructCategory,
  PlacedStructure,
  createPlacedStructure,
  findNearestCity,
} from './structuresStore';
import { checkBuildTerritory } from './cityMapService';
import type { MilitaryBase } from './militaryBases';

export type { ConstructCategory };

export interface StructureItem {
  id: string;
  name: string;
  category: ConstructCategory;
  cost: number;
  costFormatted: string;
  buildTime: string;
  iconName: string;
  maxHp: number;
  incomePerMin: number;
  defenseBonus: number;
  energyOutputMw: number;
  steelOutputTonsDay: number;
  productionLabel: string;
  benefits: {
    label: string;
    value: string;
    type: 'income' | 'defense' | 'workforce' | 'energy' | 'special';
  }[];
  description: string;
  level: number;
}

export const CONSTRUCT_CATALOG: StructureItem[] = [
  // Industrial — Productive Industries (Steel Mill first as requested)
  {
    id: 'ind-steel-mill',
    name: 'Integrated Steel Mill',
    category: 'industrial',
    cost: 48000000,
    costFormatted: '$48,000,000',
    buildTime: '22s',
    iconName: 'Factory',
    maxHp: 500,
    incomePerMin: 9500000,
    defenseBonus: 35,
    energyOutputMw: -140,
    steelOutputTonsDay: 14500,
    productionLabel: '14,500 t/day structural steel',
    benefits: [
      { label: 'Steel Output', value: '+14,500 Tons / day', type: 'special' },
      { label: 'Industrial Yield', value: '+$9.5M / min', type: 'income' },
      { label: 'Power Draw', value: '-140 MW Grid', type: 'energy' },
    ],
    description:
      'Blast furnace and basic oxygen steelworks converting iron ore into structural beams, warship hull plates, and armor steel.',
    level: 1,
  },
  {
    id: 'ind-oil-refinery',
    name: 'Petrochemical Oil Refinery',
    category: 'industrial',
    cost: 62000000,
    costFormatted: '$62,000,000',
    buildTime: '25s',
    iconName: 'Factory',
    maxHp: 450,
    incomePerMin: 12800000,
    defenseBonus: 15,
    energyOutputMw: 220,
    steelOutputTonsDay: 0,
    productionLabel: '240,000 bbl/day fuel',
    benefits: [
      { label: 'Fuel Supply', value: '+240,000 bbl / day', type: 'energy' },
      { label: 'Export Revenue', value: '+$12.8M / min', type: 'income' },
      { label: 'Power Gen', value: '+220 MW Cogeneration', type: 'energy' },
    ],
    description:
      'High-capacity distillation and cracking towers supplying jet fuel, diesel, and industrial lubricants for military logistics.',
    level: 1,
  },
  {
    id: 'ind-power-plant',
    name: 'Industrial Power Station',
    category: 'industrial',
    cost: 55000000,
    costFormatted: '$55,000,000',
    buildTime: '20s',
    iconName: 'Zap',
    maxHp: 480,
    incomePerMin: 6400000,
    defenseBonus: 10,
    energyOutputMw: 1650,
    steelOutputTonsDay: 0,
    productionLabel: '+1,650 MW grid power',
    benefits: [
      { label: 'Power Grid', value: '+1,650 MW Output', type: 'energy' },
      { label: 'Utility Tariff', value: '+$6.4M / min', type: 'income' },
    ],
    description:
      'Combined-cycle turbine station stabilizing regional electricity demand for steel mills, foundries, and urban centers.',
    level: 1,
  },
  {
    id: 'ind-aluminum-smelter',
    name: 'Aerospace Aluminum Smelter',
    category: 'industrial',
    cost: 78000000,
    costFormatted: '$78,000,000',
    buildTime: '28s',
    iconName: 'Factory',
    maxHp: 550,
    incomePerMin: 11200000,
    defenseBonus: 20,
    energyOutputMw: -210,
    steelOutputTonsDay: 4200,
    productionLabel: '4,200 t/day airframe alloy',
    benefits: [
      { label: 'Alloy Output', value: '+4,200 Tons / day', type: 'special' },
      { label: 'Industrial Yield', value: '+$11.2M / min', type: 'income' },
      { label: 'Power Draw', value: '-210 MW Grid', type: 'energy' },
    ],
    description:
      'Electrolytic smelting halls refining bauxite into lightweight aerospace-grade aluminum for fighter jets and missile airframes.',
    level: 2,
  },
  {
    id: 'ind-cement-works',
    name: 'Cement & Concrete Works',
    category: 'industrial',
    cost: 34000000,
    costFormatted: '$34,000,000',
    buildTime: '18s',
    iconName: 'Building',
    maxHp: 650,
    incomePerMin: 5600000,
    defenseBonus: 65,
    energyOutputMw: -60,
    steelOutputTonsDay: 2000,
    productionLabel: '9,000 t/day reinforced concrete',
    benefits: [
      { label: 'Fortifications', value: '+65 Defense Rating', type: 'defense' },
      { label: 'Build Supply', value: '+$5.6M / min', type: 'income' },
    ],
    description:
      'Rotary kiln plant producing high-strength concrete for runways, blast shelters, deepwater docks, and highway corridors.',
    level: 1,
  },
  {
    id: 'ind-munitions-foundry',
    name: 'Heavy Munitions Foundry',
    category: 'industrial',
    cost: 65000000,
    costFormatted: '$65,000,000',
    buildTime: '25s',
    iconName: 'Factory',
    maxHp: 600,
    incomePerMin: 8200000,
    defenseBonus: 80,
    energyOutputMw: -95,
    steelOutputTonsDay: 1800,
    productionLabel: '4,500 shells/hr',
    benefits: [
      { label: 'Artillery Rounds', value: '+4,500 Shells / hr', type: 'defense' },
      { label: 'Industrial Output', value: '+$8.2M / min', type: 'income' },
    ],
    description:
      'Blast furnaces and hydraulic press lines forging heavy ordnance, shells, and rocket propellants.',
    level: 1,
  },
  {
    id: 'ind-armor-assembly',
    name: 'Mechanized Armor Assembly Plant',
    category: 'industrial',
    cost: 145000000,
    costFormatted: '$145,000,000',
    buildTime: '40s',
    iconName: 'Factory',
    maxHp: 850,
    incomePerMin: 14000000,
    defenseBonus: 180,
    energyOutputMw: -160,
    steelOutputTonsDay: 3500,
    productionLabel: '18 MBTs/day',
    benefits: [
      { label: 'Tank Assembly', value: '+18 MBTs / day', type: 'defense' },
      { label: 'Defense Armor', value: '+180 Armor Factor', type: 'defense' },
      { label: 'Revenue', value: '+$14.0M / min', type: 'income' },
    ],
    description:
      'Robotic assembly plant manufacturing main battle tanks, armored fighting vehicles, and mobile artillery.',
    level: 2,
  },
  {
    id: 'ind-semiconductor-fab',
    name: 'Strategic Semiconductor Fab',
    category: 'industrial',
    cost: 320000000,
    costFormatted: '$320,000,000',
    buildTime: '60s',
    iconName: 'Zap',
    maxHp: 420,
    incomePerMin: 42000000,
    defenseBonus: 40,
    energyOutputMw: -260,
    steelOutputTonsDay: 0,
    productionLabel: '2nm guidance silicon',
    benefits: [
      { label: 'Microchips', value: '2nm Military Silicon', type: 'special' },
      { label: 'Drone Guidance', value: '+40% UAV Precision', type: 'special' },
      { label: 'High-Tech Yield', value: '+$42.0M / min', type: 'income' },
    ],
    description:
      'Ultra-clean manufacturing cleanrooms etching high-performance microchips for guided missiles and satellite arrays.',
    level: 3,
  },

  // Residential
  {
    id: 'res-modular-housing',
    name: 'Modular Habitation Pods',
    category: 'residential',
    cost: 25000000,
    costFormatted: '$25,000,000',
    buildTime: '15s',
    iconName: 'Home',
    maxHp: 350,
    incomePerMin: 3200000,
    defenseBonus: 10,
    energyOutputMw: -45,
    steelOutputTonsDay: 0,
    productionLabel: '+30,000 workers',
    benefits: [
      { label: 'Workforce', value: '+30,000 Citizens', type: 'workforce' },
      { label: 'Tax Revenue', value: '+$3.2M / min', type: 'income' },
    ],
    description:
      'Rapid-assembly high-density residential pods providing instant civic workforce mobilization.',
    level: 1,
  },
  {
    id: 'res-civilian-arcology',
    name: 'Civilian Megastructure Arcology',
    category: 'residential',
    cost: 85000000,
    costFormatted: '$85,000,000',
    buildTime: '30s',
    iconName: 'Building',
    maxHp: 620,
    incomePerMin: 9500000,
    defenseBonus: 40,
    energyOutputMw: -110,
    steelOutputTonsDay: 0,
    productionLabel: '+140,000 citizens',
    benefits: [
      { label: 'Workforce', value: '+140,000 Citizens', type: 'workforce' },
      { label: 'Tax Revenue', value: '+$9.5M / min', type: 'income' },
      { label: 'Stability', value: '+15% Civil Order', type: 'special' },
    ],
    description:
      'Self-contained climate-controlled vertical arcology with integrated hydroponics and subways.',
    level: 2,
  },
  {
    id: 'res-subterranean-bunker',
    name: 'Subterranean Fallout Redoubt',
    category: 'residential',
    cost: 160000000,
    costFormatted: '$160,000,000',
    buildTime: '45s',
    iconName: 'ShieldAlert',
    maxHp: 1200,
    incomePerMin: 4000000,
    defenseBonus: 450,
    energyOutputMw: -80,
    steelOutputTonsDay: 0,
    productionLabel: '60,000 sheltered',
    benefits: [
      { label: 'Protected Pop', value: '60,000 Citizens', type: 'workforce' },
      { label: 'Bomb Shelter', value: '+450 Defense Rating', type: 'defense' },
      { label: 'Survival Buffer', value: '100% Nuclear Hardened', type: 'special' },
    ],
    description:
      'Deep granite cavern residential bunker designed to preserve leadership and workforce through global conflict.',
    level: 3,
  },

  // Commercial
  {
    id: 'com-trade-depot',
    name: 'Strategic Commodity Terminal',
    category: 'commercial',
    cost: 45000000,
    costFormatted: '$45,000,000',
    buildTime: '20s',
    iconName: 'Briefcase',
    maxHp: 420,
    incomePerMin: 6800000,
    defenseBonus: 10,
    energyOutputMw: -35,
    steelOutputTonsDay: 0,
    productionLabel: '+12% freight flow',
    benefits: [
      { label: 'Trade Flow', value: '+$6.8M / min', type: 'income' },
      { label: 'Logistics', value: '+12% Transport Velocity', type: 'special' },
    ],
    description:
      'Intermodal freight transfer terminal connecting rail, sea, and airfield cargo corridors.',
    level: 1,
  },
  {
    id: 'com-financial-citadel',
    name: 'High-Frequency Financial Citadel',
    category: 'commercial',
    cost: 110000000,
    costFormatted: '$110,000,000',
    buildTime: '35s',
    iconName: 'TrendingUp',
    maxHp: 520,
    incomePerMin: 18500000,
    defenseBonus: 15,
    energyOutputMw: -75,
    steelOutputTonsDay: 0,
    productionLabel: '+8% treasury yield',
    benefits: [
      { label: 'Capital Tax', value: '+$18.5M / min', type: 'income' },
      { label: 'Treasury Yield', value: '+8% Liquid Interest', type: 'income' },
    ],
    description:
      'Algorithmic sovereign bond exchange maximizing national capital liquidity and trade tariff returns.',
    level: 2,
  },
  {
    id: 'com-deepwater-port',
    name: 'Free Trade Deepwater Port',
    category: 'commercial',
    cost: 210000000,
    costFormatted: '$210,000,000',
    buildTime: '50s',
    iconName: 'Layers',
    maxHp: 780,
    incomePerMin: 32000000,
    defenseBonus: 45,
    energyOutputMw: -90,
    steelOutputTonsDay: 1500,
    productionLabel: 'Global maritime hub',
    benefits: [
      { label: 'Maritime Revenue', value: '+$32.0M / min', type: 'income' },
      { label: 'Export Buffer', value: '+25% Foreign Market Access', type: 'special' },
    ],
    description:
      'Automated container superport facilitating massive raw mineral, energy, and munitions transfers.',
    level: 3,
  },

  // Special
  {
    id: 'spe-quantum-node',
    name: 'Quantum Decryption Citadel',
    category: 'special',
    cost: 380000000,
    costFormatted: '$380,000,000',
    buildTime: '45s',
    iconName: 'Sparkles',
    maxHp: 560,
    incomePerMin: 15000000,
    defenseBonus: 160,
    energyOutputMw: -180,
    steelOutputTonsDay: 0,
    productionLabel: '+85% intel decrypt',
    benefits: [
      { label: 'Cryptanalysis', value: '+85% Foreign Intel Interception', type: 'special' },
      { label: 'Cyber Shield', value: 'Hardened Firewall', type: 'defense' },
    ],
    description:
      'Cryogenically cooled quantum computing cluster breaking enemy communications and intercepting tactical telemetry.',
    level: 2,
  },
  {
    id: 'spe-fusion-reactor',
    name: 'Fusion Energy Hyper-Reactor',
    category: 'special',
    cost: 850000000,
    costFormatted: '$850,000,000',
    buildTime: '60s',
    iconName: 'Zap',
    maxHp: 1100,
    incomePerMin: 75000000,
    defenseBonus: 120,
    energyOutputMw: 12000,
    steelOutputTonsDay: 0,
    productionLabel: '+12,000 MW clean power',
    benefits: [
      { label: 'Energy Capacity', value: '+12,000 Megawatts Clean', type: 'energy' },
      { label: 'Grid Surplus', value: '+$75.0M / min Energy Sales', type: 'income' },
      { label: 'EMP Hardening', value: '+100% Grid Resilience', type: 'defense' },
    ],
    description:
      'Magnetic confinement fusion tokamak supplying boundless energy to sovereign defenses, factories, and megacities.',
    level: 3,
  },
  {
    id: 'spe-orbital-silo',
    name: 'Orbital Defense & Strike Array',
    category: 'special',
    cost: 1400000000,
    costFormatted: '$1,400,000,000',
    buildTime: '90s',
    iconName: 'Sparkles',
    maxHp: 1400,
    incomePerMin: 0,
    defenseBonus: 650,
    energyOutputMw: -320,
    steelOutputTonsDay: 0,
    productionLabel: 'Orbital kinetic array',
    benefits: [
      { label: 'Kinetic Rods', value: 'Global Space-to-Ground Strike', type: 'defense' },
      { label: 'Planetary Radar', value: '100% Map Fog Clearance', type: 'special' },
    ],
    description:
      'Sub-orbital launch silos housing tungsten kinetic bombardment projectiles capable of striking anywhere on Earth in 12 minutes.',
    level: 4,
  },

  // Military
  {
    id: 'mil-sam-battery',
    name: 'Patriot SAM Air-Defense Battery',
    category: 'military',
    cost: 60000000,
    costFormatted: '$60,000,000',
    buildTime: '20s',
    iconName: 'ShieldAlert',
    maxHp: 520,
    incomePerMin: 0,
    defenseBonus: 420,
    energyOutputMw: -40,
    steelOutputTonsDay: 0,
    productionLabel: '500km SAM dome',
    benefits: [
      { label: 'Air Shield', value: '+420 Interceptor Defense', type: 'defense' },
      { label: 'Radar Coverage', value: '500km Airspace Dome', type: 'defense' },
    ],
    description:
      'Active phased-array radar dome (500 km). Automatically intercepts and damages passing hostile jets and cruise missiles inside its radar radius.',
    level: 1,
  },
  {
    id: 'mil-drone-hive',
    name: 'Autonomous Drone Swarm Hive',
    category: 'military',
    cost: 140000000,
    costFormatted: '$140,000,000',
    buildTime: '35s',
    iconName: 'ShieldAlert',
    maxHp: 680,
    incomePerMin: 0,
    defenseBonus: 360,
    energyOutputMw: -70,
    steelOutputTonsDay: 0,
    productionLabel: '350km swarm interdict',
    benefits: [
      { label: 'Swarm Units', value: '+120 Loitering Munitions', type: 'defense' },
      { label: 'Active Interdict', value: '350km All-Unit Radar', type: 'defense' },
    ],
    description:
      'Active subterranean drone hive (350 km). Automatically scrambles loitering attack drones to intercept any hostile air, missile, naval, or ground units entering its dome.',
    level: 2,
  },
  {
    id: 'mil-ballistic-silo',
    name: 'Hardened ICBM Deterrence Silo',
    category: 'military',
    cost: 450000000,
    costFormatted: '$450,000,000',
    buildTime: '55s',
    iconName: 'ShieldAlert',
    maxHp: 1250,
    incomePerMin: 0,
    defenseBonus: 1200,
    energyOutputMw: -110,
    steelOutputTonsDay: 0,
    productionLabel: 'Auto ICBM counter',
    benefits: [
      { label: 'Nuclear Triad', value: '+1,200 Strategic Deterrence', type: 'defense' },
      { label: 'Auto Counterstrike', value: 'Fires vs Warring Enemies', type: 'special' },
    ],
    description:
      'Active hardened silo housing hypersonic missiles. Automatically launches retaliatory counter-strikes against warring nations targeting your territory.',
    level: 3,
  },
  {
    id: 'mil-forward-base',
    name: 'Forward Operating Military Base',
    category: 'military',
    cost: 180000000,
    costFormatted: '$180,000,000',
    buildTime: '45s',
    iconName: 'ShieldAlert',
    maxHp: 1400,
    incomePerMin: 0,
    defenseBonus: 550,
    energyOutputMw: -80,
    steelOutputTonsDay: 0,
    productionLabel: 'Full playable HQ base',
    benefits: [
      { label: 'Command HQ', value: 'Deploy & Strike Enabled', type: 'special' },
      { label: 'Starting Force', value: 'Jets, Tanks, Troops & SAMs', type: 'defense' },
      { label: 'Placement', value: 'Any Land or Open Sea', type: 'special' },
    ],
    description:
      'Constructs a fully functional, playable military base anywhere on land or open sea. Spawns a 3D bastion with garrisoned troops, fighters, tanks, air defense, and cruise missiles.',
    level: 2,
  },
  {
    id: 'mil-sea-base',
    name: 'Offshore Naval & Air Sea Base',
    category: 'military',
    cost: 240000000,
    costFormatted: '$240,000,000',
    buildTime: '55s',
    iconName: 'ShieldAlert',
    maxHp: 1650,
    incomePerMin: 4000000,
    defenseBonus: 680,
    energyOutputMw: 180,
    steelOutputTonsDay: 0,
    productionLabel: 'Floating sea citadel',
    benefits: [
      { label: 'Maritime Platform', value: 'Open Ocean Capable', type: 'special' },
      { label: 'Starting Force', value: 'Carrier Jets, Missiles & SAMs', type: 'defense' },
      { label: 'Power Gen', value: '+180 MW Offshore Grid', type: 'energy' },
    ],
    description:
      'Floating modular mega-platform engineered for international waters or coastal deployment. Operates as a full military base for launching air and missile strikes.',
    level: 3,
  },
];

interface ConstructModalProps {
  money: number;
  userCountry: CountryFlag;
  occupiedCityIds: string[];
  cities: StrategicCity[];
  playerBaseCoords?: { lat: number; lng: number }[];
  pinnedCoord?: { lat: number; lng: number } | null;
  initialBuildCoord?: { lat: number; lng: number; label?: string } | null;
  placedStructures: PlacedStructure[];
  onDeductMoney: (amount: number) => void;
  onStructureBuilt: (structure: PlacedStructure) => void;
  onMilitaryBaseBuilt?: (base: MilitaryBase) => void;
  onRepairStructure?: (structureId: string, cost: number) => void;
  onDemolishStructure?: (structureId: string) => void;
  onFlyToCoord?: (lat: number, lng: number, zoom?: number) => void;
  onAddNotification: (title: string, message: string) => void;
  onClose: () => void;
}

export default function ConstructModal({
  money,
  userCountry,
  occupiedCityIds,
  cities,
  playerBaseCoords = [],
  pinnedCoord,
  initialBuildCoord,
  placedStructures,
  onDeductMoney,
  onStructureBuilt,
  onMilitaryBaseBuilt,
  onRepairStructure,
  onDemolishStructure,
  onFlyToCoord,
  onAddNotification,
  onClose,
}: ConstructModalProps) {
  const [activeCategory, setActiveCategory] = useState<ConstructCategory | 'built'>('industrial');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isCheckingTerritory, setIsCheckingTerritory] = useState(false);

  // Coordinate placement input (accepts DMS like 39°40'32.8"N  87°42'17.0"W or decimal)
  const [coordInput, setCoordInput] = useState<string>(() => {
    if (initialBuildCoord) {
      return formatDecimalToDMS(initialBuildCoord.lat, initialBuildCoord.lng);
    }
    if (pinnedCoord) {
      return formatDecimalToDMS(pinnedCoord.lat, pinnedCoord.lng);
    }
    const homeCity = cities.find(
      (c) => c.countryCode.toUpperCase() === userCountry.code.toUpperCase()
    );
    if (homeCity) return formatDecimalToDMS(homeCity.lat, homeCity.lng);
    return `39°40'32.8"N  87°42'17.0"W`;
  });

  useEffect(() => {
    if (initialBuildCoord) {
      setCoordInput(formatDecimalToDMS(initialBuildCoord.lat, initialBuildCoord.lng));
      setActiveCategory('industrial');
    }
  }, [initialBuildCoord]);

  const parsedCoord = useMemo(() => parseCoordinatePair(coordInput), [coordInput]);

  // Sovereign + occupied cities available for quick coordinate pick
  const buildableCities = useMemo(() => {
    const code = userCountry.code.toUpperCase();
    return cities.filter(
      (c) => c.countryCode.toUpperCase() === code || occupiedCityIds.includes(c.id)
    );
  }, [cities, userCountry.code, occupiedCityIds]);

  const nearestPreviewCity = useMemo(() => {
    if (!parsedCoord) return undefined;
    return findNearestCity(parsedCoord.lat, parsedCoord.lng, buildableCities, 500);
  }, [parsedCoord, buildableCities]);

  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const showBanner = (type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner((prev) => (prev?.text === text ? null : prev)), 4500);
  };

  const categories: {
    key: ConstructCategory | 'built';
    label: string;
    icon: React.ReactNode;
    color: string;
  }[] = [
    { key: 'industrial', label: 'Industrial', icon: <Factory className="w-4 h-4" />, color: 'text-amber-400' },
    { key: 'residential', label: 'Residential', icon: <Home className="w-4 h-4" />, color: 'text-emerald-400' },
    { key: 'commercial', label: 'Commercial', icon: <Briefcase className="w-4 h-4" />, color: 'text-cyan-400' },
    { key: 'special', label: 'Special', icon: <Sparkles className="w-4 h-4" />, color: 'text-purple-400' },
    { key: 'military', label: 'Military', icon: <ShieldAlert className="w-4 h-4" />, color: 'text-red-400' },
    { key: 'built', label: 'Active Sites', icon: <MapPin className="w-4 h-4" />, color: 'text-amber-300' },
  ];

  const currentItems =
    activeCategory === 'built'
      ? []
      : CONSTRUCT_CATALOG.filter((i) => i.category === activeCategory);

  const countByBlueprint = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of placedStructures) {
      map[s.blueprintId] = (map[s.blueprintId] || 0) + 1;
    }
    return map;
  }, [placedStructures]);

  const handleBuild = async (item: StructureItem) => {
    if (money < item.cost) {
      showBanner('error', `Insufficient treasury. Requires ${item.costFormatted}.`);
      return;
    }

    if (!parsedCoord) {
      showBanner(
        'error',
        `Enter valid coordinates first (example: 39°40'32.8"N  87°42'17.0"W or 39.6758, -87.7047).`
      );
      return;
    }

    setIsCheckingTerritory(true);
    const territory = await checkBuildTerritory(
      parsedCoord.lat,
      parsedCoord.lng,
      userCountry,
      occupiedCityIds,
      cities,
      playerBaseCoords
    );
    setIsCheckingTerritory(false);

    if (!territory.allowed) {
      showBanner('error', territory.reason);
      return;
    }

    const nearestCity = findNearestCity(parsedCoord.lat, parsedCoord.lng, cities, 280);
    const isSeaLocation = Boolean(territory.isSea);
    const locationLabel = isSeaLocation
      ? 'International Waters (Sea)'
      : territory.cityName || nearestCity?.name;

    // Special path: Constructing a real playable Military Base or Offshore Sea Base
    if (item.id === 'mil-forward-base' || item.id === 'mil-sea-base') {
      const baseId = `base-${userCountry.code.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const dmsStr = formatDecimalToDMS(parsedCoord.lat, parsedCoord.lng);
      const isSeaBase = item.id === 'mil-sea-base';
      const newBase: MilitaryBase = {
        id: baseId,
        name: isSeaBase
          ? `${userCountry.name} Sea Citadel ${String(Date.now()).slice(-3)}`
          : `${locationLabel || userCountry.name} Forward Base`,
        codeName: isSeaBase ? 'MARITIME BASTION' : 'FOB-SENTINEL',
        countryName: userCountry.name,
        countryCode: userCountry.code.toUpperCase(),
        flagUrl: userCountry.flagUrl,
        lat: parsedCoord.lat,
        lng: parsedCoord.lng,
        dms: dmsStr,
        status: 'Operational',
        isCapital: false,
        isConstructed: true,
        region: locationLabel || 'Strategic Sector',
        reports: [
          {
            id: `rep-${Date.now()}`,
            timeAgo: 'Just now',
            type: 'logistics',
            text: `${item.name} commissioned live at ${dmsStr}${isSeaLocation ? ' (Open Sea)' : ''}.`,
          },
        ],
        units: isSeaBase
          ? [
              { id: `${baseId}-inf`, name: 'Marine Security Detachment', count: 800, type: 'infantry', code: 'MARINES' },
              { id: `${baseId}-air`, name: 'Carrier Strike Fighters', count: 28, type: 'aircraft', code: 'SEA-WING' },
              { id: `${baseId}-sam`, name: 'Naval Aegis Air Defense', count: 10, type: 'air-defense', code: 'AEGIS-NET' },
              { id: `${baseId}-msl`, name: 'Cruise Missile VLS Salvo', count: 32, type: 'missile', code: 'VLS-SALVO' },
            ]
          : [
              { id: `${baseId}-inf`, name: 'Garrison Infantry Regiment', count: 1200, type: 'infantry', code: 'FOB-GUARD' },
              { id: `${baseId}-air`, name: 'Tactical Fighter Squadron', count: 24, type: 'aircraft', code: 'AIR-WING' },
              { id: `${baseId}-tnk`, name: 'Main Battle Tanks', count: 36, type: 'armor', code: 'ARMOR-DIV' },
              { id: `${baseId}-sam`, name: 'Patriot SAM Battery', count: 8, type: 'air-defense', code: 'SAM-NET' },
              { id: `${baseId}-msl`, name: 'Tactical Cruise Missiles', count: 24, type: 'missile', code: 'CRUISE-SALVO' },
            ],
      };

      onDeductMoney(item.cost);
      onMilitaryBaseBuilt?.(newBase);

      onAddNotification(
        `${item.name} Constructed`,
        `Playable 3D military base live at ${dmsStr}${locationLabel ? ` (${locationLabel})` : ''}. Cost: ${item.costFormatted}.`
      );

      showBanner(
        'success',
        `Commissioned ${newBase.name} at ${dmsStr}. Ready to deploy & strike.`
      );
      return;
    }

    const newStructure = createPlacedStructure({
      blueprintId: item.id,
      name: item.name,
      category: item.category,
      countryCode: territory.countryCode || userCountry.code.toUpperCase(),
      ownerCountryCode: userCountry.code.toUpperCase(),
      ownerCountryName: userCountry.name,
      ownerFlagUrl: userCountry.flagUrl,
      cityId: isSeaLocation ? undefined : nearestCity?.id,
      cityName: locationLabel,
      lat: parsedCoord.lat,
      lng: parsedCoord.lng,
      maxHp: item.maxHp,
      incomePerMin: item.incomePerMin,
      defenseBonus: item.defenseBonus,
      energyOutputMw: item.energyOutputMw,
      steelOutputTonsDay: item.steelOutputTonsDay,
      productionLabel: isSeaLocation ? `${item.productionLabel} (Offshore)` : item.productionLabel,
    });

    onDeductMoney(item.cost);
    onStructureBuilt(newStructure);

    onAddNotification(
      `${item.name} Constructed`,
      `Live on map at ${newStructure.dms}${newStructure.cityName ? ` (${newStructure.cityName})` : ''}. Cost: ${item.costFormatted}.`
    );

    showBanner(
      'success',
      `Built ${item.name} live at ${newStructure.dms}. Visible on satellite map.`
    );
  };

  return (
    <div
      id="construct-full-page"
      className="fixed inset-0 z-[100] flex flex-col bg-zinc-950/95 backdrop-blur-2xl text-zinc-100 select-none animate-in fade-in duration-200"
    >
      {/* TOP NOTCH SAYING "CONSTRUCT" */}
      <div
        id="construct-top-notch"
        className="absolute top-0 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2.5 px-6 sm:px-10 py-2 sm:py-2.5 bg-gradient-to-b from-zinc-900 to-zinc-950 border-b-2 border-x-2 border-amber-500/80 rounded-b-2xl shadow-[0_10px_35px_rgba(245,158,11,0.35)]"
      >
        <Hammer className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400" />
        <span className="font-mono font-black text-xs sm:text-base tracking-[0.28em] text-amber-300 uppercase">
          CONSTRUCT
        </span>
      </div>

      {/* Main Top Header Controls */}
      <header className="flex items-center justify-between px-3 sm:px-6 py-3 bg-zinc-900/90 border-b border-zinc-800 shrink-0">
        <div className="flex items-center gap-3">
          <button
            id="construct-hamburger-toggle"
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            title="Toggle Categories Menu"
            aria-label="Toggle Construct Categories"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition-colors cursor-pointer"
          >
            <Menu className="w-4 h-4 text-amber-400" />
            <span className="text-xs font-mono font-bold uppercase hidden sm:inline">MENU</span>
          </button>

          <span className="text-xs sm:text-sm font-mono font-bold uppercase tracking-wider text-zinc-300 hidden md:inline">
            INDUSTRY &amp; COORDINATE CONSTRUCTION ({userCountry.name})
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-4">
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-zinc-950 border border-emerald-500/50 shadow-inner">
            <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
            <span className="text-xs sm:text-sm font-mono font-bold text-emerald-400">
              ${money.toLocaleString()}
            </span>
          </div>

          <button
            id="close-construct-modal-btn"
            onClick={onClose}
            aria-label="Close Construct Modal"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 hover:text-white border border-zinc-700 text-xs font-mono font-semibold cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">EXIT</span>
          </button>
        </div>
      </header>

      {/* Inline Toast Banner */}
      {banner && (
        <div
          className={`fixed top-14 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-4 py-2 font-mono font-bold text-xs rounded-full shadow-2xl border max-w-[92vw] ${
            banner.type === 'success'
              ? 'bg-emerald-950/95 text-emerald-200 border-emerald-500/70'
              : 'bg-red-950/95 text-red-200 border-red-500/70'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
          )}
          <span className="truncate">{banner.text}</span>
        </div>
      )}

      {/* Main Two-Column Layout */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        <aside
          id="construct-categories-sidebar"
          className={`${
            isSidebarOpen ? 'w-56 sm:w-64' : 'w-0'
          } border-r border-zinc-800 bg-zinc-950/90 flex flex-col transition-all duration-200 overflow-hidden shrink-0`}
        >
          <div className="p-4 border-b border-zinc-800/80 bg-zinc-900/40">
            <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-widest text-amber-400">
              <HardHat className="w-4 h-4" />
              <span>SECTOR DIVISIONS</span>
            </div>
            <p className="text-[10px] font-mono text-zinc-400 mt-1">
              Build on sovereign land, occupied territory, or open sea
            </p>
          </div>

          <nav className="p-3 space-y-1.5 flex-1 overflow-y-auto">
            {categories.map((cat) => {
              const isActive = activeCategory === cat.key;
              const count =
                cat.key === 'built'
                  ? placedStructures.length
                  : CONSTRUCT_CATALOG.filter((i) => i.category === cat.key).length;

              return (
                <button
                  key={cat.key}
                  id={`cat-btn-${cat.key}`}
                  onClick={() => setActiveCategory(cat.key)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl font-mono text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
                    isActive
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/80 shadow-lg'
                      : 'bg-zinc-900/60 hover:bg-zinc-900 text-zinc-400 hover:text-zinc-200 border border-zinc-800'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className={cat.color}>{cat.icon}</span>
                    <span>{cat.label}</span>
                  </div>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-950 text-zinc-400 border border-zinc-800">
                    {count}
                  </span>
                </button>
              );
            })}
          </nav>

          <div className="p-3 border-t border-zinc-800/80 bg-zinc-900/40 text-[11px] font-mono text-zinc-400">
            <div className="flex items-center justify-between text-zinc-300 mb-1">
              <span>LIVE ON MAP</span>
              <span className="text-amber-400 font-bold">{placedStructures.length} Sites</span>
            </div>
            <p className="text-[10px] text-zinc-500">
              All built structures are live on the satellite map and attackable by coordinate.
            </p>
          </div>
        </aside>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 bg-zinc-900/30">
          <div className="max-w-6xl mx-auto space-y-5">
            {/* Coordinate Placement Bar */}
            <div className="p-4 rounded-2xl bg-zinc-900/90 border border-amber-500/40 shadow-xl space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-amber-400" />
                  <span className="text-xs font-mono font-bold uppercase tracking-wider text-amber-300">
                    Placement Coordinates (Land, Occupied Territory, or Open Sea)
                  </span>
                </div>
                {parsedCoord ? (
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-mono text-emerald-400">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>
                      Valid: {parsedCoord.lat.toFixed(4)}, {parsedCoord.lng.toFixed(4)}
                      {nearestPreviewCity ? ` • Near ${nearestPreviewCity.name}` : ''}
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-mono text-red-400">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>Invalid coordinate format</span>
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
                <input
                  id="construct-coord-input"
                  type="text"
                  value={coordInput}
                  onChange={(e) => setCoordInput(e.target.value)}
                  placeholder={`e.g. 39°40'32.8"N  87°42'17.0"W  or  39.6758, -87.7047`}
                  className="lg:col-span-6 w-full bg-zinc-950 border border-zinc-700 focus:border-amber-400 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-mono text-white placeholder-zinc-500 outline-none"
                />

                <div className="lg:col-span-6 flex flex-wrap items-center gap-2">
                  {pinnedCoord && (
                    <button
                      onClick={() =>
                        setCoordInput(formatDecimalToDMS(pinnedCoord.lat, pinnedCoord.lng))
                      }
                      className="px-3 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-amber-500/50 text-amber-300 text-[11px] font-mono font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Use Map Pin</span>
                    </button>
                  )}

                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const city = buildableCities.find((c) => c.id === e.target.value);
                      if (city) {
                        setCoordInput(formatDecimalToDMS(city.lat, city.lng));
                      }
                    }}
                    className="flex-1 min-w-[160px] bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-[11px] font-mono text-zinc-200 outline-none cursor-pointer"
                  >
                    <option value="">Jump to Sovereign/Occupied City...</option>
                    {buildableCities.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.country})
                      </option>
                    ))}
                  </select>

                  {parsedCoord && onFlyToCoord && (
                    <button
                      onClick={() => {
                        onFlyToCoord(parsedCoord.lat, parsedCoord.lng, 8);
                        onClose();
                      }}
                      className="px-3 py-2 rounded-xl bg-cyan-950/70 hover:bg-cyan-900/70 border border-cyan-500/50 text-cyan-300 text-[11px] font-mono font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>Preview</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {activeCategory === 'built' ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base sm:text-lg font-mono font-bold uppercase text-zinc-100">
                    Deployed Industrial &amp; Civic Sites ({placedStructures.length})
                  </h2>
                </div>

                {placedStructures.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-zinc-900/70 border border-zinc-800 text-center space-y-2">
                    <Factory className="w-8 h-8 text-zinc-600 mx-auto" />
                    <p className="text-xs font-mono text-zinc-400">
                      No structures constructed on the map yet. Choose Industrial to build a Steel Mill at your chosen coordinates.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {placedStructures.map((s) => {
                      const hpPct = Math.round((s.hp / s.maxHp) * 100);
                      const repairCost = Math.max(
                        2000000,
                        Math.round(((s.maxHp - s.hp) / s.maxHp) * 18000000)
                      );
                      return (
                        <div
                          key={s.id}
                          className="p-4 rounded-xl bg-zinc-900/90 border border-zinc-800 flex flex-col gap-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-mono font-bold text-zinc-100">
                                  {s.name}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase ${
                                    s.status === 'operational'
                                      ? 'bg-emerald-950 text-emerald-300 border border-emerald-700/60'
                                      : s.status === 'damaged'
                                      ? 'bg-amber-950 text-amber-300 border border-amber-700/60'
                                      : 'bg-red-950 text-red-300 border border-red-700/60'
                                  }`}
                                >
                                  {s.status}
                                </span>
                              </div>
                              <div className="text-[11px] font-mono text-zinc-400 mt-0.5">
                                {s.cityName ? `${s.cityName}, ` : ''}
                                {s.ownerCountryName} • {s.productionLabel}
                              </div>
                            </div>
                          </div>

                          <div className="text-[11px] font-mono text-amber-300 bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 select-all">
                            {s.dms} ({s.lat.toFixed(4)}, {s.lng.toFixed(4)})
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
                              <span>CONDITION &amp; STRENGTH</span>
                              <span>
                                {hpPct}% • {s.hp}/{s.maxHp} STR
                              </span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                              <div
                                className={`h-full ${
                                  s.status === 'destroyed'
                                    ? 'bg-zinc-600'
                                    : hpPct > 60
                                    ? 'bg-emerald-500'
                                    : hpPct > 30
                                    ? 'bg-amber-500'
                                    : 'bg-red-500'
                                }`}
                                style={{ width: `${hpPct}%` }}
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-end gap-2 pt-1">
                            {onFlyToCoord && (
                              <button
                                onClick={() => {
                                  onFlyToCoord(s.lat, s.lng, 9);
                                  onClose();
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-cyan-950/70 hover:bg-cyan-900 text-cyan-300 border border-cyan-700/60 text-[11px] font-mono font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Navigation className="w-3 h-3" />
                                <span>Locate</span>
                              </button>
                            )}

                            {s.hp < s.maxHp && onRepairStructure && (
                              <button
                                onClick={() => {
                                  if (money < repairCost) {
                                    showBanner(
                                      'error',
                                      `Repair requires $${repairCost.toLocaleString()}.`
                                    );
                                    return;
                                  }
                                  onRepairStructure(s.id, repairCost);
                                  showBanner('success', `Repaired ${s.name} to 100% integrity.`);
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-mono font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Wrench className="w-3 h-3" />
                                <span>Repair (${Math.round(repairCost / 1000000)}M)</span>
                              </button>
                            )}

                            {onDemolishStructure && (
                              <button
                                onClick={() => onDemolishStructure(s.id)}
                                className="px-2 py-1.5 rounded-lg bg-zinc-800 hover:bg-red-950 text-zinc-400 hover:text-red-300 border border-zinc-700 text-[11px] font-mono flex items-center gap-1 cursor-pointer"
                                title="Demolish Site"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <>
                {/* Category Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-amber-500/20 border border-amber-500/50 text-amber-300">
                      <Hammer className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base sm:text-lg font-bold font-mono text-zinc-100 uppercase tracking-wide">
                        {activeCategory} Construction Sector
                      </h2>
                      <p className="text-xs font-mono text-zinc-400">
                        Built structures render live on the map and boost city infrastructure stats.
                      </p>
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-lg text-xs font-mono bg-zinc-950 border border-zinc-800 text-zinc-300">
                    {currentItems.length} Blueprints
                  </span>
                </div>

                {/* Blueprints Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {currentItems.map((item) => {
                    const builtCount = countByBlueprint[item.id] || 0;
                    const canAfford = money >= item.cost;
                    const canBuild = canAfford && Boolean(parsedCoord) && !isCheckingTerritory;

                    return (
                      <div
                        key={item.id}
                        className="p-4 sm:p-5 rounded-2xl bg-zinc-900/90 border border-zinc-800 hover:border-amber-500/50 shadow-xl flex flex-col justify-between transition-all group"
                      >
                        <div>
                          <div className="flex items-center justify-between mb-2.5">
                            <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase font-bold bg-amber-500/10 text-amber-400 border border-amber-500/30">
                              {item.category} • T{item.level} • {item.maxHp} STR
                            </span>

                            {builtCount > 0 && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-950 text-emerald-300 border border-emerald-700/60">
                                {builtCount} BUILT
                              </span>
                            )}
                          </div>

                          <h3 className="text-base font-bold font-mono text-zinc-100 group-hover:text-amber-300 transition-colors">
                            {item.name}
                          </h3>

                          <p className="text-xs font-mono text-zinc-400 mt-1.5 leading-relaxed">
                            {item.description}
                          </p>

                          <div className="mt-3.5 space-y-1.5 p-3 rounded-xl bg-zinc-950/80 border border-zinc-800">
                            {item.benefits.map((b, idx) => (
                              <div
                                key={idx}
                                className="flex items-center justify-between text-xs font-mono"
                              >
                                <span className="text-zinc-400">{b.label}</span>
                                <span
                                  className={`font-bold ${
                                    b.type === 'income'
                                      ? 'text-emerald-400'
                                      : b.type === 'defense'
                                      ? 'text-red-400'
                                      : b.type === 'energy'
                                      ? 'text-amber-400'
                                      : 'text-cyan-400'
                                  }`}
                                >
                                  {b.value}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="mt-5 pt-3.5 border-t border-zinc-800 flex items-center justify-between gap-3">
                          <div>
                            <div className="text-[10px] font-mono text-zinc-500 uppercase">
                              COST
                            </div>
                            <div className="text-sm sm:text-base font-mono font-bold text-emerald-400">
                              {item.costFormatted}
                            </div>
                          </div>

                          <button
                            onClick={() => handleBuild(item)}
                            disabled={!canBuild}
                            className={`flex items-center gap-1.5 px-4 py-2 rounded-xl font-mono text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                              canBuild
                                ? 'bg-amber-500 hover:bg-amber-400 text-zinc-950 shadow-lg active:scale-95'
                                : 'bg-zinc-800 text-zinc-500 cursor-not-allowed border border-zinc-700'
                            }`}
                          >
                            {isCheckingTerritory ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Hammer className="w-3.5 h-3.5" />
                            )}
                            <span>{canAfford ? 'BUILD HERE' : 'LOCKED'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
