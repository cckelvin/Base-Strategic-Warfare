import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Building2,
  TrendingUp,
  Shield,
  Search,
  Navigation,
  DollarSign,
  Users,
  Swords,
  Lock,
  AlertTriangle,
  RefreshCw,
  Factory,
  Zap,
  Truck,
  Hammer,
  Wrench,
  Globe,
  CheckCircle2,
  MapPin,
} from 'lucide-react';
import type { StrategicCity } from './citiesData';
import { COUNTRIES, CountryFlag } from './countries';
import { fetchRealCitiesForCountry } from './cityMapService';
import {
  PlacedStructure,
  getStructuresForCity,
  computeCityInfrastructureStats,
} from './structuresStore';
import { formatDecimalToDMS } from './coordinates';

interface CitiesModalProps {
  userCountry: CountryFlag;
  occupiedCityIds: string[];
  cities: StrategicCity[];
  placedStructures: PlacedStructure[];
  onCitiesLoaded: (newCities: StrategicCity[]) => void;
  onToggleOccupyCity: (cityId: string, city?: StrategicCity) => void;
  onBuildAtCoord: (lat: number, lng: number, label: string) => void;
  onRepairStructure: (structureId: string, cost: number) => void;
  onClose: () => void;
  onFlyToCity: (lat: number, lng: number, name: string) => void;
  onShowComingSoon: (message: string) => void;
}

export default function CitiesModal({
  userCountry,
  occupiedCityIds,
  cities,
  placedStructures,
  onCitiesLoaded,
  onToggleOccupyCity,
  onBuildAtCoord,
  onRepairStructure,
  onClose,
  onFlyToCity,
}: CitiesModalProps) {
  const [activeTab, setActiveTab] = useState<'my-and-occupied' | 'radar'>('my-and-occupied');
  const [search, setSearch] = useState('');
  const [radarCountryCode, setRadarCountryCode] = useState<string>('ALL');
  const [isLoadingCities, setIsLoadingCities] = useState(false);
  const [syncLabel, setSyncLabel] = useState<string | null>(null);

  // Automatically pull real cities for the player's sovereign country when opening
  useEffect(() => {
    let cancelled = false;
    setIsLoadingCities(true);
    fetchRealCitiesForCountry(userCountry, false)
      .then((res) => {
        if (cancelled) return;
        onCitiesLoaded(res.cities);
        setSyncLabel(
          res.source === 'osm'
            ? `Synced ${res.cities.length} real cities from map`
            : res.source === 'cache'
            ? `Loaded ${res.cities.length} cached real cities`
            : `Offline baseline (${res.cities.length} cities)`
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoadingCities(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userCountry.code]);

  // Pull real cities when user picks a specific foreign country in Radar tab
  const handleLoadCountryCities = async (countryCode: string, force = false) => {
    if (countryCode === 'ALL') return;
    const countryObj = COUNTRIES.find((c) => c.code.toUpperCase() === countryCode.toUpperCase());
    if (!countryObj) return;
    setIsLoadingCities(true);
    try {
      const res = await fetchRealCitiesForCountry(countryObj, force);
      onCitiesLoaded(res.cities);
      setSyncLabel(
        res.source === 'osm'
          ? `Fetched ${res.cities.length} real cities in ${countryObj.name}`
          : res.source === 'cache'
          ? `Cached real cities in ${countryObj.name}`
          : `Offline baseline for ${countryObj.name}`
      );
      if (res.cities.length > 0 && activeTab === 'radar') {
        const firstForeign = res.cities.find(
          (c) =>
            c.countryCode.toUpperCase() !== userCountry.code.toUpperCase() &&
            !occupiedCityIds.includes(c.id)
        );
        if (firstForeign) setSelectedCityId(firstForeign.id);
      }
    } finally {
      setIsLoadingCities(false);
    }
  };

  const viewableCities = useMemo(
    () =>
      cities.filter((c) => {
        const isSovereign = c.countryCode.toUpperCase() === userCountry.code.toUpperCase();
        const isOccupied = occupiedCityIds.includes(c.id);
        return isSovereign || isOccupied;
      }),
    [cities, userCountry.code, occupiedCityIds]
  );

  const foreignRadarCities = useMemo(
    () =>
      cities.filter((c) => {
        const isForeign =
          c.countryCode.toUpperCase() !== userCountry.code.toUpperCase() &&
          !occupiedCityIds.includes(c.id);
        if (!isForeign) return false;
        if (radarCountryCode !== 'ALL') {
          return c.countryCode.toUpperCase() === radarCountryCode.toUpperCase();
        }
        return true;
      }),
    [cities, userCountry.code, occupiedCityIds, radarCountryCode]
  );

  const displayedList = useMemo(() => {
    const base = activeTab === 'my-and-occupied' ? viewableCities : foreignRadarCities;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (c) => c.name.toLowerCase().includes(q) || c.country.toLowerCase().includes(q)
    );
  }, [activeTab, viewableCities, foreignRadarCities, search]);

  const [selectedCityId, setSelectedCityId] = useState<string>(() => {
    return viewableCities[0]?.id || cities[0]?.id || '';
  });

  const selectedCity: StrategicCity | undefined = useMemo(() => {
    return (
      cities.find((c) => c.id === selectedCityId) ||
      displayedList[0] ||
      viewableCities[0] ||
      cities[0]
    );
  }, [cities, selectedCityId, displayedList, viewableCities]);

  const isSelectedSovereign =
    !!selectedCity && selectedCity.countryCode.toUpperCase() === userCountry.code.toUpperCase();
  const isSelectedOccupied = !!selectedCity && occupiedCityIds.includes(selectedCity.id);
  const canBuildInSelected = isSelectedSovereign || isSelectedOccupied;

  const cityStructures = useMemo(() => {
    if (!selectedCity) return [];
    return getStructuresForCity(placedStructures, selectedCity, 180);
  }, [placedStructures, selectedCity]);

  const infraStats = useMemo(() => {
    if (!selectedCity) return null;
    return computeCityInfrastructureStats(selectedCity, cityStructures);
  }, [selectedCity, cityStructures]);

  const powerPct = infraStats
    ? Math.min(100, Math.round((infraStats.powerDemandMw / Math.max(1, infraStats.powerGridMw)) * 100))
    : 0;

  return (
    <div
      id="strategic-cities-modal"
      className="fixed inset-0 z-[100] flex flex-col bg-zinc-950/95 backdrop-blur-2xl text-zinc-100 select-none animate-in fade-in duration-200"
    >
      {/* Top Header */}
      <header className="flex items-center justify-between px-3 py-2.5 sm:px-6 sm:py-3.5 bg-zinc-900/90 border-b border-zinc-800 shrink-0">
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="p-1.5 sm:p-2 rounded-lg sm:rounded-xl bg-cyan-950/70 border border-cyan-700/60 text-cyan-400 shrink-0">
            <Building2 className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5 sm:gap-2">
              <h1 className="text-sm sm:text-base md:text-lg font-bold font-mono text-zinc-100 uppercase tracking-wide">
                Cities &amp; State Infrastructure
              </h1>
              <span className="px-1.5 py-0.5 rounded text-[9px] sm:text-[10px] font-mono bg-cyan-900/40 text-cyan-300 border border-cyan-700/40">
                REAL MAP CITIES
              </span>
            </div>
            <p className="text-[10px] sm:text-xs font-mono text-zinc-400 hidden sm:block">
              {syncLabel ||
                `Live municipalities for ${userCountry.name} and occupied sectors, cached offline.`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() =>
              activeTab === 'radar' && radarCountryCode !== 'ALL'
                ? handleLoadCountryCities(radarCountryCode, true)
                : handleLoadCountryCities(userCountry.code, true)
            }
            disabled={isLoadingCities}
            title="Refresh Real Cities From Map"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-cyan-300 border border-zinc-700 text-xs font-mono font-semibold cursor-pointer transition-colors disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingCities ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{isLoadingCities ? 'Syncing...' : 'Sync Map'}</span>
          </button>

          <button
            id="close-cities-modal-btn"
            onClick={onClose}
            aria-label="Close Cities Modal"
            className="flex items-center gap-1 sm:gap-1.5 px-2.5 py-1.5 sm:px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 hover:text-white border border-zinc-700 text-xs font-mono font-semibold cursor-pointer transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>CLOSE</span>
          </button>
        </div>
      </header>

      {/* Mode Navigation Tabs */}
      <div className="px-3 sm:px-6 py-2 bg-zinc-900/60 border-b border-zinc-800/80 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setActiveTab('my-and-occupied');
              if (viewableCities.length > 0) setSelectedCityId(viewableCities[0].id);
            }}
            className={`px-3 py-1.5 rounded-lg font-mono text-xs font-bold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'my-and-occupied'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/60 shadow-lg'
                : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200 border border-zinc-800'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Sovereign &amp; Occupied ({viewableCities.length})</span>
          </button>

          <button
            onClick={() => {
              setActiveTab('radar');
              if (foreignRadarCities.length > 0) setSelectedCityId(foreignRadarCities[0].id);
            }}
            className={`px-3 py-1.5 rounded-lg font-mono text-xs font-bold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'radar'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/60 shadow-lg'
                : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200 border border-zinc-800'
            }`}
          >
            <Swords className="w-3.5 h-3.5" />
            <span>World Cities Radar ({foreignRadarCities.length})</span>
          </button>
        </div>

        <div className="text-[11px] font-mono text-zinc-400 hidden md:flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span>
            {userCountry.name} ({userCountry.code}) • {placedStructures.length} built sites
          </span>
        </div>
      </div>

      {/* Main Content Two-Column Layout */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        {/* Left Column: Cities List & Search */}
        <div className="w-full h-48 sm:h-60 md:h-full md:w-5/12 border-b md:border-b-0 md:border-r border-zinc-800 flex flex-col bg-zinc-950/60 shrink-0 md:shrink">
          <div className="p-2 sm:p-3 border-b border-zinc-800 bg-zinc-900/40 space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={
                  activeTab === 'my-and-occupied'
                    ? `Search ${userCountry.name} or occupied cities...`
                    : 'Search foreign cities...'
                }
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs font-mono bg-zinc-900 border border-zinc-700 rounded-lg text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-cyan-500"
              />
            </div>

            {activeTab === 'radar' && (
              <div className="flex items-center gap-2">
                <Globe className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <select
                  value={radarCountryCode}
                  onChange={(e) => {
                    const code = e.target.value;
                    setRadarCountryCode(code);
                    handleLoadCountryCities(code, false);
                  }}
                  className="flex-1 bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1 text-[11px] font-mono text-zinc-200 outline-none cursor-pointer"
                >
                  <option value="ALL">All Countries (Cached + Baseline)</option>
                  {COUNTRIES.filter((c) => c.code !== userCountry.code).map((c) => (
                    <option key={c.code} value={c.code}>
                      Pull Real Cities: {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-2 sm:p-3 flex flex-col gap-1.5 sm:gap-2">
            {displayedList.length === 0 ? (
              <div className="p-6 text-center text-xs font-mono text-zinc-500 space-y-2 my-auto">
                <AlertTriangle className="w-6 h-6 text-zinc-600 mx-auto" />
                <p>No cities match your filter.</p>
                <button
                  onClick={() =>
                    handleLoadCountryCities(
                      activeTab === 'radar' && radarCountryCode !== 'ALL'
                        ? radarCountryCode
                        : userCountry.code,
                      true
                    )
                  }
                  className="px-3 py-1.5 rounded-lg bg-cyan-950/70 border border-cyan-700/60 text-cyan-300 text-[11px] font-mono cursor-pointer"
                >
                  Fetch Real Cities from Map
                </button>
              </div>
            ) : (
              displayedList.map((city) => {
                const isSelected = selectedCity?.id === city.id;
                const isSovereign = city.countryCode.toUpperCase() === userCountry.code.toUpperCase();
                const isOccupied = occupiedCityIds.includes(city.id);
                const localBuiltCount = getStructuresForCity(placedStructures, city, 180).length;

                return (
                  <div
                    key={city.id}
                    onClick={() => setSelectedCityId(city.id)}
                    className={`p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                      isSelected
                        ? 'bg-zinc-900 border-cyan-500/80 shadow-md ring-1 ring-cyan-500/40'
                        : 'bg-zinc-900/50 hover:bg-zinc-900/90 border-zinc-800'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={city.flagUrl}
                        alt={city.country}
                        className="w-7 h-5 object-cover rounded border border-zinc-700 shrink-0"
                        referrerPolicy="no-referrer"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-mono font-bold text-zinc-100 truncate">
                            {city.name}
                          </span>
                          {isSovereign ? (
                            <span className="px-1 py-0.5 rounded text-[8px] font-mono bg-cyan-950 text-cyan-300 border border-cyan-700/60 uppercase">
                              SOVEREIGN
                            </span>
                          ) : isOccupied ? (
                            <span className="px-1 py-0.5 rounded text-[8px] font-mono bg-red-950 text-red-300 border border-red-700/60 uppercase">
                              OCCUPIED
                            </span>
                          ) : (
                            <span className="px-1 py-0.5 rounded text-[8px] font-mono bg-zinc-800 text-zinc-400 uppercase">
                              FOREIGN
                            </span>
                          )}
                          {localBuiltCount > 0 && (
                            <span className="px-1 py-0.5 rounded text-[8px] font-mono bg-amber-950 text-amber-300 border border-amber-700/60">
                              {localBuiltCount} SITE{localBuiltCount > 1 ? 'S' : ''}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] font-mono text-zinc-400 block truncate">
                          {city.country}
                        </span>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-xs font-mono font-bold text-emerald-400 block">
                        {city.economicOutput}
                      </span>
                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">
                        {city.defenseStatus}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Selected City Telemetry + State Infrastructure Stats */}
        <div className="w-full md:w-7/12 flex-1 p-4 sm:p-6 overflow-y-auto bg-zinc-900/30">
          {selectedCity && infraStats ? (
            <div className="max-w-2xl mx-auto w-full flex flex-col gap-4">
              {/* City Identity Card */}
              <div className="p-5 rounded-2xl bg-zinc-900/90 border border-zinc-800 shadow-xl space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-800">
                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-8 rounded-lg border border-zinc-700 overflow-hidden shadow shrink-0">
                      <img
                        src={selectedCity.flagUrl}
                        alt={selectedCity.country}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-base sm:text-xl font-bold font-mono text-zinc-100">
                          {selectedCity.name}
                        </h2>
                        {isSelectedSovereign && (
                          <span className="px-2 py-0.5 rounded-full text-[9px] font-mono bg-cyan-900/50 text-cyan-300 border border-cyan-700/60 font-bold uppercase">
                            SOVEREIGN
                          </span>
                        )}
                        {isSelectedOccupied && (
                          <span className="px-2 py-0.5 rounded-full text-[9px] font-mono bg-red-900/50 text-red-300 border border-red-700/60 font-bold uppercase">
                            OCCUPIED
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-mono text-zinc-400">
                        {selectedCity.country} • {formatDecimalToDMS(selectedCity.lat, selectedCity.lng)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {!isSelectedSovereign && (
                      <button
                        onClick={() => onToggleOccupyCity(selectedCity.id, selectedCity)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer ${
                          isSelectedOccupied
                            ? 'bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-500/60'
                            : 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/60'
                        }`}
                      >
                        <Swords className="w-3.5 h-3.5" />
                        <span>{isSelectedOccupied ? 'WITHDRAW' : 'OCCUPY'}</span>
                      </button>
                    )}

                    {canBuildInSelected && (
                      <button
                        onClick={() => {
                          onBuildAtCoord(selectedCity.lat, selectedCity.lng, selectedCity.name);
                          onClose();
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-mono font-black transition-all cursor-pointer"
                      >
                        <Hammer className="w-3.5 h-3.5" />
                        <span>BUILD HERE</span>
                      </button>
                    )}

                    <button
                      onClick={() => {
                        onFlyToCity(selectedCity.lat, selectedCity.lng, selectedCity.name);
                        onClose();
                      }}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600/30 hover:bg-cyan-600/50 text-cyan-300 border border-cyan-500/50 text-xs font-mono font-bold transition-all cursor-pointer"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>LOCATE</span>
                    </button>
                  </div>
                </div>

                {/* Core Municipal Stats */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800/80">
                    <div className="flex items-center gap-1 text-zinc-400 text-[10px] font-mono mb-0.5">
                      <DollarSign className="w-3 h-3 text-emerald-400" />
                      <span>METRO GDP</span>
                    </div>
                    <span className="text-xs sm:text-sm font-bold font-mono text-emerald-400">
                      {selectedCity.economicOutput}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800/80">
                    <div className="flex items-center gap-1 text-zinc-400 text-[10px] font-mono mb-0.5">
                      <Users className="w-3 h-3 text-cyan-400" />
                      <span>POPULATION</span>
                    </div>
                    <span className="text-xs sm:text-sm font-bold font-mono text-zinc-200">
                      {selectedCity.population}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800/80">
                    <div className="flex items-center gap-1 text-zinc-400 text-[10px] font-mono mb-0.5">
                      <Shield className="w-3 h-3 text-amber-400" />
                      <span>DEFENSE</span>
                    </div>
                    <span className="text-xs sm:text-sm font-bold font-mono text-amber-300">
                      {selectedCity.defenseStatus}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800/80">
                    <div className="flex items-center gap-1 text-zinc-400 text-[10px] font-mono mb-0.5">
                      <TrendingUp className="w-3 h-3 text-purple-400" />
                      <span>READINESS</span>
                    </div>
                    <span className="text-xs sm:text-sm font-bold font-mono text-purple-300">
                      {selectedCity.militaryReadiness}
                    </span>
                  </div>
                </div>

                <p className="text-xs font-mono text-zinc-400 leading-relaxed">
                  {selectedCity.description}
                </p>
              </div>

              {/* State Infrastructure Stats Card */}
              <div className="p-5 rounded-2xl bg-zinc-900/90 border border-amber-500/30 shadow-xl space-y-4">
                <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                  <div className="flex items-center gap-2">
                    <Factory className="w-4 h-4 text-amber-400" />
                    <h3 className="text-xs sm:text-sm font-mono font-bold uppercase tracking-wider text-amber-300">
                      State Infrastructure Stats
                    </h3>
                  </div>
                  <div className="flex items-center gap-2 text-[10px] font-mono">
                    <span className="text-emerald-400">{infraStats.operationalCount} OK</span>
                    {infraStats.damagedCount > 0 && (
                      <span className="text-amber-400">{infraStats.damagedCount} DMG</span>
                    )}
                    {infraStats.destroyedCount > 0 && (
                      <span className="text-red-400">{infraStats.destroyedCount} LOST</span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono text-zinc-400 mb-1">
                      <Zap className="w-3.5 h-3.5 text-yellow-400" />
                      <span>POWER GRID</span>
                    </div>
                    <div className="text-sm font-mono font-bold text-yellow-300">
                      {infraStats.powerGridMw.toLocaleString()} MW
                    </div>
                    <div className="text-[10px] font-mono text-zinc-500 mt-0.5">
                      Load: {infraStats.powerDemandMw.toLocaleString()} MW ({powerPct}%)
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-zinc-800 mt-1.5 overflow-hidden">
                      <div
                        className={`h-full ${powerPct > 90 ? 'bg-red-500' : 'bg-yellow-400'}`}
                        style={{ width: `${powerPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono text-zinc-400 mb-1">
                      <Factory className="w-3.5 h-3.5 text-amber-400" />
                      <span>STEEL OUTPUT</span>
                    </div>
                    <div className="text-sm font-mono font-bold text-amber-300">
                      {infraStats.steelOutputTonsDay.toLocaleString()} t/d
                    </div>
                    <div className="text-[10px] font-mono text-zinc-500 mt-0.5">
                      Mills &amp; Smelters
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono text-zinc-400 mb-1">
                      <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
                      <span>IND. OUTPUT</span>
                    </div>
                    <div className="text-sm font-mono font-bold text-emerald-400">
                      ${(infraStats.industrialOutputPerMin / 1_000_000).toFixed(1)}M/m
                    </div>
                    <div className="text-[10px] font-mono text-zinc-500 mt-0.5">
                      Active Revenue
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono text-zinc-400 mb-1">
                      <Shield className="w-3.5 h-3.5 text-red-400" />
                      <span>AIR DEFENSE</span>
                    </div>
                    <div className="text-sm font-mono font-bold text-red-300">
                      {infraStats.defenseRating} pts
                    </div>
                    <div className="text-[10px] font-mono text-zinc-500 mt-0.5">
                      Hardening Rating
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono text-zinc-400 mb-1">
                      <Truck className="w-3.5 h-3.5 text-cyan-400" />
                      <span>LOGISTICS</span>
                    </div>
                    <div className="text-sm font-mono font-bold text-cyan-300">
                      {infraStats.logisticsIndex}/100
                    </div>
                    <div className="text-[10px] font-mono text-zinc-500 mt-0.5">
                      Rail, Port &amp; Cargo
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono text-zinc-400 mb-1">
                      <MapPin className="w-3.5 h-3.5 text-purple-400" />
                      <span>BUILT SITES</span>
                    </div>
                    <div className="text-sm font-mono font-bold text-purple-300">
                      {infraStats.totalBuildings} Facilities
                    </div>
                    <div className="text-[10px] font-mono text-zinc-500 mt-0.5">
                      {infraStats.byCategory.industrial} Ind • {infraStats.byCategory.military} Mil
                    </div>
                  </div>
                </div>

                {/* Live list of player-built facilities inside this city/state */}
                <div className="pt-2 border-t border-zinc-800/80 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono font-bold uppercase text-zinc-300">
                      Constructed Industries &amp; Facilities Inside State ({cityStructures.length})
                    </span>
                    {!canBuildInSelected && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono text-amber-400">
                        <Lock className="w-3 h-3" /> Occupy city to build
                      </span>
                    )}
                  </div>

                  {cityStructures.length === 0 ? (
                    <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800/80 text-xs font-mono text-zinc-500 flex items-center justify-between gap-2">
                      <span>No player-built industries placed inside this state yet.</span>
                      {canBuildInSelected && (
                        <button
                          onClick={() => {
                            onBuildAtCoord(selectedCity.lat, selectedCity.lng, selectedCity.name);
                            onClose();
                          }}
                          className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-300 text-[10px] font-bold cursor-pointer shrink-0"
                        >
                          + Build Steel Mill
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {cityStructures.map((s) => {
                        const hpPct = Math.round((s.hp / s.maxHp) * 100);
                        const repairCost = Math.max(
                          2000000,
                          Math.round(((s.maxHp - s.hp) / s.maxHp) * 18000000)
                        );
                        return (
                          <div
                            key={s.id}
                            className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-mono font-bold text-zinc-100">
                                  {s.name}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase ${
                                    s.status === 'operational'
                                      ? 'bg-emerald-950 text-emerald-300'
                                      : s.status === 'damaged'
                                      ? 'bg-amber-950 text-amber-300'
                                      : 'bg-red-950 text-red-300'
                                  }`}
                                >
                                  {s.status} ({hpPct}%)
                                </span>
                              </div>
                              <div className="text-[10px] font-mono text-amber-300/90 select-all">
                                {s.dms}
                              </div>
                              <div className="w-40 h-1 rounded-full bg-zinc-800 overflow-hidden">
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

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                onClick={() => {
                                  onFlyToCity(s.lat, s.lng, s.name);
                                  onClose();
                                }}
                                className="px-2 py-1 rounded-lg bg-cyan-950/70 hover:bg-cyan-900 border border-cyan-700/60 text-cyan-300 text-[10px] font-mono font-bold cursor-pointer"
                              >
                                Map
                              </button>
                              {s.hp < s.maxHp && (
                                <button
                                  onClick={() => onRepairStructure(s.id, repairCost)}
                                  className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-mono font-bold flex items-center gap-1 cursor-pointer"
                                >
                                  <Wrench className="w-3 h-3" />
                                  <span>Repair</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="h-full flex items-center justify-center text-xs font-mono text-zinc-500">
              Select a city to view state infrastructure stats.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
