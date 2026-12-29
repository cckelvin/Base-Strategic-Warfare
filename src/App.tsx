/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo, useRef } from 'react';
import * as L from 'leaflet';
import {
  CircleDollarSign,
  Clock,
  Pencil,
  Check,
  Compass,
  Crosshair,
  MapPin,
  Copy,
  Building2,
  Bell,
  Hammer,
  Cpu,
  Layers,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Navigation,
  Radio,
  Flag,
} from 'lucide-react';
import { COUNTRIES, CountryFlag } from './countries';
import { MILITARY_BASES, getAllMilitaryBases, MilitaryBase, updateBaseGarrison, saveConstructedBase, getUnitCategory } from './militaryBases';
import BaseModal from './BaseModal';
import UserInfoModal from './UserInfoModal';
import SplashScreen from './SplashScreen';
import NotificationsModal from './NotificationsModal';
import CitiesModal from './CitiesModal';
import ConstructModal from './ConstructModal';
import { MilitaryModal } from './MilitaryModal';
import DiplomacyModal from './DiplomacyModal';
import GameInitModal from './GameInitModal';
import { INITIAL_NOTIFICATIONS, NotificationCategory, NotificationItem } from './notificationsData';
import { AiCountryAgent, createInitialAiAgents, trainAiStep } from './aiLearningSystem';
import { STRATEGIC_CITIES, StrategicCity } from './citiesData';
import { getAllKnownCities } from './cityMapService';
import {
  PlacedStructure,
  loadPlacedStructures,
  savePlacedStructures,
  damageStructuresAtCoordinate,
  computeMissionStrikeDamage,
  repairStructureInList,
  removeStructureFromList,
  createStructureMapIcon,
} from './structuresStore';
import {
  ActiveMission,
  MissionType,
  MissionSquadUnit,
  createMission,
  getSavedMissions,
  saveActiveMissions,
  haltMission,
  resumeMission,
  abortMission,
  interpolateCoordinates,
  calculateBearingDegrees,
  calculateHaversineDistanceKm,
  calculateGameTravelDurationMs,
  getMissionLineColor,
  formatDurationEta,
} from './missionService';
import {
  DiplomacyState,
  BaseIntegrityRecord,
  loadDiplomacyState,
  saveDiplomacyState,
  loadBaseIntegrityMap,
  saveBaseIntegrityMap,
  getBaseIntegrity,
  damageBasesAtCoordinate,
  computeConditionPercent,
} from './diplomacyStore';
import {
  createTacticalUnitMapIcon,
  createBattleFightIcon,
  createStrikeImpactIcon,
  createDeployedOutpostIcon,
} from './unitMapIcons';
import Map3DOverlay from './Map3DOverlay';
import { PWAInstallButton } from './PWAInstallButton';
import { OfflineIndicator } from './OfflineIndicator';
import { UtcClockBadge } from './UtcClockBadge';
import { ResourceUpdateModal } from './ResourceUpdateModal';
import { checkForResourceUpdates, UpdateCheckResult } from './resourceUpdater';
import { subscribeSwStatus } from './offlineCache';
import {
  NpcWorldState,
  loadNpcWorldState,
  saveNpcWorldState,
  seedInitialNpcFacilities,
  runNpcAutonomousTick,
  makeWarPairKey,
} from './npcWorldEngine';


// Formats coordinates to DMS and Decimal string
function formatCoordinates(lat: number, lng: number) {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  const absLat = Math.abs(lat);
  const absLng = Math.abs(lng);

  const latDeg = Math.floor(absLat);
  const latMin = Math.floor((absLat - latDeg) * 60);
  const latSec = ((absLat - latDeg - latMin / 60) * 3600).toFixed(1);

  const lngDeg = Math.floor(absLng);
  const lngMin = Math.floor((absLng - lngDeg) * 60);
  const lngSec = ((absLng - lngDeg - lngMin / 60) * 3600).toFixed(1);

  const dms = `${latDeg}°${latMin}'${latSec}"${latDir}  ${lngDeg}°${lngMin}'${lngSec}"${lngDir}`;
  const dec = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;

  return { dms, dec };
}

export default function App() {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const [mapInstance, setMapInstance] = useState<L.Map | null>(null);
  const pinMarkerRef = useRef<L.Marker | null>(null);
  const missionsLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const structuresLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const basesLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const defenseLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const interceptLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const citiesLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const npcWorldRef = useRef<NpcWorldState>(loadNpcWorldState());
  const structureHandlesRef = useRef<Map<string, { marker: L.Marker; signature: string }>>(new Map());
  const baseHandlesRef = useRef<Map<string, { marker: L.Marker; signature: string }>>(new Map());
  const aiStrikeTimersRef = useRef<number[]>([]);
  const interceptTimersRef = useRef<number[]>([]);
  const defenseCooldownsRef = useRef<Record<string, number>>({});
  const missionHandlesRef = useRef<
    Map<
      string,
      {
        glowLine?: L.Polyline;
        coreLine?: L.Polyline;
        targetMarker?: L.Marker;
        unitMarker?: L.Marker;
        status: ActiveMission['status'];
        type: ActiveMission['type'];
        isCompleted: boolean;
        condition: number;
        lineColor: string;
      }
    >
  >(new Map());
  const activeMissionsRef = useRef<ActiveMission[]>([]);
  const lastMissionSaveRef = useRef<number>(0);

  // Live placed buildings/industries (Steel Mills, refineries, power plants, etc.)
  const [placedStructures, setPlacedStructures] = useState<PlacedStructure[]>(() =>
    loadPlacedStructures()
  );
  const placedStructuresRef = useRef<PlacedStructure[]>(placedStructures);
  useEffect(() => {
    placedStructuresRef.current = placedStructures;
  }, [placedStructures]);

  // Real-world cities merged from baseline + cached OpenStreetMap lookups
  const [knownCities, setKnownCities] = useState<StrategicCity[]>(() => getAllKnownCities());

  // Cross-modal prefill helpers (Build Here from Cities, Attack from map structure popup)
  const [initialBuildCoord, setInitialBuildCoord] = useState<{
    lat: number;
    lng: number;
    label?: string;
  } | null>(null);
  const [initialBaseTargetCoord, setInitialBaseTargetCoord] = useState<{
    lat: number;
    lng: number;
    name?: string;
  } | null>(null);

  // Active missions moving across the world map with real-world km and speed
  const [activeMissions, setActiveMissions] = useState<ActiveMission[]>(() => getSavedMissions());
  useEffect(() => {
    activeMissionsRef.current = activeMissions;
  }, [activeMissions]);

  // First-time download & delta update checker state
  const [updateCheckResult, setUpdateCheckResult] = useState<UpdateCheckResult | null>(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const hasCodeUpdateRef = useRef(false);
  const updateCheckDismissedRef = useRef(false);

  // Memoize military bases so localStorage isn't parsed twice every render
  const [basesVersion, setBasesVersion] = useState(0);
  const allBases = useMemo(() => getAllMilitaryBases(), [basesVersion]);
  const allBasesRef = useRef<MilitaryBase[]>(allBases);
  useEffect(() => {
    allBasesRef.current = allBases;
  }, [allBases]);

  // Persistent universal base integrity (Strength 1-1000+ & Condition 1-100%)
  const [baseIntegrityMap, setBaseIntegrityMap] = useState<Record<string, BaseIntegrityRecord>>(() =>
    loadBaseIntegrityMap()
  );
  const baseIntegrityRef = useRef<Record<string, BaseIntegrityRecord>>(baseIntegrityMap);
  useEffect(() => {
    baseIntegrityRef.current = baseIntegrityMap;
  }, [baseIntegrityMap]);

  // Selected Base for full-page popup modal
  const [selectedBase, setSelectedBase] = useState<MilitaryBase | null>(null);

  // Global Coming Soon toast notification for unconfigured actions
  const [comingSoonToast, setComingSoonToast] = useState<string | null>(null);

  const showComingSoon = (featureName: string) => {
    setComingSoonToast(`${featureName}: Coming Soon`);
    setTimeout(() => {
      setComingSoonToast(null);
    }, 2800);
  };

  // Selected Country for the circular flag button
  const [selectedCountry, setSelectedCountry] = useState<CountryFlag>(() => {
    const saved = localStorage.getItem('base_warfare_selected_country');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        // fallback
      }
    }
    return COUNTRIES[0];
  });
  const selectedCountryRef = useRef<CountryFlag>(selectedCountry);
  useEffect(() => {
    selectedCountryRef.current = selectedCountry;
  }, [selectedCountry]);

  // Persistent diplomacy state (relations, wars, treaties, trade deals, messages, ceasefires)
  const [diplomacyState, setDiplomacyState] = useState<DiplomacyState>(() =>
    loadDiplomacyState(selectedCountry.code)
  );
  const diplomacyStateRef = useRef<DiplomacyState>(diplomacyState);
  useEffect(() => {
    diplomacyStateRef.current = diplomacyState;
  }, [diplomacyState]);

  const handleUpdateDiplomacy = (next: DiplomacyState) => {
    diplomacyStateRef.current = next;
    saveDiplomacyState(next);
    setDiplomacyState(next);
  };

  // Full-page user info modal when country flag is clicked
  const [isUserInfoOpen, setIsUserInfoOpen] = useState(false);
  const [isCountryPickerOpen, setIsCountryPickerOpen] = useState(false);

  // 5-second heavy graphics splash screen state
  const [showSplash, setShowSplash] = useState(true);

  // Intelligence & notifications state (persisted locally for offline access)
  const [notifications, setNotifications] = useState<NotificationItem[]>(() => {
    try {
      const saved = localStorage.getItem('base_warfare_notifications');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback
    }
    return INITIAL_NOTIFICATIONS;
  });

  const notificationsRef = useRef(notifications);
  useEffect(() => {
    notificationsRef.current = notifications;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(
          'base_warfare_notifications',
          JSON.stringify(notifications.slice(0, 60))
        );
      } catch {
        // ignore quota errors
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [notifications]);
  const [isNotificationsPageOpen, setIsNotificationsPageOpen] = useState(false);
  const [selectedNotificationCategory, setSelectedNotificationCategory] = useState<NotificationCategory | undefined>(undefined);

  // Strategic Cities modal state
  const [isCitiesModalOpen, setIsCitiesModalOpen] = useState(false);

  // User ID and World ID game setup state
  const [userId, setUserId] = useState<string>(() => {
    return localStorage.getItem('base_warfare_user_id') || 'CMD-OVERLORD-01';
  });
  const [worldId, setWorldId] = useState<string>(() => {
    return localStorage.getItem('base_warfare_world_id') || 'WORLD-2026-PRIME';
  });
  const [isGameInitialized, setIsGameInitialized] = useState<boolean>(() => {
    return !!localStorage.getItem('base_warfare_initialized');
  });
  const [isGameInitModalOpen, setIsGameInitModalOpen] = useState<boolean>(false);

  // Full-page Construct (Build) modal state
  const [isConstructOpen, setIsConstructOpen] = useState<boolean>(false);

  // Full-page Military command modal state
  const [isMilitaryOpen, setIsMilitaryOpen] = useState<boolean>(false);

  // Full-page Diplomacy modal state
  const [isDiplomacyOpen, setIsDiplomacyOpen] = useState<boolean>(false);

  // Occupied city IDs state (for cities section restriction)
  const [occupiedCityIds, setOccupiedCityIds] = useState<string[]>(() => {
    const saved = localStorage.getItem('base_warfare_occupied_cities');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {}
    }
    return ['city-cairo'];
  });

  const handleToggleOccupyCity = (cityId: string, cityObj?: StrategicCity) => {
    setOccupiedCityIds((prev) => {
      const isAlreadyOccupied = prev.includes(cityId);
      const updated = isAlreadyOccupied ? prev.filter((id) => id !== cityId) : [...prev, cityId];
      localStorage.setItem('base_warfare_occupied_cities', JSON.stringify(updated));

      const targetCity =
        cityObj ||
        knownCities.find((c) => c.id === cityId) ||
        STRATEGIC_CITIES.find((c) => c.id === cityId);
      const cityName = targetCity ? targetCity.name : cityId;

      if (isAlreadyOccupied) {
        setNotifications((n) => [
          {
            id: `withdraw-${Date.now()}`,
            category: 'military',
            title: 'Garrison Withdrawn',
            summary: `Forces evacuated ${cityName}.`,
            detail: `Strategic forces evacuated ${cityName}. Metropolitan district reverted to sovereign status.`,
            timestamp: new Date().toISOString(),
            timeAgo: 'Just now',
            severity: 'info',
            source: 'JOINT COMMAND',
            isRead: false,
          },
          ...n,
        ]);
      } else {
        setNotifications((n) => [
          {
            id: `occupy-${Date.now()}`,
            category: 'military',
            title: 'Metropolis Annexed & Occupied',
            summary: `Expedition forces seized control of ${cityName}.`,
            detail: `Expedition forces seized control of ${cityName}! Civil administration secured; municipal GDP diverted to national war chest.`,
            timestamp: new Date().toISOString(),
            timeAgo: 'Just now',
            severity: 'critical',
            source: 'EXPEDITION COMMAND',
            isRead: false,
          },
          ...n,
        ]);
      }

      return updated;
    });
  };

  // Occupied military bases state (for base section restriction)
  const [occupiedBaseIds, setOccupiedBaseIds] = useState<string[]>(() => {
    const saved = localStorage.getItem('base_warfare_occupied_bases');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {}
    }
    return [];
  });

  const handleToggleOccupyBase = (baseId: string) => {
    setOccupiedBaseIds((prev) => {
      const isAlreadyOccupied = prev.includes(baseId);
      const updated = isAlreadyOccupied ? prev.filter((id) => id !== baseId) : [...prev, baseId];
      localStorage.setItem('base_warfare_occupied_bases', JSON.stringify(updated));

      const targetBase = MILITARY_BASES.find((b) => b.id === baseId);
      const baseName = targetBase ? targetBase.name : baseId;

      if (isAlreadyOccupied) {
        setNotifications((n) => [
          {
            id: `withdraw-base-${Date.now()}`,
            category: 'military',
            title: 'Territory Garrison Relinquished',
            summary: `Forces withdrew from ${baseName}.`,
            detail: `Strategic forces evacuated ${baseName}. Territory control relinquished to neutral command.`,
            timestamp: new Date().toISOString(),
            timeAgo: 'Just now',
            severity: 'info',
            source: 'THEATER COMMAND',
            isRead: false,
          },
          ...n,
        ]);
      } else {
        setNotifications((n) => [
          {
            id: `occupy-base-${Date.now()}`,
            category: 'military',
            title: 'Territory Seized & Annexed',
            summary: `Expeditionary forces seized ${baseName}!`,
            detail: `Expeditionary forces seized control of ${baseName}! Fortress and defense arrays integrated into national defense grid.`,
            timestamp: new Date().toISOString(),
            timeAgo: 'Just now',
            severity: 'critical',
            source: 'THEATER COMMAND',
            isRead: false,
          },
          ...n,
        ]);
      }

      return updated;
    });
  };

  // Internal Learning AI System State (Controls all foreign nations, persisted offline)
  const [aiAgents, setAiAgents] = useState<Record<string, AiCountryAgent>>(() => {
    try {
      const saved = localStorage.getItem('base_warfare_ai_agents');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
          return parsed;
        }
      }
    } catch {
      // fallback
    }
    return createInitialAiAgents(selectedCountry.code);
  });

  const aiAgentsRef = useRef(aiAgents);
  useEffect(() => {
    aiAgentsRef.current = aiAgents;
  }, [aiAgents]);

  // Persist AI agents periodically and on page hide instead of every tick
  useEffect(() => {
    const flushAiAndState = () => {
      try {
        localStorage.setItem('base_warfare_ai_agents', JSON.stringify(aiAgentsRef.current));
        localStorage.setItem(
          'base_warfare_notifications',
          JSON.stringify(notificationsRef.current.slice(0, 60))
        );
        saveActiveMissions(activeMissionsRef.current);
      } catch {
        // ignore quota errors
      }
    };

    const persistTimer = setInterval(flushAiAndState, 25000);
    window.addEventListener('pagehide', flushAiAndState);
    return () => {
      clearInterval(persistTimer);
      window.removeEventListener('pagehide', flushAiAndState);
    };
  }, []);

  const [lastAiTrainingLog, setLastAiTrainingLog] = useState<string | null>(null);

  // AI Training Loop: Foreign nations adapt economy and warfare (paused when tab is hidden)
  useEffect(() => {
    const interval = setInterval(() => {
      if (document.hidden) return;
      setAiAgents((prevAgents) => {
        const { updatedAgents, trainingLog } = trainAiStep(prevAgents, selectedCountry.code);
        if (trainingLog) {
          setLastAiTrainingLog(trainingLog.message);
          if (Math.random() < 0.25) {
            setNotifications((n) => [
              {
                id: `ai-train-${Date.now()}`,
                category: 'external',
                title: `${trainingLog.country} AI Neural Adaptation`,
                summary: trainingLog.message,
                detail: `${trainingLog.country} neural military engine adapted parameters based on live simulation experience. Target nation has strengthened strategic posture.`,
                timestamp: new Date().toISOString(),
                timeAgo: 'Just now',
                severity: 'alert',
                source: 'AI MATRIX SURVEILLANCE',
                isRead: false,
              },
              ...n.slice(0, 59),
            ]);
          }
        }
        return updatedAgents;
      });
    }, 12000);

    return () => clearInterval(interval);
  }, [selectedCountry.code]);

  // Listen for Service Worker code updates & run first-time/delta resource check
  useEffect(() => {
    const runUpdateCheck = async () => {
      if (updateCheckDismissedRef.current) return;
      const result = await checkForResourceUpdates(hasCodeUpdateRef.current);
      if (result.mode === 'first-install' || result.mode === 'delta-update') {
        setUpdateCheckResult(result);
        setShowUpdateModal(true);
      }
    };

    const unsubSw = subscribeSwStatus((status) => {
      if (status.needRefresh && !hasCodeUpdateRef.current) {
        hasCodeUpdateRef.current = true;
        updateCheckDismissedRef.current = false;
        runUpdateCheck();
      }
    });

    // Check shortly after entering the game so first paint is instant
    const startupTimer = setTimeout(() => {
      if (!showSplash) {
        runUpdateCheck();
      }
    }, 600);

    const handleOnline = () => {
      updateCheckDismissedRef.current = false;
      runUpdateCheck();
    };

    window.addEventListener('online', handleOnline);
    return () => {
      unsubSw();
      clearTimeout(startupTimer);
      window.removeEventListener('online', handleOnline);
    };
  }, [showSplash]);

  const handleInitializeGame = (country: CountryFlag, newUserId: string, newWorldId: string) => {
    setSelectedCountry(country);
    setUserId(newUserId);
    setWorldId(newWorldId);
    setIsGameInitialized(true);
    setIsGameInitModalOpen(false);

    localStorage.setItem('base_warfare_initialized', 'true');
    localStorage.setItem('base_warfare_user_id', newUserId);
    localStorage.setItem('base_warfare_world_id', newWorldId);
    localStorage.setItem('base_warfare_selected_country', JSON.stringify(country));

    // Re-initialize foreign AI learning models & diplomacy relations based on player country
    const agents = createInitialAiAgents(country.code);
    setAiAgents(agents);
    const nextDiplomacy = loadDiplomacyState(country.code);
    handleUpdateDiplomacy(nextDiplomacy);

    setNotifications((prev) => [
      {
        id: `init-${Date.now()}`,
        category: 'nation',
        title: 'Theater Boot Initialized',
        summary: `Commander ${newUserId} deployed in command of ${country.name}.`,
        detail: `Commander ${newUserId} deployed in command of ${country.name} across ${newWorldId}. Internal Neural AI matrix synchronized for ${Object.keys(agents).length} foreign nation states.`,
        timestamp: new Date().toISOString(),
        timeAgo: 'Just now',
        severity: 'info',
        source: 'STRATEGIC HEADQUARTERS',
        isRead: false,
      },
      ...prev,
    ]);
  };

  const handleDeductMoney = (amount: number) => {
    setMoney((prev) => {
      const next = Math.max(0, prev - amount);
      localStorage.setItem('base_warfare_treasury', String(next));
      return next;
    });
  };

  const handleRewardMoney = (amount: number) => {
    setMoney((prev) => {
      const next = prev + Math.max(0, amount);
      localStorage.setItem('base_warfare_treasury', String(next));
      return next;
    });
  };

  const handleAddNotification = (title: string, message: string) => {
    setNotifications((prev) => [
      {
        id: `notif-${Date.now()}`,
        category: 'nation',
        title,
        summary: message,
        detail: message,
        timestamp: new Date().toISOString(),
        timeAgo: 'Just now',
        severity: 'success',
        source: 'MINISTRY OF WORKS',
        isRead: false,
      },
      ...prev,
    ]);
  };

  // Fly map camera to a city coordinate
  const handleFlyToCity = (lat: number, lng: number, _name: string) => {
    if (mapInstanceRef.current) {
      mapInstanceRef.current.flyTo([lat, lng], 6, {
        duration: 1.8,
      });
    }
  };

  // Money state with customizable starting treasury (persisted to prevent resets)
  const [money, setMoney] = useState<number>(() => {
    const saved = localStorage.getItem('base_warfare_treasury');
    return saved ? Number(saved) : 100000000;
  });
  const [isEditingMoney, setIsEditingMoney] = useState<boolean>(false);
  const [tempMoneyInput, setTempMoneyInput] = useState<string>('100000000');

  // Compass Pinpoint Mode & Universal Planetary Coordinates (Permanent, persistent and copyable)
  const [isPinpointActive, setIsPinpointActive] = useState<boolean>(false);
  const [pinnedCoord, setPinnedCoord] = useState<{ lat: number; lng: number } | null>(() => {
    const saved = localStorage.getItem('base_warfare_pinned_coord');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        // fallback
      }
    }
    return null;
  });

  // Copy feedback state
  const [copiedNotification, setCopiedNotification] = useState<string | null>(null);

  // Ref to track pinpoint active mode in map event listener without re-binding
  const isPinpointActiveRef = useRef(isPinpointActive);
  useEffect(() => {
    isPinpointActiveRef.current = isPinpointActive;
    if (isPinpointActive) {
      mapInstanceRef.current?.closePopup();
    }
    if (mapContainerRef.current) {
      if (isPinpointActive) {
        mapContainerRef.current.classList.add('crosshair-cursor');
      } else {
        mapContainerRef.current.classList.remove('crosshair-cursor');
      }
    }
  }, [isPinpointActive]);

  // Save selected country to local storage
  const handleSelectCountry = (country: CountryFlag) => {
    setSelectedCountry(country);
    localStorage.setItem('base_warfare_selected_country', JSON.stringify(country));
    handleUpdateDiplomacy(loadDiplomacyState(country.code));
    setIsCountryPickerOpen(false);
  };

  // Save money changes
  const handleSaveMoney = () => {
    const parsed = Number(tempMoneyInput.replace(/[^0-9.-]+/g, ''));
    if (!isNaN(parsed) && parsed >= 0) {
      setMoney(parsed);
      localStorage.setItem('base_warfare_treasury', String(parsed));
    }
    setIsEditingMoney(false);
  };

  // Helper to copy coordinates with fallback support for all browser/iframe environments
  const handleCopyCoordinate = (textToCopy?: string) => {
    if (!pinnedCoord && !textToCopy) return;
    const targetText =
      textToCopy ||
      (pinnedCoord
        ? `${formatCoordinates(pinnedCoord.lat, pinnedCoord.lng).dms} (${pinnedCoord.lat.toFixed(6)}, ${pinnedCoord.lng.toFixed(6)})`
        : '');

    if (!targetText) return;

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(targetText)
        .then(() => {
          showCopySuccess();
        })
        .catch(() => {
          fallbackCopyText(targetText);
        });
    } else {
      fallbackCopyText(targetText);
    }
  };

  const fallbackCopyText = (text: string) => {
    try {
      const textArea = document.createElement('textarea');
      textArea.value = text;
      textArea.style.position = 'fixed';
      textArea.style.left = '-9999px';
      textArea.style.top = '0';
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
      showCopySuccess();
    } catch (e) {
      console.error('Failed to copy', e);
    }
  };

  const showCopySuccess = () => {
    setCopiedNotification('COORDINATES COPIED');
    setTimeout(() => {
      setCopiedNotification(null);
    }, 2500);
  };

  // Helper to render high-contrast tactical pinpoint marker with permanent coordinates
  const renderMarkerOnMap = (map: L.Map, lat: number, lng: number) => {
    if (pinMarkerRef.current) {
      pinMarkerRef.current.remove();
    }

    const { dms, dec } = formatCoordinates(lat, lng);

    // Custom tactical pulsed crosshair icon
    const customIcon = L.divIcon({
      className: 'custom-pinpoint-icon',
      html: `
        <div class="relative flex items-center justify-center -translate-x-1/2 -translate-y-1/2 cursor-pointer">
          <div class="absolute w-8 h-8 rounded-full border border-amber-400 bg-amber-400/20 animate-pinpoint-pulse"></div>
          <div class="w-3.5 h-3.5 rounded-full bg-amber-400 border-2 border-zinc-950 shadow-lg flex items-center justify-center">
            <div class="w-1 h-1 rounded-full bg-zinc-950"></div>
          </div>
        </div>
      `,
      iconSize: [0, 0],
    });

    const marker = L.marker([lat, lng], { icon: customIcon }).addTo(map);

    // Coordinate popup with direct copy action
    const popupContent = document.createElement('div');
    popupContent.style.fontFamily = 'monospace';
    popupContent.style.fontSize = '11px';
    popupContent.style.lineHeight = '1.4';
    popupContent.style.color = '#18181b';
    popupContent.style.padding = '4px';

    popupContent.innerHTML = `
      <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; gap: 8px;">
        <span style="font-weight: 800; color: #b45309; text-transform: uppercase; letter-spacing: 0.05em;">
          UNIVERSAL PLANET COORDINATE
        </span>
      </div>
      <div style="font-size: 12px; font-weight: 700; color: #09090b; background: #f4f4f5; padding: 4px 6px; border-radius: 4px; border: 1px solid #e4e4e7; margin-bottom: 4px; user-select: all;">
        ${dms}
      </div>
      <div style="color: #52525b; font-size: 11px; margin-bottom: 6px; user-select: all;">
        DEC: <strong>${dec}</strong>
      </div>
      <button id="popup-copy-btn" style="width: 100%; display: flex; align-items: center; justify-content: center; gap: 4px; background: #27272a; color: #f4f4f5; border: none; padding: 5px 8px; border-radius: 4px; font-weight: 600; cursor: pointer; font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em;">
        📋 Copy Coordinate
      </button>
      <div style="color: #71717a; font-size: 9px; margin-top: 4px; text-align: center; border-top: 1px dashed #d4d4d8; padding-top: 3px;">
        PERMANENT PLANETARY RECORD
      </div>
    `;

    const copyBtn = popupContent.querySelector('#popup-copy-btn');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        handleCopyCoordinate(`${dms} (${dec})`);
      });
    }

    marker
      .bindPopup(popupContent, {
        closeButton: true,
        autoClose: false,
        closeOnClick: false,
        maxWidth: 280,
      })
      .openPopup();

    pinMarkerRef.current = marker;
  };

  const pinCoordinateAt = (lat: number, lng: number) => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const normalizedLat = Number(lat.toFixed(6));
    const normalizedLng = Number(lng.toFixed(6));
    const newCoord = { lat: normalizedLat, lng: normalizedLng };
    setPinnedCoord(newCoord);
    localStorage.setItem('base_warfare_pinned_coord', JSON.stringify(newCoord));
    renderMarkerOnMap(map, normalizedLat, normalizedLng);
  };

  const pinCoordinateAtRef = useRef(pinCoordinateAt);
  useEffect(() => {
    pinCoordinateAtRef.current = pinCoordinateAt;
  });

  // Transparent hitbox + crisp country flag & condition bar floating over the real 3D Militarybase.glb model
  const createMilitaryBaseIcon = (
    base: MilitaryBase,
    integrity: { condition: number; strength: number; maxStrength: number }
  ) => {
    const barColor =
      integrity.condition >= 70
        ? '#10b981'
        : integrity.condition >= 35
        ? '#f59e0b'
        : '#ef4444';
    return L.divIcon({
      className: 'military-base-marker-icon',
      iconSize: [30, 32],
      iconAnchor: [15, 16],
      html: `
        <div class="relative w-[30px] h-[32px] flex flex-col items-center justify-between cursor-pointer military-base-pin" title="${base.name} (${base.countryName}) — ${integrity.condition}% • ${integrity.strength}/${integrity.maxStrength} STR">
          <div class="self-end -mt-1 -mr-1 w-3.5 h-2 rounded-[2px] border border-black overflow-hidden shadow">
            <img src="${base.flagUrl}" loading="lazy" decoding="async" class="w-full h-full object-cover" alt="" />
          </div>
          <div style="width:22px;height:2.5px;background:rgba(9,9,11,0.9);border:0.5px solid #09090b;border-radius:2px;overflow:hidden;margin-bottom:1px;">
            <div style="width:${integrity.condition}%;height:100%;background:${barColor};"></div>
          </div>
        </div>
      `,
    });
  };

  // Initialize live satellite world map once with reliable standard caching and persistent position
  useEffect(() => {
    if (!mapContainerRef.current) return;
    if (mapInstanceRef.current) return;

    // Load saved map viewport if available to avoid reloading position
    const savedCenter = localStorage.getItem('base_warfare_map_center');
    const savedZoom = localStorage.getItem('base_warfare_map_zoom');

    const initialCenter: [number, number] = savedCenter ? JSON.parse(savedCenter) : [25, 10];
    const initialZoom = savedZoom ? Number(savedZoom) : 3;

    // Initialize Leaflet map instance centered globally (maxZoom restricted to 10 so users cannot zoom into actual live buildings)
    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
      zoom: initialZoom,
      minZoom: 2,
      maxZoom: 10, // Restricts zoom so high-res ground buildings are not visible
      worldCopyJump: true,
      zoomControl: false,
    });

    // Save map position on move to cache user's current strategic view
    map.on('moveend', () => {
      const center = map.getCenter();
      localStorage.setItem(
        'base_warfare_map_center',
        JSON.stringify([Number(center.lat.toFixed(5)), Number(center.lng.toFixed(5))])
      );
      localStorage.setItem('base_warfare_map_zoom', String(map.getZoom()));
    });

    // High-resolution Esri World Imagery (satellite view)
    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        attribution:
          '&copy; <a href="https://www.esri.com/" target="_blank" rel="noreferrer">Esri</a> World Imagery',
        maxZoom: 10,
        noWrap: false,
        keepBuffer: 2,
        updateWhenIdle: true,
        updateWhenZooming: false,
      }
    ).addTo(map);

    // Country borders and place names overlay
    L.tileLayer(
      'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: '',
        maxZoom: 10,
        opacity: 0.9,
        keepBuffer: 2,
        updateWhenIdle: true,
        updateWhenZooming: false,
      }
    ).addTo(map);

    // If there is an existing pinned universal coordinate, render the permanent marker
    if (pinnedCoord) {
      renderMarkerOnMap(map, pinnedCoord.lat, pinnedCoord.lng);
    }

    // Single stable click handler for map
    map.on('click', (e: L.LeafletMouseEvent) => {
      if (!isPinpointActiveRef.current) return;
      pinCoordinateAtRef.current(e.latlng.lat, e.latlng.lng);
    });

    mapInstanceRef.current = map;
    setMapInstance(map);

    // Handle container resize
    const handleResize = () => {
      map.invalidateSize();
    };

    window.addEventListener('resize', handleResize);
    const resizeTimeout = setTimeout(() => {
      map.invalidateSize();
    }, 300);

    // Sync zoom-gated CSS classes so military units only show when zoomed in closely (zoom >= 6)
    const syncZoomClasses = () => {
      const el = mapContainerRef.current;
      if (!el) return;
      const z = map.getZoom();
      el.classList.toggle('zoom-units-hidden', z < 6);
      el.classList.toggle('zoom-units-visible', z >= 6);
      el.classList.toggle('zoom-bases-hidden', z < 4);
      el.classList.toggle('zoom-cities-hidden', z < 5);
    };
    syncZoomClasses();
    map.on('zoomend', syncZoomClasses);

    // Layer group for real cities & all 50 US states pins on the map
    const citiesLayer = L.layerGroup().addTo(map);
    citiesLayerGroupRef.current = citiesLayer;

    // Layer group for military facility radar domes (SAM, Drone Hive, ICBM, Orbital)
    const defenseLayer = L.layerGroup().addTo(map);
    defenseLayerGroupRef.current = defenseLayer;

    // Layer group for short-lived interceptor laser lines & blast flashes
    const interceptLayer = L.layerGroup().addTo(map);
    interceptLayerGroupRef.current = interceptLayer;

    // Layer group for military bases (reactively updated when integrity changes / bases destroyed)
    const basesLayer = L.layerGroup().addTo(map);
    basesLayerGroupRef.current = basesLayer;

    // Layer group for tactical active missions (units, polylines, impacts)
    const missionsLayer = L.layerGroup().addTo(map);
    missionsLayerGroupRef.current = missionsLayer;

    // Layer group for live constructed industries & buildings
    const structuresLayer = L.layerGroup().addTo(map);
    structuresLayerGroupRef.current = structuresLayer;

    return () => {
      window.removeEventListener('resize', handleResize);
      clearTimeout(resizeTimeout);
      aiStrikeTimersRef.current.forEach((id) => window.clearTimeout(id));
      aiStrikeTimersRef.current = [];
      interceptTimersRef.current.forEach((id) => window.clearTimeout(id));
      interceptTimersRef.current = [];
      missionHandlesRef.current.clear();
      structureHandlesRef.current.clear();
      baseHandlesRef.current.clear();
      map.remove();
      mapInstanceRef.current = null;
      setMapInstance(null);
      defenseLayerGroupRef.current = null;
      interceptLayerGroupRef.current = null;
      basesLayerGroupRef.current = null;
      missionsLayerGroupRef.current = null;
      structuresLayerGroupRef.current = null;
    };
  }, []);

  // =========================================================================
  // REACTIVE COUNTRY AI INTELLIGENCE: Counter-strikes, treaties & war loop
  // =========================================================================
  const launchAiCounterStrike = (countryCode: string, reason: string) => {
    const code = countryCode.toUpperCase();
    const playerCode = selectedCountryRef.current.code.toUpperCase();
    if (code === playerCode) return;

    const dip = diplomacyStateRef.current;
    if (!dip.wars[code]) return;
    if ((dip.ceasefireUntil[code] || 0) > Date.now()) return;

    // Find surviving base belonging to this foreign nation
    const countryBases = allBasesRef.current.filter(
      (b) =>
        b.countryCode.toUpperCase() === code &&
        !getBaseIntegrity(b, baseIntegrityRef.current).destroyed
    );
    if (countryBases.length === 0) return;

    const launchBase = countryBases[Math.floor(Math.random() * countryBases.length)];

    // Select a realistic counter-strike package from available base units
    const usable = launchBase.units.filter((u) => u.count > 0);
    if (usable.length === 0) return;

    const byCatPriority = (cat: string) => {
      if (cat === 'missile') return 0;
      if (cat === 'air') return 1;
      if (cat === 'armor') return 2;
      if (cat === 'naval') return 3;
      return 4;
    };

    const sorted = [...usable].sort(
      (a, b) => byCatPriority(getUnitCategory(a)) - byCatPriority(getUnitCategory(b))
    );
    const picked = sorted.slice(0, Math.min(2, sorted.length));
    const units: MissionSquadUnit[] = picked.map((u) => {
      const cat = getUnitCategory(u);
      const maxSend = cat === 'missile' ? 2 : cat === 'air' ? 2 : 3;
      return {
        unitId: u.id,
        name: u.name,
        category: cat,
        count: Math.max(1, Math.min(u.count, maxSend)),
      };
    });
    const primaryCategory = units[0].category;

    // Pick a valid player target: placed building, surviving player base, or open player unit
    const playerStructures = placedStructuresRef.current.filter(
      (s) => s.ownerCountryCode.toUpperCase() === playerCode
    );
    const playerBases = allBasesRef.current.filter(
      (b) =>
        b.countryCode.toUpperCase() === playerCode &&
        !getBaseIntegrity(b, baseIntegrityRef.current).destroyed
    );
    const playerOpenUnits = activeMissionsRef.current.filter(
      (m) =>
        m.countryCode.toUpperCase() === playerCode &&
        !m.isAiMission &&
        (m.status === 'active' || m.status === 'halted' || m.status === 'fighting')
    );

    const candidates: { lat: number; lng: number; name: string }[] = [];
    playerStructures.forEach((s) =>
      candidates.push({ lat: s.lat, lng: s.lng, name: `${s.name}` })
    );
    playerBases.forEach((b) =>
      candidates.push({ lat: b.lat, lng: b.lng, name: `${b.name}` })
    );
    playerOpenUnits.forEach((m) =>
      candidates.push({ lat: m.currentLat, lng: m.currentLng, name: `Deployed Unit (${m.baseName})` })
    );
    if (candidates.length === 0) return;

    const target = candidates[Math.floor(Math.random() * candidates.length)];
    const aiMission = createMission({
      type: 'strike',
      baseId: launchBase.id,
      baseName: launchBase.name,
      countryCode: launchBase.countryCode,
      units,
      primaryCategory,
      startLat: launchBase.lat,
      startLng: launchBase.lng,
      targetLat: target.lat,
      targetLng: target.lng,
      targetName: target.name,
      isAiMission: true,
    });

    const nextMissions = [...activeMissionsRef.current, aiMission];
    activeMissionsRef.current = nextMissions;
    saveActiveMissions(nextMissions);
    setActiveMissions(nextMissions);

    const countryName =
      COUNTRIES.find((c) => c.code.toUpperCase() === code)?.name || launchBase.countryName;
    setNotifications((n) => [
      {
        id: `ai-strike-${Date.now()}-${code}`,
        category: 'military',
        title: `INCOMING ${countryName.toUpperCase()} COUNTER-STRIKE`,
        summary: `${launchBase.name} launched ${units.reduce((s, u) => s + u.count, 0)} unit(s) targeting ${target.name}.`,
        detail: `${reason}. Impact velocity: ${aiMission.cruisingSpeedKmH} km/h over ${Math.round(aiMission.totalDistanceKm).toLocaleString()} km.`,
        timestamp: new Date().toISOString(),
        timeAgo: 'Just now',
        severity: 'critical',
        source: 'AIR DEFENSE RADAR',
        isRead: false,
      },
      ...n.slice(0, 59),
    ]);
  };

  const launchAiCounterStrikeRef = useRef(launchAiCounterStrike);
  useEffect(() => {
    launchAiCounterStrikeRef.current = launchAiCounterStrike;
  });

  const scheduleAiRetaliation = (countryCode: string, reason: string, delayMs = 3500) => {
    const timer = window.setTimeout(() => {
      aiStrikeTimersRef.current = aiStrikeTimersRef.current.filter((id) => id !== timer);
      launchAiCounterStrikeRef.current(countryCode, reason);
    }, delayMs);
    aiStrikeTimersRef.current.push(timer);
  };

  // Periodic AI warfare loop: warring nations launch coordinated strikes from surviving bases
  useEffect(() => {
    if (showSplash) return;
    const interval = setInterval(() => {
      if (document.hidden) return;
      const dip = diplomacyStateRef.current;
      const now = Date.now();
      const warringCodes = Object.entries(dip.wars)
        .filter(([code, active]) => active && (dip.ceasefireUntil[code] || 0) <= now)
        .map(([code]) => code);
      if (warringCodes.length === 0) return;

      const activeAiCount = activeMissionsRef.current.filter(
        (m) => m.isAiMission && m.status !== 'completed'
      ).length;
      if (activeAiCount >= 2) return;

      const chosen = warringCodes[Math.floor(Math.random() * warringCodes.length)];
      launchAiCounterStrikeRef.current(chosen, 'Ongoing wartime offensive from foreign command');
    }, 25000);

    return () => clearInterval(interval);
  }, [showSplash]);

  // Seed initial real-world facilities (industries, SAM domes, offshore sea platforms) for NPC nations once
  useEffect(() => {
    if (npcWorldRef.current.seeded) return;
    const seededStructs = seedInitialNpcFacilities(
      selectedCountryRef.current.code,
      allBasesRef.current,
      placedStructuresRef.current
    );
    if (seededStructs.length > 0) {
      setPlacedStructures((prev) => {
        const next = [...prev, ...seededStructs];
        savePlacedStructures(next);
        return next;
      });
    }
    npcWorldRef.current = { ...npcWorldRef.current, seeded: true };
    saveNpcWorldState(npcWorldRef.current);
  }, [selectedCountry.code]);

  // Autonomous NPC World Engine loop: NPCs build facilities, offshore rigs, new 3D bases, reinforce units & fight NPC-vs-NPC wars
  useEffect(() => {
    if (showSplash) return;
    const interval = setInterval(() => {
      if (document.hidden) return;
      const result = runNpcAutonomousTick({
        playerCountryCode: selectedCountryRef.current.code,
        npcState: npcWorldRef.current,
        allBases: allBasesRef.current,
        baseIntegrityMap: baseIntegrityRef.current,
        placedStructures: placedStructuresRef.current,
        activeMissions: activeMissionsRef.current,
        cities: knownCities,
        diplomacyState: diplomacyStateRef.current,
      });

      npcWorldRef.current = result.nextNpcState;
      saveNpcWorldState(result.nextNpcState);

      if (result.newStructure) {
        setPlacedStructures((prev) => {
          const next = [...prev, result.newStructure!];
          savePlacedStructures(next);
          return next;
        });
      }
      if (result.basesModified || result.newBase) {
        setBasesVersion((v) => v + 1);
      }
      if (result.newMission) {
        const updatedMissions = [...activeMissionsRef.current, result.newMission];
        activeMissionsRef.current = updatedMissions;
        saveActiveMissions(updatedMissions);
        setActiveMissions(updatedMissions);
      }
      if (result.notification) {
        setNotifications((n) => [
          {
            id: `npc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            category: 'military',
            title: result.notification!.title,
            summary: result.notification!.summary,
            detail: result.notification!.detail,
            timestamp: new Date().toISOString(),
            timeAgo: 'Just now',
            severity: result.notification!.severity,
            source: 'GLOBAL INTELLIGENCE',
            isRead: false,
          },
          ...n.slice(0, 59),
        ]);
      }
    }, 20000);

    return () => clearInterval(interval);
  }, [showSplash, knownCities]);

  // Trade contract revenue payout tick (every 30s pays 50% of active peaceful trade profit/min)
  useEffect(() => {
    if (showSplash) return;
    const interval = setInterval(() => {
      if (document.hidden) return;
      const dip = diplomacyStateRef.current;
      let totalHalfMin = 0;
      Object.entries(dip.tradeDeals).forEach(([code, deals]) => {
        if (dip.wars[code]) return;
        for (const d of deals) {
          totalHalfMin += d.profitPerMin * 0.5;
        }
      });
      if (totalHalfMin > 0) {
        handleRewardMoney(Math.round(totalHalfMin));
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [showSplash]);

  // =========================================================================
  // MISSION OPERATIONS HANDLERS: Launch, Halt, Resume, Abort
  // =========================================================================
  const handleLaunchMission = (missionData: {
    type: MissionType;
    baseId: string;
    baseName: string;
    countryCode: string;
    units: MissionSquadUnit[];
    primaryCategory: 'missile' | 'air' | 'armor' | 'infantry' | 'air-defense' | 'naval';
    startLat: number;
    startLng: number;
    targetLat: number;
    targetLng: number;
    targetName?: string;
    isAiMission?: boolean;
  }) => {
    const newMission = createMission(missionData);
    setActiveMissions((prev) => {
      const updated = [...prev, newMission];
      saveActiveMissions(updated);
      return updated;
    });

    const isStrike = missionData.type === 'strike';
    const launchStyle = getMissionLineColor(newMission, selectedCountryRef.current.code, diplomacyStateRef.current);
    setNotifications((n) => [
      {
        id: `launch-${Date.now()}`,
        category: 'military',
        title: isStrike ? 'STRIKE SORTIE LAUNCHED' : 'CONVOY DEPLOYED',
        summary: `${missionData.units.reduce((s, u) => s + u.count, 0)} units en-route to [${missionData.targetLat.toFixed(2)}, ${missionData.targetLng.toFixed(2)}] — ETA ${formatDurationEta(newMission.durationMs)}.`,
        detail: `Vector: ${launchStyle.label} (${isStrike ? 'BLUE STRIKE LINE' : 'WHITE FRIENDLY LINE'}). Speed: ${newMission.cruisingSpeedKmH} km/h (5x real-time). Strength: ${newMission.strength ?? 0}/${newMission.maxStrength ?? 0} (100%).`,
        timestamp: new Date().toISOString(),
        timeAgo: 'Just now',
        severity: isStrike ? 'critical' : 'info',
        source: 'FLEET OPERATIONS',
        isRead: false,
      },
      ...n,
    ]);

    // If player attacks a foreign nation's structure, base, or city, trigger diplomatic war & AI retaliation
    if (isStrike && !missionData.isAiMission) {
      const playerCode = selectedCountryRef.current.code.toUpperCase();
      let provokedCode: string | null = null;

      const hitStruct = placedStructuresRef.current.find(
        (s) =>
          s.ownerCountryCode.toUpperCase() !== playerCode &&
          calculateHaversineDistanceKm(missionData.targetLat, missionData.targetLng, s.lat, s.lng) <= 35
      );
      if (hitStruct) {
        provokedCode = hitStruct.ownerCountryCode.toUpperCase();
      }

      if (!provokedCode) {
        let bestBaseDist = 250;
        for (const b of allBasesRef.current) {
          if (b.countryCode.toUpperCase() === playerCode) continue;
          if (getBaseIntegrity(b, baseIntegrityRef.current).destroyed) continue;
          const d = calculateHaversineDistanceKm(missionData.targetLat, missionData.targetLng, b.lat, b.lng);
          if (d <= bestBaseDist) {
            bestBaseDist = d;
            provokedCode = b.countryCode.toUpperCase();
          }
        }
      }

      if (provokedCode && provokedCode !== playerCode) {
        const currentDip = diplomacyStateRef.current;
        const alreadyAtWar = Boolean(currentDip.wars[provokedCode]);
        const prevRel = currentDip.relations[provokedCode] ?? 50;
        const nextRel = Math.max(0, prevRel - 20);
        const nextTreaties = { ...currentDip.treaties };
        delete nextTreaties[provokedCode];
        const nextCeasefires = { ...currentDip.ceasefireUntil };
        delete nextCeasefires[provokedCode];

        const nextDip: DiplomacyState = {
          ...currentDip,
          relations: { ...currentDip.relations, [provokedCode]: nextRel },
          wars: { ...currentDip.wars, [provokedCode]: true },
          treaties: nextTreaties,
          ceasefireUntil: nextCeasefires,
        };
        handleUpdateDiplomacy(nextDip);

        const targetCountryName =
          COUNTRIES.find((c) => c.code.toUpperCase() === provokedCode)?.name || provokedCode;

        if (!alreadyAtWar) {
          setNotifications((n) => [
            {
              id: `dip-war-${Date.now()}-${provokedCode}`,
              category: 'external',
              title: `WAR DECLARED — ${targetCountryName.toUpperCase()}`,
              summary: `Your strike provoked ${targetCountryName}. Any treaty is void and relations fell to ${nextRel}%.`,
              detail: `${targetCountryName} High Command has scrambled its military bases to launch a retaliatory counter-strike.`,
              timestamp: new Date().toISOString(),
              timeAgo: 'Just now',
              severity: 'critical',
              source: 'DIPLOMACY DESK',
              isRead: false,
            },
            ...n.slice(0, 59),
          ]);
        }
        scheduleAiRetaliation(
          provokedCode,
          `Retaliating against strike near ${missionData.targetName || 'sovereign territory'}`,
          4000
        );
      }
    }
  };

  const handleHaltMission = (missionId: string) => {
    const updated = haltMission(missionId);
    setActiveMissions(updated);
    setNotifications((n) => [
      {
        id: `halt-${Date.now()}`,
        category: 'military',
        title: 'MISSION HALTED',
        summary: 'Unit movement halted on map. Position frozen at current planetary coordinates.',
        detail: 'En-route vector halted. Ready for resume or abort order.',
        timestamp: new Date().toISOString(),
        timeAgo: 'Just now',
        severity: 'info',
        source: 'FLEET DISPATCH',
        isRead: false,
      },
      ...n,
    ]);
  };

  const handleResumeMission = (missionId: string) => {
    const updated = resumeMission(missionId);
    setActiveMissions(updated);
    setNotifications((n) => [
      {
        id: `resume-${Date.now()}`,
        category: 'military',
        title: 'MISSION RESUMED',
        summary: 'Unit resumed flight / transit vector toward destination coordinates.',
        detail: 'Cruising speed re-engaged.',
        timestamp: new Date().toISOString(),
        timeAgo: 'Just now',
        severity: 'info',
        source: 'FLEET DISPATCH',
        isRead: false,
      },
      ...n,
    ]);
  };

  const handleAbortMission = (missionId: string) => {
    const missionToAbort = activeMissionsRef.current.find((m) => m.id === missionId);
    const updated = abortMission(missionId);
    setActiveMissions(updated);

    if (missionToAbort) {
      const latestBases = getAllMilitaryBases();
      const homeBase = latestBases.find((b) => b.id === missionToAbort.baseId);
      if (homeBase) {
        const restoredUnits = homeBase.units.map((u) => {
          const sent = missionToAbort.units.find((mu) => mu.unitId === u.id);
          return sent ? { ...u, count: u.count + sent.count } : u;
        });
        updateBaseGarrison(homeBase.id, restoredUnits);
        setBasesVersion((v) => v + 1);
      }
    }

    setNotifications((n) => [
      {
        id: `abort-${Date.now()}`,
        category: 'military',
        title: 'MISSION ABORTED',
        summary: 'Troops recalled. Forces returning to base garrison.',
        detail: 'Transit aborted.',
        timestamp: new Date().toISOString(),
        timeAgo: 'Just now',
        severity: 'info',
        source: 'FLEET DISPATCH',
        isRead: false,
      },
      ...n,
    ]);
  };

  // Live gradual unit movement update loop:
  // - Only runs when there is at least one active mission (0% CPU when idle!)
  // - Moves Leaflet markers in-place via setLatLng & transform without rebuilding DOM or clearing layers!
  // - Throttles React HUD state sync to ~2Hz and localStorage writes to ~0.5Hz to eliminate lag.
  const hasActiveMovingMission = activeMissions.some(
    (m) => m.status === 'active' || m.status === 'fighting' || m.status === 'returning'
  );
  useEffect(() => {
    if (!hasActiveMovingMission) return;

    const FIGHT_DURATION_MS = 10_000;
    let rafTicks = 0;
    const interval = setInterval(() => {
      if (document.hidden) return;
      rafTicks++;

      const current = activeMissionsRef.current;
      if (!current || current.length === 0) return;

      const now = Date.now();
      let anyStatusChanged = false;
      let anyMoved = false;
      const unitDamagePending: Record<string, number> = {};

      const next = current.map((m) => {
        // 1) FIGHTING PHASE (~10s live battle animation at target before returning non-troop units)
        if (m.status === 'fighting') {
          anyMoved = true;
          const fightStart = m.fightStartTime ?? now;
          const fightDur = m.fightDurationMs ?? FIGHT_DURATION_MS;
          const fightElapsed = now - fightStart;
          const remainingSec = Math.max(0, Math.ceil((fightDur - fightElapsed) / 1000));

          const handle = missionHandlesRef.current.get(m.id);
          const timerEl = handle?.targetMarker?.getElement()?.querySelector('.fight-timer') as HTMLElement | null;
          if (timerEl) {
            timerEl.textContent = `${remainingSec}s`;
          }

          if (fightElapsed >= fightDur) {
            anyStatusChanged = true;
            const returningUnits =
              m.returningUnits ?? m.units.filter((u) => u.category !== 'infantry');

            if (returningUnits.length > 0) {
              const returnHeading = calculateBearingDegrees(
                m.targetLat,
                m.targetLng,
                m.startLat,
                m.startLng
              );
              const primaryReturnCat = returningUnits[0].category;
              const returnDurationMs = calculateGameTravelDurationMs(
                m.totalDistanceKm,
                primaryReturnCat,
                m.cruisingSpeedKmH
              );
              const returningCount = returningUnits.reduce((s, u) => s + u.count, 0);
              const troopsLeft = m.units
                .filter((u) => u.category === 'infantry')
                .reduce((s, u) => s + u.count, 0);

              setNotifications((n) => [
                {
                  id: `rtb-${Date.now()}-${m.id.slice(-4)}`,
                  category: 'military',
                  title: 'UNITS RETURNING TO BASE',
                  summary: `${returningCount} unit(s) disengaging from battle and returning to ${m.baseName}.`,
                  detail:
                    troopsLeft > 0
                      ? `${returningUnits.map((u) => `${u.count}x ${u.name}`).join(', ')} returning to base. ${troopsLeft}x ground troops did not return.`
                      : `${returningUnits.map((u) => `${u.count}x ${u.name}`).join(', ')} returning to base.`,
                  timestamp: new Date().toISOString(),
                  timeAgo: 'Just now',
                  severity: 'info',
                  source: 'STRIKE COMMAND',
                  isRead: false,
                },
                ...n.slice(0, 59),
              ]);

              return {
                ...m,
                status: 'returning' as const,
                primaryCategory: primaryReturnCat,
                returningUnits,
                returnStartTime: now,
                returnDurationMs,
                progress: 0,
                currentLat: m.targetLat,
                currentLng: m.targetLng,
                headingDeg: returnHeading,
              };
            }

            // Only infantry/troops were sent — they do not return to base
            setNotifications((n) => [
              {
                id: `fight-done-${Date.now()}-${m.id.slice(-4)}`,
                category: 'military',
                title: 'BATTLE CONCLUDED',
                summary: `Ground troops completed engagement at ${m.targetName || 'target sector'}.`,
                detail: 'Infantry forces remain committed in the combat sector and do not return to base.',
                timestamp: new Date().toISOString(),
                timeAgo: 'Just now',
                severity: 'info',
                source: 'STRIKE COMMAND',
                isRead: false,
              },
              ...n.slice(0, 59),
            ]);

            return {
              ...m,
              status: 'completed' as const,
              progress: 1.0,
              currentLat: m.targetLat,
              currentLng: m.targetLng,
            };
          }

          return {
            ...m,
            progress: Math.min(1, fightElapsed / fightDur),
          };
        }

        // 2) RETURNING PHASE (every unit apart from troops flies/drives back to home base)
        if (m.status === 'returning') {
          anyMoved = true;
          const retStart = m.returnStartTime ?? now;
          const retDur = m.returnDurationMs ?? Math.max(8000, Math.round(m.durationMs * 0.75));
          const retProgress = Math.min(1.0, (now - retStart) / retDur);

          const nextCoord = interpolateCoordinates(
            m.targetLat,
            m.targetLng,
            m.startLat,
            m.startLng,
            retProgress
          );
          const headingDeg = calculateBearingDegrees(
            m.currentLat,
            m.currentLng,
            m.startLat,
            m.startLng
          );

          const handle = missionHandlesRef.current.get(m.id);
          if (handle?.unitMarker) {
            handle.unitMarker.setLatLng([nextCoord.lat, nextCoord.lng]);
            const el = handle.unitMarker.getElement();
            const rotator = el?.querySelector('.unit-rotator') as HTMLElement | null;
            if (rotator) {
              rotator.style.transform = `rotate(${headingDeg}deg)`;
            }
          }

          if (retProgress >= 1.0) {
            anyStatusChanged = true;
            const returningUnits =
              m.returningUnits ?? m.units.filter((u) => u.category !== 'infantry');

            if (!m.isAiMission && !m.unitsRestored && returningUnits.length > 0) {
              const latestBases = getAllMilitaryBases();
              const homeBase = latestBases.find((b) => b.id === m.baseId);
              if (homeBase) {
                const restoredUnits = homeBase.units.map((u) => {
                  const back = returningUnits.find((ru) => ru.unitId === u.id);
                  return back ? { ...u, count: u.count + back.count } : u;
                });
                updateBaseGarrison(homeBase.id, restoredUnits);
                setBasesVersion((v) => v + 1);
              }

              setNotifications((n) => [
                {
                  id: `returned-${Date.now()}-${m.id.slice(-4)}`,
                  category: 'military',
                  title: 'SQUADRON RETURNED HOME',
                  summary: `${returningUnits.reduce((s, u) => s + u.count, 0)} unit(s) safely back at ${m.baseName}.`,
                  detail: `Restored to base garrison: ${returningUnits
                    .map((u) => `${u.count}x ${u.name}`)
                    .join(', ')}.`,
                  timestamp: new Date().toISOString(),
                  timeAgo: 'Just now',
                  severity: 'info',
                  source: 'BASE COMMAND',
                  isRead: false,
                },
                ...n.slice(0, 59),
              ]);
            }

            return {
              ...m,
              status: 'completed' as const,
              progress: 1.0,
              currentLat: m.startLat,
              currentLng: m.startLng,
              unitsRestored: true,
            };
          }

          return {
            ...m,
            progress: retProgress,
            currentLat: nextCoord.lat,
            currentLng: nextCoord.lng,
            headingDeg,
          };
        }

        // 3) ACTIVE OUTBOUND PHASE
        if (m.status !== 'active') return m;

        anyMoved = true;
        const currentElapsed = (now - m.startTime) + m.elapsedMs;
        const progress = Math.min(1.0, currentElapsed / m.durationMs);

        const nextCoord = interpolateCoordinates(
          m.startLat,
          m.startLng,
          m.targetLat,
          m.targetLng,
          progress
        );
        const headingDeg = calculateBearingDegrees(
          m.currentLat,
          m.currentLng,
          m.targetLat,
          m.targetLng
        );

        // Update Leaflet marker position & rotation directly in DOM (zero React re-render, zero SVG rebuild!)
        const handle = missionHandlesRef.current.get(m.id);
        if (handle?.unitMarker) {
          handle.unitMarker.setLatLng([nextCoord.lat, nextCoord.lng]);
          const el = handle.unitMarker.getElement();
          const rotator = el?.querySelector('.unit-rotator') as HTMLElement | null;
          if (rotator) {
            rotator.style.transform = `rotate(${headingDeg}deg)`;
          }
        }

        if (progress >= 1.0) {
          anyStatusChanged = true;
          const isStrike = m.type === 'strike';

          let strikeDetailText = isStrike
            ? `Payload delivered against target ${m.targetName || 'sector'}.`
            : `${m.units.reduce((s, u) => s + u.count, 0)} units deployed to ${m.targetName || 'sector'}.`;

          if (isStrike) {
            const dmg = computeMissionStrikeDamage(m.units);
            const hitSummaries: string[] = [];

            // A) Damage placed buildings/infrastructure (disappears at 0 strength)
            if (placedStructuresRef.current.length > 0) {
              const result = damageStructuresAtCoordinate(
                placedStructuresRef.current,
                m.targetLat,
                m.targetLng,
                dmg,
                28
              );

              if (result.hits.length > 0) {
                placedStructuresRef.current = result.updated;
                savePlacedStructures(result.updated);
                setPlacedStructures(result.updated);

                for (const h of result.hits) {
                  const condPct = computeConditionPercent(h.structure.hp, h.structure.maxHp);
                  hitSummaries.push(
                    h.becameDestroyed
                      ? `${h.structure.name} DESTROYED & REMOVED`
                      : `${h.structure.name} -${h.damageDealt} STR (${condPct}%, ${h.structure.hp}/${h.structure.maxHp})`
                  );
                }
              }
            }

            // B) Damage enemy military bases (disappears from map at 0 strength)
            const baseHitResult = damageBasesAtCoordinate(
              allBasesRef.current,
              baseIntegrityRef.current,
              m.targetLat,
              m.targetLng,
              dmg,
              m.countryCode,
              35
            );
            if (baseHitResult.hits.length > 0) {
              baseIntegrityRef.current = baseHitResult.updatedMap;
              saveBaseIntegrityMap(baseHitResult.updatedMap);
              setBaseIntegrityMap(baseHitResult.updatedMap);

              const destroyedIds = new Set(
                baseHitResult.hits.filter((h) => h.destroyed).map((h) => h.base.id)
              );
              if (destroyedIds.size > 0) {
                setSelectedBase((cur) => (cur && destroyedIds.has(cur.id) ? null : cur));
              }

              for (const h of baseHitResult.hits) {
                hitSummaries.push(
                  h.destroyed
                    ? `${h.base.name} DESTROYED & REMOVED`
                    : `${h.base.name} -${h.damageDealt} STR (${h.condition}%, ${h.strength}/${h.maxStrength})`
                );
              }
            }

            // C) Damage enemy open military units near impact (removed at 0 strength)
            for (const other of current) {
              if (other.id === m.id) continue;
              if (other.countryCode.toUpperCase() === m.countryCode.toUpperCase()) continue;
              if (
                other.status !== 'active' &&
                other.status !== 'halted' &&
                other.status !== 'fighting'
              ) {
                continue;
              }
              const dist = calculateHaversineDistanceKm(
                m.targetLat,
                m.targetLng,
                other.currentLat,
                other.currentLng
              );
              if (dist <= 35) {
                unitDamagePending[other.id] = (unitDamagePending[other.id] || 0) + dmg;
                const curStr = other.strength ?? other.maxStrength ?? 500;
                const maxStr = other.maxStrength ?? 500;
                const remStr = Math.max(0, curStr - dmg);
                const cond = computeConditionPercent(remStr, maxStr);
                hitSummaries.push(
                  remStr <= 0
                    ? `Enemy Unit (${other.baseName}) DESTROYED`
                    : `Enemy Unit -${dmg} STR (${cond}%, ${remStr}/${maxStr})`
                );
              }
            }

            if (hitSummaries.length > 0) {
              strikeDetailText = `Direct strike damage: ${hitSummaries.join('; ')}.`;
            }
          }

          if (isStrike) {
            const returningUnits = m.units.filter((u) => u.category !== 'infantry');
            setNotifications((n) => [
              {
                id: `fight-${Date.now()}-${m.id.slice(-4)}`,
                category: 'military',
                title: 'BATTLE ENGAGED (10s)',
                summary: `${m.targetName || 'Target sector'}: combat underway. ${strikeDetailText}`,
                detail:
                  returningUnits.length > 0
                    ? `After ~10s of combat, ${returningUnits
                        .reduce((s, u) => s + u.count, 0)} non-troop unit(s) will return to ${m.baseName}.`
                    : 'Ground troops engaged in sector.',
                timestamp: new Date().toISOString(),
                timeAgo: 'Just now',
                severity: 'critical',
                source: 'STRIKE COMMAND',
                isRead: false,
              },
              ...n.slice(0, 59),
            ]);

            return {
              ...m,
              progress: 0,
              currentLat: m.targetLat,
              currentLng: m.targetLng,
              status: 'fighting' as const,
              fightStartTime: now,
              fightDurationMs: FIGHT_DURATION_MS,
              returningUnits,
            };
          }

          setNotifications((n) => [
            {
              id: `deployed-${Date.now()}`,
              category: 'military',
              title: 'EXPEDITIONARY GARRISON DEPLOYED',
              summary: `Convoy established outpost at [${m.targetLat.toFixed(2)}, ${m.targetLng.toFixed(2)}].`,
              detail: strikeDetailText,
              timestamp: new Date().toISOString(),
              timeAgo: 'Just now',
              severity: 'info',
              source: 'EXPEDITIONARY COMMAND',
              isRead: false,
            },
            ...n.slice(0, 59),
          ]);

          return {
            ...m,
            progress: 1.0,
            currentLat: m.targetLat,
            currentLng: m.targetLng,
            status: 'completed' as const,
          };
        }

        return {
          ...m,
          progress,
          currentLat: nextCoord.lat,
          currentLng: nextCoord.lng,
          headingDeg,
        };
      });

      if (!anyMoved) return;

      // Apply pending splash damage to open enemy military units & remove destroyed ones (0 STR)
      const finalMissions =
        Object.keys(unitDamagePending).length === 0
          ? next
          : next
              .map((m) => {
                const dmgTaken = unitDamagePending[m.id];
                if (!dmgTaken) return m;
                const maxStr = m.maxStrength ?? 500;
                const curStr = m.strength ?? maxStr;
                const nextStr = Math.max(0, curStr - dmgTaken);
                if (nextStr <= 0) return null;
                return {
                  ...m,
                  strength: nextStr,
                  maxStrength: maxStr,
                  condition: computeConditionPercent(nextStr, maxStr),
                };
              })
              .filter((m): m is ActiveMission => m !== null);

      activeMissionsRef.current = finalMissions;

      // Only persist to localStorage on status change or every ~2s (not every frame!)
      if (anyStatusChanged || now - lastMissionSaveRef.current > 2000) {
        saveActiveMissions(finalMissions);
        lastMissionSaveRef.current = now;
      }

      // Sync React state for HUD progress bars at ~2Hz or immediately on completion
      if (anyStatusChanged || rafTicks % 4 === 0) {
        setActiveMissions(finalMissions);
      }
    }, 125);

    return () => clearInterval(interval);
  }, [hasActiveMovingMission]);

  // Reconcile surviving military bases on map (bases hitting 0 strength disappear from map)
  useEffect(() => {
    const layer = basesLayerGroupRef.current;
    if (!layer || !mapInstanceRef.current) return;

    const handles = baseHandlesRef.current;
    const survivingBases = allBases.filter(
      (b) => !getBaseIntegrity(b, baseIntegrityMap).destroyed
    );
    const validIds = new Set(survivingBases.map((b) => b.id));

    for (const [id, handle] of handles.entries()) {
      if (!validIds.has(id)) {
        layer.removeLayer(handle.marker);
        handles.delete(id);
      }
    }

    survivingBases.forEach((base) => {
      const integrity = getBaseIntegrity(base, baseIntegrityMap);
      const signature = `${integrity.strength}-${integrity.maxStrength}-${base.lat}-${base.lng}`;
      const existing = handles.get(base.id);
      if (existing && existing.signature === signature) return;

      if (existing) {
        layer.removeLayer(existing.marker);
      }

      const baseMarker = L.marker([base.lat, base.lng], {
        icon: createMilitaryBaseIcon(base, integrity),
        zIndexOffset: 500,
      }).addTo(layer);

      baseMarker.on('click', (e: L.LeafletMouseEvent) => {
        if (isPinpointActiveRef.current) {
          L.DomEvent.stopPropagation(e);
          pinCoordinateAtRef.current(e.latlng.lat, e.latlng.lng);
          return;
        }
        setSelectedBase(base);
      });

      handles.set(base.id, { marker: baseMarker, signature });
    });
  }, [allBases, baseIntegrityMap]);

  // Render all real cities & all 50 US states directly on the Leaflet map
  useEffect(() => {
    const layer = citiesLayerGroupRef.current;
    if (!layer || !mapInstanceRef.current) return;
    layer.clearLayers();

    const playerCode = selectedCountry.code.toUpperCase();
    knownCities.forEach((city) => {
      const isPlayerCity = city.countryCode.toUpperCase() === playerCode;
      const isOccupied = occupiedCityIds.includes(city.id);
      const dotColor = isPlayerCity ? '#38bdf8' : isOccupied ? '#f59e0b' : '#cbd5e1';
      const labelColor = isPlayerCity ? '#bae6fd' : isOccupied ? '#fde68a' : '#e4e4e7';
      const shortName = city.name.split(' (')[0];

      const cityMarker = L.marker([city.lat, city.lng], {
        icon: L.divIcon({
          className: 'real-city-marker-icon',
          iconSize: [12, 12],
          iconAnchor: [6, 6],
          html: `
            <div style="position:relative;display:flex;align-items:center;cursor:pointer;" title="${city.name} — ${city.country}">
              <span style="width:6px;height:6px;border-radius:9999px;background:${dotColor};border:1px solid #09090b;display:block;flex-shrink:0;box-shadow:0 0 4px rgba(0,0,0,0.85);"></span>
              <span class="real-city-marker-label" style="margin-left:3px;font-family:monospace;font-size:9px;font-weight:700;color:${labelColor};white-space:nowrap;text-shadow:0 1px 3px #000,0 0 2px #000;">${shortName}</span>
            </div>
          `,
        }),
        zIndexOffset: 200,
      }).addTo(layer);

      cityMarker.on('click', (e: L.LeafletMouseEvent) => {
        if (isPinpointActiveRef.current) {
          L.DomEvent.stopPropagation(e);
          pinCoordinateAtRef.current(e.latlng.lat, e.latlng.lng);
          return;
        }
        setIsCitiesModalOpen(true);
      });
    });
  }, [knownCities, selectedCountry.code, occupiedCityIds, mapInstance]);

  // Reconcile live constructed industries/buildings on the Leaflet satellite map
  useEffect(() => {
    const layer = structuresLayerGroupRef.current;
    if (!layer || !mapInstanceRef.current) return;

    const handles = structureHandlesRef.current;
    const validIds = new Set(placedStructures.map((s) => s.id));

    for (const [id, handle] of handles.entries()) {
      if (!validIds.has(id)) {
        layer.removeLayer(handle.marker);
        handles.delete(id);
      }
    }

    placedStructures.forEach((s) => {
      const signature = `${s.hp}-${s.maxHp}-${s.status}-${s.lat}-${s.lng}`;
      const existing = handles.get(s.id);
      if (existing && existing.signature === signature) return;

      if (existing) {
        layer.removeLayer(existing.marker);
      }

      const marker = L.marker([s.lat, s.lng], {
        icon: createStructureMapIcon(s),
        zIndexOffset: 620,
      }).addTo(layer);

      const hpPct = computeConditionPercent(s.hp, s.maxHp);
      const statusColor =
        s.status === 'operational'
          ? '#10b981'
          : s.status === 'damaged'
          ? '#f59e0b'
          : '#ef4444';

      const popupEl = document.createElement('div');
      popupEl.style.fontFamily = 'monospace';
      popupEl.style.fontSize = '11px';
      popupEl.style.color = '#18181b';
      popupEl.style.minWidth = '220px';
      popupEl.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;">
          <strong style="font-size:12px;color:#09090b;">${s.name}</strong>
          <span style="font-size:9px;font-weight:800;text-transform:uppercase;color:${statusColor};">${s.status}</span>
        </div>
        <div style="font-size:10px;color:#52525b;margin-bottom:4px;">
          ${s.ownerCountryName}${s.cityName ? ` • ${s.cityName}` : ''}
        </div>
        <div style="font-size:10px;color:#0f172a;background:#f4f4f5;padding:4px 6px;border-radius:4px;border:1px solid #e4e4e7;margin-bottom:5px;user-select:all;">
          ${s.dms}
        </div>
        <div style="font-size:10px;color:#3f3f46;margin-bottom:4px;">
          Condition: <strong>${hpPct}%</strong> • Strength: <strong>${s.hp}/${s.maxHp}</strong>
        </div>
        <div style="width:100%;height:5px;background:#e4e4e7;border-radius:3px;overflow:hidden;margin-bottom:6px;">
          <div style="width:${hpPct}%;height:100%;background:${statusColor};"></div>
        </div>
        <div style="font-size:10px;color:#52525b;margin-bottom:6px;">
          ${s.productionLabel}
        </div>
        <div style="display:flex;gap:4px;">
          <button data-action="copy" style="flex:1;padding:4px 6px;border:none;border-radius:4px;background:#27272a;color:#fff;font-size:10px;font-weight:700;cursor:pointer;">Copy Coord</button>
          <button data-action="attack" style="flex:1;padding:4px 6px;border:none;border-radius:4px;background:#dc2626;color:#fff;font-size:10px;font-weight:700;cursor:pointer;">Attack</button>
          ${
            s.hp < s.maxHp
              ? `<button data-action="repair" style="padding:4px 6px;border:none;border-radius:4px;background:#059669;color:#fff;font-size:10px;font-weight:700;cursor:pointer;">Repair</button>`
              : ''
          }
        </div>
      `;

      popupEl.querySelector('[data-action="copy"]')?.addEventListener('click', () => {
        handleCopyCoordinate(s.dms);
      });
      popupEl.querySelector('[data-action="attack"]')?.addEventListener('click', () => {
        const playerBase = allBases.find(
          (b) => b.countryCode.toUpperCase() === selectedCountry.code.toUpperCase()
        );
        setInitialBaseTargetCoord({ lat: s.lat, lng: s.lng, name: s.name });
        if (playerBase) setSelectedBase(playerBase);
      });
      popupEl.querySelector('[data-action="repair"]')?.addEventListener('click', () => {
        const repairCost = Math.max(2000000, Math.round(((s.maxHp - s.hp) / s.maxHp) * 18000000));
        setPlacedStructures((prev) => {
          const next = repairStructureInList(prev, s.id);
          savePlacedStructures(next);
          return next;
        });
        handleDeductMoney(repairCost);
        handleAddNotification('Facility Repaired', `${s.name} restored to 100% condition.`);
      });

      // Open popup manually on click ONLY when pinpoint mode is OFF so pinpoint drops anywhere cleanly
      marker.on('click', (e: L.LeafletMouseEvent) => {
        if (isPinpointActiveRef.current) {
          L.DomEvent.stopPropagation(e);
          marker.closePopup();
          mapInstanceRef.current?.closePopup();
          pinCoordinateAtRef.current(e.latlng.lat, e.latlng.lng);
          return;
        }
        if (!marker.getPopup()) {
          marker.bindPopup(popupEl, { maxWidth: 270 });
        }
        marker.openPopup();
      });

      handles.set(s.id, { marker, signature });
    });
  }, [placedStructures, allBases, selectedCountry.code]);

  // Zero-rebuild Leaflet mission layer reconciliation:
  // Only creates/removes/replaces layers when missions are added, removed, or change status.
  useEffect(() => {
    const layer = missionsLayerGroupRef.current;
    if (!layer || !mapInstanceRef.current) return;

    const handles = missionHandlesRef.current;
    const activeIds = new Set(activeMissions.map((m) => m.id));

    // Remove deleted/aborted mission layers
    for (const [id, handle] of handles.entries()) {
      if (!activeIds.has(id)) {
        if (handle.glowLine) layer.removeLayer(handle.glowLine);
        if (handle.coreLine) layer.removeLayer(handle.coreLine);
        if (handle.targetMarker) layer.removeLayer(handle.targetMarker);
        if (handle.unitMarker) layer.removeLayer(handle.unitMarker);
        handles.delete(id);
      }
    }

    // Create or update changed missions without destroying existing markers
    activeMissions.forEach((m) => {
      const isStrike = m.type === 'strike';
      const isCompleted = m.status === 'completed';
      const lineStyle = getMissionLineColor(m, selectedCountry.code, diplomacyState);
      const existing = handles.get(m.id);
      const currentCond = m.condition ?? 100;

      // Completed strikes: STOP the attack line and explosive effect completely!
      if (isCompleted && isStrike) {
        if (existing) {
          if (existing.glowLine) layer.removeLayer(existing.glowLine);
          if (existing.coreLine) layer.removeLayer(existing.coreLine);
          if (existing.targetMarker) layer.removeLayer(existing.targetMarker);
          if (existing.unitMarker) layer.removeLayer(existing.unitMarker);
          handles.delete(m.id);
        }
        return;
      }

      if (
        existing &&
        existing.status === m.status &&
        existing.type === m.type &&
        existing.isCompleted === isCompleted &&
        existing.condition === currentCond &&
        existing.lineColor === lineStyle.color
      ) {
        // Keep marker synced gently without recreating DOM nodes
        if (existing.unitMarker) {
          existing.unitMarker.setLatLng([m.currentLat, m.currentLng]);
          const el = existing.unitMarker.getElement();
          const rotator = el?.querySelector('.unit-rotator') as HTMLElement | null;
          if (rotator) {
            rotator.style.transform = `rotate(${m.headingDeg}deg)`;
          }
        }
        return;
      }

      // Status, completion, condition, or diplomatic color changed: rebuild just this mission
      if (existing) {
        if (existing.glowLine) layer.removeLayer(existing.glowLine);
        if (existing.coreLine) layer.removeLayer(existing.coreLine);
        if (existing.targetMarker) layer.removeLayer(existing.targetMarker);
        if (existing.unitMarker) layer.removeLayer(existing.unitMarker);
      }

      const isReturning = m.status === 'returning';
      const isFighting = m.status === 'fighting';

      let glowLine: L.Polyline | undefined;
      let coreLine: L.Polyline | undefined;
      let targetMarker: L.Marker | undefined;
      let unitMarker: L.Marker | undefined;

      // Draw movement vector line only while active, halted, fighting, or returning
      if (!isCompleted) {
        const lineStart: [number, number] = isReturning
          ? [m.targetLat, m.targetLng]
          : [m.startLat, m.startLng];
        const lineEnd: [number, number] = isReturning
          ? [m.startLat, m.startLng]
          : [m.targetLat, m.targetLng];

        glowLine = L.polyline([lineStart, lineEnd], {
          color: lineStyle.glow,
          weight: isStrike && !isReturning ? 10 : 7,
          opacity: isReturning ? 0.32 : 0.55,
          lineCap: 'round',
        }).addTo(layer);

        coreLine = L.polyline([lineStart, lineEnd], {
          color: lineStyle.color,
          weight: isStrike && !isReturning ? 4.5 : 3.5,
          opacity: isReturning ? 0.88 : 1.0,
          dashArray: isReturning ? '6, 8' : isStrike ? '10, 6' : '8, 8',
          lineCap: 'round',
        }).addTo(layer);
      }

      if (isFighting) {
        const fightDur = m.fightDurationMs ?? 10_000;
        const remainingSec = Math.max(
          0,
          Math.ceil((fightDur - (Date.now() - (m.fightStartTime ?? Date.now()))) / 1000)
        );
        const unitCount = m.units.reduce((s, u) => s + u.count, 0);
        targetMarker = L.marker([m.targetLat, m.targetLng], {
          icon: createBattleFightIcon(remainingSec, unitCount),
          zIndexOffset: 1300,
        }).addTo(layer);
      } else if (isCompleted) {
        // Only non-strike deploy missions keep a quiet outpost pin (no lingering line/explosion)
        targetMarker = L.marker([m.targetLat, m.targetLng], {
          icon: createDeployedOutpostIcon(m.units[0]?.name || 'Garrison'),
          zIndexOffset: 800,
        }).addTo(layer);
      } else {
        const targetHtml = `
          <div class="relative w-7 h-7 flex items-center justify-center pointer-events-none">
            <div class="w-4 h-4 rounded-full border-2 opacity-85" style="border-color:${lineStyle.color};"></div>
            <div class="w-2 h-2 rounded-full" style="background:${lineStyle.color};"></div>
          </div>
        `;
        const markerLat = isReturning ? m.startLat : m.targetLat;
        const markerLng = isReturning ? m.startLng : m.targetLng;
        targetMarker = L.marker([markerLat, markerLng], {
          icon: L.divIcon({
            html: targetHtml,
            className: 'target-pin-icon',
            iconSize: [28, 28],
            iconAnchor: [14, 14],
          }),
          zIndexOffset: 700,
        }).addTo(layer);

        unitMarker = L.marker([m.currentLat, m.currentLng], {
          icon: createTacticalUnitMapIcon(m, lineStyle, true),
          zIndexOffset: 1100,
        }).addTo(layer);

        unitMarker.on('click', (e: L.LeafletMouseEvent) => {
          if (isPinpointActiveRef.current) {
            L.DomEvent.stopPropagation(e);
            pinCoordinateAtRef.current(e.latlng.lat, e.latlng.lng);
            return;
          }
          if (m.status === 'active') {
            handleHaltMission(m.id);
          } else if (m.status === 'halted') {
            handleResumeMission(m.id);
          }
        });
      }

      handles.set(m.id, {
        glowLine,
        coreLine,
        targetMarker,
        unitMarker,
        status: m.status,
        type: m.type,
        isCompleted,
        condition: currentCond,
        lineColor: lineStyle.color,
      });
    });
  }, [activeMissions, diplomacyState, selectedCountry.code]);

  // Draw radar coverage domes for active military facilities built in Construct
  useEffect(() => {
    const layer = defenseLayerGroupRef.current;
    if (!layer || !mapInstanceRef.current) return;
    layer.clearLayers();

    placedStructures.forEach((s) => {
      if (s.status === 'destroyed' || s.hp <= 0) return;

      let radiusKm = 0;
      let color = '#38bdf8';
      let label = '';

      if (s.blueprintId === 'mil-sam-battery') {
        radiusKm = 500;
        color = '#38bdf8';
        label = 'SAM 500km Radar Dome';
      } else if (s.blueprintId === 'mil-drone-hive') {
        radiusKm = 350;
        color = '#f59e0b';
        label = 'Drone Hive 350km Interdiction';
      } else if (s.blueprintId === 'mil-ballistic-silo') {
        radiusKm = 120;
        color = '#ef4444';
        label = 'ICBM Auto-Counter Silo';
      } else if (s.blueprintId === 'spe-orbital-silo') {
        radiusKm = 600;
        color = '#a855f7';
        label = 'Orbital Defense Array';
      }

      if (radiusKm > 0) {
        L.circle([s.lat, s.lng], {
          radius: radiusKm * 1000,
          color,
          weight: 1.25,
          opacity: 0.45,
          dashArray: '6, 8',
          fillColor: color,
          fillOpacity: 0.06,
          interactive: false,
        })
          .bindTooltip(label, { sticky: false })
          .addTo(layer);
      }
    });
  }, [placedStructures]);

  // Active combat loop for constructed military facilities (SAM interceptors, Drone swarms, Orbital beams, ICBM retaliation)
  useEffect(() => {
    if (showSplash) return;

    const showInterceptEffect = (
      fromLat: number,
      fromLng: number,
      toLat: number,
      toLng: number,
      color: string,
      destroyed: boolean
    ) => {
      const iLayer = interceptLayerGroupRef.current;
      if (!iLayer) return;

      const beam = L.polyline(
        [
          [fromLat, fromLng],
          [toLat, toLng],
        ],
        {
          color,
          weight: 2.5,
          opacity: 0.95,
          dashArray: '4, 4',
          interactive: false,
        }
      ).addTo(iLayer);

      const blast = destroyed
        ? L.marker([toLat, toLng], {
            icon: createStrikeImpactIcon(),
            zIndexOffset: 1350,
            interactive: false,
          }).addTo(iLayer)
        : undefined;

      const clearTimer = window.setTimeout(() => {
        interceptTimersRef.current = interceptTimersRef.current.filter((id) => id !== clearTimer);
        iLayer.removeLayer(beam);
        if (blast) iLayer.removeLayer(blast);
      }, destroyed ? 2400 : 1200);
      interceptTimersRef.current.push(clearTimer);
    };

    const interval = setInterval(() => {
      if (document.hidden) return;
      const now = Date.now();
      const structs = placedStructuresRef.current;
      const missions = activeMissionsRef.current;
      if (structs.length === 0) return;

      const dip = diplomacyStateRef.current;
      const playerCode = selectedCountryRef.current.code.toUpperCase();
      const dmgMap: Record<string, number> = {};
      let didUpdate = false;

      for (const s of structs) {
        if (s.status === 'destroyed' || s.hp <= 0) continue;
        const ownerCode = s.ownerCountryCode.toUpperCase();
        const lastFired = defenseCooldownsRef.current[s.id] || 0;

        // 1) Patriot SAM Air-Defense Battery: intercepts passing hostile air & missile objects in 500 km radar
        if (s.blueprintId === 'mil-sam-battery' && now - lastFired >= 7000) {
          const target = missions.find((m) => {
            if (m.status !== 'active' && m.status !== 'halted' && m.status !== 'fighting') return false;
            const mCode = m.countryCode.toUpperCase();
            if (mCode === ownerCode) return false;
            const isHostile =
              ownerCode === playerCode
                ? Boolean(dip.wars[mCode])
                : mCode === playerCode
                ? Boolean(dip.wars[ownerCode])
                : Boolean(npcWorldRef.current.npcWars[makeWarPairKey(ownerCode, mCode)]);
            if (!isHostile) return false;
            if (m.primaryCategory !== 'air' && m.primaryCategory !== 'missile') return false;
            return calculateHaversineDistanceKm(s.lat, s.lng, m.currentLat, m.currentLng) <= 500;
          });

          if (target) {
            defenseCooldownsRef.current[s.id] = now;
            const dmg = 165 + Math.round(Math.random() * 60);
            dmgMap[target.id] = (dmgMap[target.id] || 0) + dmg;
            const curStr = target.strength ?? target.maxStrength ?? 500;
            const remStr = Math.max(0, curStr - dmgMap[target.id]);
            const destroyed = remStr <= 0;
            didUpdate = true;

            showInterceptEffect(s.lat, s.lng, target.currentLat, target.currentLng, '#38bdf8', destroyed);
            setNotifications((n) => [
              {
                id: `sam-${now}-${s.id.slice(-4)}`,
                category: 'military',
                title: destroyed ? 'SAM INTERCEPT — TARGET DESTROYED' : 'SAM INTERCEPTOR FIRED',
                summary: `${s.name} engaged ${target.countryCode} ${target.primaryCategory.toUpperCase()} inside 500km radar (-${dmg} STR).`,
                detail: destroyed
                  ? `Hostile ${target.primaryCategory} neutralized mid-flight before impact.`
                  : `Target remaining strength: ${remStr}/${target.maxStrength ?? 500} (${computeConditionPercent(remStr, target.maxStrength ?? 500)}%).`,
                timestamp: new Date().toISOString(),
                timeAgo: 'Just now',
                severity: destroyed ? 'success' : 'info',
                source: 'AIR DEFENSE NETWORK',
                isRead: false,
              },
              ...n.slice(0, 59),
            ]);
          }
        }

        // 2) Autonomous Drone Swarm Hive: intercepts ANY hostile unit within 350 km
        if (s.blueprintId === 'mil-drone-hive' && now - lastFired >= 9000) {
          const target = missions.find((m) => {
            if (m.status !== 'active' && m.status !== 'halted' && m.status !== 'fighting') return false;
            const mCode = m.countryCode.toUpperCase();
            if (mCode === ownerCode) return false;
            const isHostile =
              ownerCode === playerCode
                ? Boolean(dip.wars[mCode])
                : mCode === playerCode
                ? Boolean(dip.wars[ownerCode])
                : Boolean(npcWorldRef.current.npcWars[makeWarPairKey(ownerCode, mCode)]);
            if (!isHostile) return false;
            return calculateHaversineDistanceKm(s.lat, s.lng, m.currentLat, m.currentLng) <= 350;
          });

          if (target) {
            defenseCooldownsRef.current[s.id] = now;
            const dmg = 110 + Math.round(Math.random() * 50);
            dmgMap[target.id] = (dmgMap[target.id] || 0) + dmg;
            const curStr = target.strength ?? target.maxStrength ?? 500;
            const remStr = Math.max(0, curStr - dmgMap[target.id]);
            const destroyed = remStr <= 0;
            didUpdate = true;

            showInterceptEffect(s.lat, s.lng, target.currentLat, target.currentLng, '#f59e0b', destroyed);
            setNotifications((n) => [
              {
                id: `drone-${now}-${s.id.slice(-4)}`,
                category: 'military',
                title: destroyed ? 'DRONE SWARM KILL' : 'DRONE SWARM INTERDICTION',
                summary: `${s.name} struck hostile ${target.primaryCategory.toUpperCase()} within 350km (-${dmg} STR).`,
                detail: destroyed
                  ? `Hostile unit destroyed by loitering munitions.`
                  : `Target remaining strength: ${remStr}/${target.maxStrength ?? 500}.`,
                timestamp: new Date().toISOString(),
                timeAgo: 'Just now',
                severity: destroyed ? 'success' : 'info',
                source: 'DRONE COMMAND',
                isRead: false,
              },
              ...n.slice(0, 59),
            ]);
          }
        }

        // 3) Orbital Defense & Strike Array: engages any hostile unit within 600 km
        if (s.blueprintId === 'spe-orbital-silo' && now - lastFired >= 12000) {
          const target = missions.find((m) => {
            if (m.status !== 'active' && m.status !== 'halted' && m.status !== 'fighting') return false;
            const mCode = m.countryCode.toUpperCase();
            if (mCode === ownerCode) return false;
            const isHostile =
              ownerCode === playerCode
                ? Boolean(dip.wars[mCode])
                : mCode === playerCode
                ? Boolean(dip.wars[ownerCode])
                : Boolean(npcWorldRef.current.npcWars[makeWarPairKey(ownerCode, mCode)]);
            if (!isHostile) return false;
            return calculateHaversineDistanceKm(s.lat, s.lng, m.currentLat, m.currentLng) <= 600;
          });

          if (target) {
            defenseCooldownsRef.current[s.id] = now;
            const dmg = 210 + Math.round(Math.random() * 80);
            dmgMap[target.id] = (dmgMap[target.id] || 0) + dmg;
            const curStr = target.strength ?? target.maxStrength ?? 500;
            const remStr = Math.max(0, curStr - dmgMap[target.id]);
            const destroyed = remStr <= 0;
            didUpdate = true;

            showInterceptEffect(s.lat, s.lng, target.currentLat, target.currentLng, '#a855f7', destroyed);
            setNotifications((n) => [
              {
                id: `orb-${now}-${s.id.slice(-4)}`,
                category: 'military',
                title: destroyed ? 'ORBITAL BEAM — TARGET NEUTRALIZED' : 'ORBITAL INTERCEPT BEAM',
                summary: `${s.name} fired orbital counter-measure (-${dmg} STR).`,
                detail: destroyed
                  ? `Hostile sortie vaporized by kinetic array.`
                  : `Target remaining strength: ${remStr}/${target.maxStrength ?? 500}.`,
                timestamp: new Date().toISOString(),
                timeAgo: 'Just now',
                severity: destroyed ? 'success' : 'info',
                source: 'ORBITAL DEFENSE',
                isRead: false,
              },
              ...n.slice(0, 59),
            ]);
          }
        }

        // 4) Hardened ICBM Deterrence Silo: auto-launches hypersonic counter-strike against warring enemies
        if (s.blueprintId === 'mil-ballistic-silo' && ownerCode === playerCode && now - lastFired >= 45000) {
          const incomingEnemy = missions.find(
            (m) =>
              m.countryCode.toUpperCase() !== playerCode &&
              dip.wars[m.countryCode.toUpperCase()] &&
              m.type === 'strike' &&
              m.status === 'active'
          );
          if (incomingEnemy) {
            const enemyCode = incomingEnemy.countryCode.toUpperCase();
            const enemyBase = allBasesRef.current.find(
              (b) =>
                b.countryCode.toUpperCase() === enemyCode &&
                !getBaseIntegrity(b, baseIntegrityRef.current).destroyed
            );
            if (enemyBase) {
              defenseCooldownsRef.current[s.id] = now;
              const counterMission = createMission({
                type: 'strike',
                baseId: s.id,
                baseName: s.name,
                countryCode: playerCode,
                units: [{ unitId: 'silo-icbm', name: 'Hypersonic ICBM', category: 'missile', count: 2 }],
                primaryCategory: 'missile',
                startLat: s.lat,
                startLng: s.lng,
                targetLat: enemyBase.lat,
                targetLng: enemyBase.lng,
                targetName: enemyBase.name,
              });
              const updated = [...activeMissionsRef.current, counterMission];
              activeMissionsRef.current = updated;
              saveActiveMissions(updated);
              setActiveMissions(updated);

              setNotifications((n) => [
                {
                  id: `icbm-auto-${now}-${s.id.slice(-4)}`,
                  category: 'military',
                  title: 'AUTO ICBM COUNTER-STRIKE LAUNCHED',
                  summary: `${s.name} retaliated against ${enemyBase.name} (${enemyCode}).`,
                  detail: `Hypersonic missile ETA ${formatDurationEta(counterMission.durationMs)} at 5x real-time speed.`,
                  timestamp: new Date().toISOString(),
                  timeAgo: 'Just now',
                  severity: 'critical',
                  source: 'DETERRENCE SILO',
                  isRead: false,
                },
                ...n.slice(0, 59),
              ]);
            }
          }
        }
      }

      if (didUpdate) {
        const nextMissions = activeMissionsRef.current
          .map((m) => {
            const dmg = dmgMap[m.id];
            if (!dmg) return m;
            const maxStr = m.maxStrength ?? 500;
            const curStr = m.strength ?? maxStr;
            const nextStr = Math.max(0, curStr - dmg);
            if (nextStr <= 0) return null;
            return {
              ...m,
              strength: nextStr,
              maxStrength: maxStr,
              condition: computeConditionPercent(nextStr, maxStr),
            };
          })
          .filter((m): m is ActiveMission => m !== null);
        activeMissionsRef.current = nextMissions;
        saveActiveMissions(nextMissions);
        setActiveMissions(nextMissions);
      }
    }, 1500);

    return () => clearInterval(interval);
  }, [showSplash]);

  const formattedMoney = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(money);

  return (
    <main
      id="game-viewport"
      className="relative w-screen h-screen overflow-hidden bg-zinc-950 font-sans select-none"
    >
      {/* World Map Live Satellite View of Each Country (Main Background) - Stable fixed className */}
      <div
        id="satellite-world-map"
        ref={mapContainerRef}
        className="absolute inset-0 w-full h-full z-0 cursor-grab active:cursor-grabbing"
      />
      {/* Shared transparent Three.js 3D WebGL overlay rendering real .glb models above polylines & below hitboxes/popups */}
      <Map3DOverlay
        map={mapInstance}
        bases={allBases}
        baseIntegrityMap={baseIntegrityMap}
        activeMissions={activeMissions}
        missionsRef={activeMissionsRef}
        diplomacyState={diplomacyState}
        playerCountryCode={selectedCountry.code}
      />

      {/* TOP LEFT CLUSTER: Flag + Money on top row; Floating Notification Bell Button directly below Flag */}
      <div
        id="top-left-status-cluster"
        className="fixed top-2 left-2 sm:top-3.5 sm:left-3.5 z-50 flex flex-col items-start gap-2 sm:gap-2.5"
      >
        {/* Row 1: Circular Flag Button + Compact Money Tab */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Circular Button with Country Flag on it (Clicking opens Full-Page User Info Modal) */}
          <div className="relative">
            <button
              id="country-flag-btn"
              onClick={() => setIsUserInfoOpen(true)}
              title={`Commander Profile: ${selectedCountry.name} (Click to open Commander Terminal)`}
              aria-label={`Nation Flag: ${selectedCountry.name}`}
              className="flex items-center justify-center w-7 h-7 sm:w-10 sm:h-10 rounded-full bg-zinc-900/90 hover:bg-zinc-800 border-2 border-zinc-700/80 hover:border-red-500 shadow-2xl backdrop-blur-md overflow-hidden transition-all duration-200 cursor-pointer active:scale-95 group"
            >
              <img
                src={selectedCountry.flagUrl}
                alt={selectedCountry.name}
                className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-200"
                referrerPolicy="no-referrer"
              />
            </button>
          </div>

          {/* Shorter Floating Tab: Money (Reduces cleanly on smaller screens) */}
          <aside
            id="money-floating-tab"
            className="flex items-center gap-1.5 sm:gap-2 px-2 py-1 sm:px-3 sm:py-1.5 bg-zinc-950/90 backdrop-blur-md border border-zinc-700/80 rounded-md sm:rounded-lg shadow-xl hover:border-emerald-500/50 transition-all"
          >
            <div
              id="money-icon-container"
              className="flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 rounded sm:rounded-md bg-emerald-500/15 text-emerald-400 shrink-0"
            >
              <CircleDollarSign className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5">
              {isEditingMoney ? (
                <div className="flex items-center gap-1">
                  <span className="text-emerald-400 font-mono text-xs font-semibold">$</span>
                  <input
                    id="money-input-field"
                    type="text"
                    value={tempMoneyInput}
                    onChange={(e) => setTempMoneyInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveMoney();
                      if (e.key === 'Escape') setIsEditingMoney(false);
                    }}
                    autoFocus
                    className="w-20 sm:w-24 bg-zinc-900 border border-emerald-500/50 rounded px-1 py-0.5 text-xs font-mono text-emerald-300 focus:outline-none"
                  />
                  <button
                    id="save-money-btn"
                    onClick={handleSaveMoney}
                    className="p-0.5 sm:p-1 rounded bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1 sm:gap-1.5">
                  <span
                    id="money-tab-value"
                    className="text-xs sm:text-sm font-bold font-mono tracking-tight text-emerald-400 tabular-nums"
                  >
                    {formattedMoney}
                  </span>
                  <button
                    id="edit-money-btn"
                    onClick={() => {
                      setTempMoneyInput(String(money));
                      setIsEditingMoney(true);
                    }}
                    title="Edit Treasury"
                    aria-label="Edit Treasury"
                    className="text-zinc-500 hover:text-zinc-300 transition-colors p-0.5 rounded cursor-pointer"
                  >
                    <Pencil className="w-2.5 h-2.5" />
                  </button>
                </div>
              )}
            </div>
          </aside>
        </div>

        {/* Row 2: Floating Notification Icon Button placed directly below the Flag Icon */}
        <div className="relative">
          <button
            id="floating-notification-bell-btn"
            onClick={() => {
              setSelectedNotificationCategory(undefined);
              setIsNotificationsPageOpen(true);
            }}
            title="Planetary Intelligence & Notifications (Click to open full page)"
            aria-label="Intelligence Notifications Hub"
            className="relative flex items-center justify-center w-7 h-7 sm:w-10 sm:h-10 rounded-full bg-zinc-950/90 hover:bg-zinc-900 border-2 border-zinc-700/80 hover:border-red-500 text-zinc-200 hover:text-white shadow-2xl backdrop-blur-md transition-all duration-200 cursor-pointer active:scale-95 group"
          >
            <Bell className="w-3.5 h-3.5 sm:w-5 sm:h-5 text-red-400 group-hover:text-red-300 transition-transform duration-200 group-hover:scale-110" />

            {/* Live unread indicator dot & ping animation */}
            <span className="absolute -top-0.5 -right-0.5 flex h-2 w-2 sm:h-2.5 sm:w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 sm:h-2.5 sm:w-2.5 bg-red-500 border border-zinc-950"></span>
            </span>
          </button>
        </div>
      </div>

      {/* Isolated UTC Clock Header (ticks without re-rendering App or map) */}
      <UtcClockBadge />

      {/* Active Pinpoint status banner when compass coordinate pinning is engaged */}
      {isPinpointActive && (
        <div
          id="pinpoint-active-banner"
          className="fixed top-14 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 px-3 py-1 bg-amber-500/20 border border-amber-400/60 rounded-full text-amber-300 text-xs font-mono backdrop-blur-md shadow-lg pointer-events-none"
        >
          <Crosshair className="w-3.5 h-3.5 animate-spin" style={{ animationDuration: '4s' }} />
          <span>Click anywhere on the world map to pinpoint planetary coordinate</span>
        </div>
      )}

      {/* Copied to clipboard toast notification */}
      {copiedNotification && (
        <div
          id="copy-notification-toast"
          className="fixed top-20 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-4 py-1.5 bg-emerald-500/90 text-zinc-950 font-mono font-bold text-xs rounded-full shadow-2xl backdrop-blur-md border border-emerald-300 animate-bounce"
        >
          <Check className="w-3.5 h-3.5" />
          <span>{copiedNotification}</span>
        </div>
      )}

      {/* Coming Soon Toast Notification */}
      {comingSoonToast && (
        <div
          id="coming-soon-toast"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[110] flex items-center gap-2 px-5 py-2.5 bg-zinc-900/95 text-amber-300 border border-amber-500/80 font-mono font-bold text-xs uppercase tracking-wider rounded-xl shadow-[0_10px_30px_rgba(0,0,0,0.8)] backdrop-blur-md animate-in fade-in slide-in-from-bottom-2 duration-200"
        >
          <div className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
          <span>{comingSoonToast}</span>
        </div>
      )}

      {/* TOP RIGHT: Commander Call-sign & World ID chip with AI Learning Matrix indicator */}
      <div
        id="commander-world-chip"
        className="fixed top-2 right-2 sm:top-3.5 sm:right-3.5 z-40 hidden md:flex items-center gap-2.5 px-3 py-1.5 bg-zinc-950/90 backdrop-blur-md border border-zinc-700/80 rounded-lg shadow-xl"
      >
        <button
          onClick={() => setIsGameInitModalOpen(true)}
          title="Click to Switch World or Reconfigure Commander"
          className="flex items-center gap-2 text-left cursor-pointer group"
        >
          <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <div className="font-mono text-[10px]">
            <span className="text-amber-400 font-bold group-hover:text-amber-300 block">{userId}</span>
            <span className="text-zinc-500 font-bold block">{worldId}</span>
          </div>
        </button>

        <div className="h-4 w-px bg-zinc-800" />

        <div className="flex items-center gap-1.5 text-[10px] font-mono text-cyan-400">
          <Cpu className="w-3 h-3 text-cyan-400 animate-pulse" />
          <span>AI MATRIX ACTIVE ({Object.keys(aiAgents).length} NATIONS)</span>
        </div>

        <PWAInstallButton variant="compact" />
      </div>

      {/* MOBILE INSTALL BUTTON: Shown on small screens when app is installable and not yet installed */}
      <div className="fixed top-11 right-2 z-40 md:hidden">
        <PWAInstallButton variant="compact" />
      </div>

      {/* BOTTOM LEFT: Cities Button (Restricted: only player nation or occupied cities viewable) */}
      <div
        id="bottom-left-cities-container"
        className="fixed bottom-2.5 left-2.5 sm:bottom-4 sm:left-4 z-40"
      >
        <button
          id="cities-bottom-left-btn"
          onClick={() => setIsCitiesModalOpen(true)}
          title={`Strategic Megacities (${selectedCountry.name} & Occupied Territories)`}
          aria-label="Strategic Megacities"
          className="flex items-center gap-1.5 sm:gap-2 px-2.5 py-1.5 sm:px-3.5 sm:py-2.5 rounded-lg sm:rounded-xl bg-cyan-950/95 hover:bg-cyan-900 border border-cyan-500/80 hover:border-cyan-400 text-cyan-200 hover:text-white shadow-2xl backdrop-blur-xl transition-all duration-200 cursor-pointer active:scale-95 group font-mono shrink-0"
        >
          <div className="w-4 h-4 sm:w-5 sm:h-5 rounded sm:rounded-md bg-cyan-900/80 border border-cyan-500/50 flex items-center justify-center text-cyan-300 group-hover:text-white shrink-0">
            <Building2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
          </div>
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider">CITIES</span>
          <span className="px-1.5 py-0.2 sm:px-2 sm:py-0.2 rounded-full bg-cyan-800/80 text-[9px] sm:text-[10px] text-cyan-300 border border-cyan-600/50 font-bold">
            {STRATEGIC_CITIES.filter((c) => c.countryCode === selectedCountry.code || occupiedCityIds.includes(c.id)).length}
          </span>
        </button>
      </div>

      {/* BOTTOM RIGHT CORNER: Military Button + Hammer Icon Button (Build) with Pinpoint above it */}
      <div
        id="bottom-right-cluster-container"
        className="fixed right-2.5 bottom-2.5 sm:right-4 sm:bottom-4 z-50 flex items-end gap-2.5 sm:gap-3"
      >
        {/* Military Button (stenciled military crimson) */}
        <button
          id="military-btn"
          type="button"
          onClick={() => setIsMilitaryOpen(true)}
          aria-label="Military Command"
          title="Military Command"
          className="relative flex items-center justify-center px-4 py-2 sm:px-8 sm:py-3.5 md:px-10 md:py-4 min-w-[95px] sm:min-w-[155px] md:min-w-[195px] h-10 sm:h-12 md:h-13 rounded-full camo-crimson-bg border-2 border-red-400/90 shadow-[0_10px_35px_-3px_rgba(220,38,38,0.7),0_0_25px_rgba(239,68,68,0.45)] transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer overflow-hidden group tracking-wider shrink-0"
        >
          <div className="absolute inset-0 rounded-full bg-black/15 group-hover:bg-black/5 transition-colors" />
          <div className="absolute inset-1 rounded-full border border-red-200/40" />
          <span
            id="military-btn-text"
            className="relative text-xs sm:text-sm md:text-base font-black tracking-widest text-white uppercase font-mono drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]"
          >
            MILITARY
          </span>
        </button>

        {/* Pinpoint Button & Hammer Button Column:
            - Pinpoint button is directly above the Hammer button
            - Hammer button is placed after the military button
            - Hammer button is an exact circle (rounded-full aspect-square)
            - Hammer button is taller than the military button height (military is h-10/12/13, hammer is w-13 h-13 / w-16 h-16 / w-18 h-18)
        */}
        <div id="pinpoint-hammer-stack" className="flex flex-col items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Circular Diplomacy button with flag icon directly above Compass */}
          <button
            id="diplomacy-flag-btn"
            type="button"
            onClick={() => setIsDiplomacyOpen(true)}
            title="Diplomacy: World Nations, Military Power, Relations & Profit"
            aria-label="Diplomacy"
            className="flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-full border bg-zinc-950/85 hover:bg-zinc-900 text-sky-400 border-zinc-700/80 hover:border-sky-400/70 hover:scale-105 shadow-xl backdrop-blur-md transition-all duration-200 cursor-pointer"
          >
            <Flag className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>

          {/* Universal Compass Pinpoint button directly above hammer */}
          <button
            id="compass-pinpoint-btn"
            onClick={() => setIsPinpointActive(!isPinpointActive)}
            title={
              isPinpointActive
                ? 'Compass active: Click any area on map to pinpoint coordinate'
                : 'Activate Compass: Pinpoints universal planetary coordinate on map'
            }
            aria-label="Universal Planetary Compass"
            className={`flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-full border shadow-xl backdrop-blur-md transition-all duration-200 cursor-pointer ${
              isPinpointActive
                ? 'bg-amber-500 text-zinc-950 border-amber-300 ring-2 ring-amber-400/50 scale-110'
                : 'bg-zinc-950/85 hover:bg-zinc-900 text-amber-400 border-zinc-700/80 hover:border-amber-400/70 hover:scale-105'
            }`}
          >
            <Compass
              className={`w-3.5 h-3.5 sm:w-4 sm:h-4 transition-transform duration-300 ${
                isPinpointActive ? 'rotate-45' : ''
              }`}
            />
          </button>

          {/* Hammer Icon Button (Build) */}
          <button
            id="construct-hammer-btn"
            type="button"
            onClick={() => setIsConstructOpen(true)}
            aria-label="Construct (Build)"
            title="Construct (Build): Heavy Infrastructure, Megaprojects & Munitions"
            className="relative flex items-center justify-center w-13 h-13 sm:w-16 sm:h-16 md:w-18 md:h-18 rounded-full aspect-square bg-gradient-to-b from-amber-400 via-amber-500 to-amber-600 hover:from-amber-300 hover:to-amber-500 border-2 border-amber-200/90 shadow-[0_10px_35px_rgba(245,158,11,0.7),0_0_20px_rgba(251,191,36,0.5)] transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer shrink-0 group"
          >
            <div className="absolute inset-0 rounded-full bg-white/10 group-hover:bg-white/20 transition-colors" />
            <Hammer className="w-5 h-5 sm:w-7 sm:h-7 md:w-8 md:h-8 text-zinc-950 group-hover:rotate-12 transition-transform duration-200 drop-shadow" />
          </button>
        </div>
      </div>

      {/* FULL PAGE NOTIFICATIONS PAGE: Emerges when clicking news bell button */}
      {isNotificationsPageOpen && (
        <NotificationsModal
          initialCategory={selectedNotificationCategory}
          onClose={() => setIsNotificationsPageOpen(false)}
          onShowComingSoon={showComingSoon}
        />
      )}

      {/* STRATEGIC CITIES MODAL: Real map cities + state infrastructure stats */}
      {isCitiesModalOpen && (
        <CitiesModal
          userCountry={selectedCountry}
          occupiedCityIds={occupiedCityIds}
          cities={knownCities}
          placedStructures={placedStructures}
          onCitiesLoaded={(incoming) => {
            setKnownCities((prev) => {
              const map = new Map<string, StrategicCity>();
              for (const c of prev) map.set(c.id, c);
              for (const c of incoming) map.set(c.id, c);
              return Array.from(map.values());
            });
          }}
          onToggleOccupyCity={handleToggleOccupyCity}
          onBuildAtCoord={(lat, lng, label) => {
            setInitialBuildCoord({ lat, lng, label });
            setIsConstructOpen(true);
          }}
          onRepairStructure={(structureId, cost) => {
            handleDeductMoney(cost);
            setPlacedStructures((prev) => {
              const next = repairStructureInList(prev, structureId);
              savePlacedStructures(next);
              return next;
            });
            handleAddNotification('Facility Repaired', 'Industrial structure restored to full integrity.');
          }}
          onClose={() => setIsCitiesModalOpen(false)}
          onFlyToCity={handleFlyToCity}
          onShowComingSoon={showComingSoon}
        />
      )}

      {/* FULL PAGE CONSTRUCT MODAL: Coordinate-based industry placement live on map */}
      {isConstructOpen && (
        <ConstructModal
          money={money}
          userCountry={selectedCountry}
          occupiedCityIds={occupiedCityIds}
          cities={knownCities}
          playerBaseCoords={allBases
            .filter((b) => b.countryCode.toUpperCase() === selectedCountry.code.toUpperCase())
            .map((b) => ({ lat: b.lat, lng: b.lng }))}
          pinnedCoord={pinnedCoord}
          initialBuildCoord={initialBuildCoord}
          placedStructures={placedStructures}
          onDeductMoney={handleDeductMoney}
          onStructureBuilt={(structure) => {
            setPlacedStructures((prev) => {
              const next = [structure, ...prev];
              savePlacedStructures(next);
              return next;
            });
            if (mapInstanceRef.current) {
              mapInstanceRef.current.flyTo([structure.lat, structure.lng], 8, { duration: 1.2 });
            }
          }}
          onMilitaryBaseBuilt={(newBase) => {
            saveConstructedBase(newBase);
            setBasesVersion((v) => v + 1);
            if (mapInstanceRef.current) {
              mapInstanceRef.current.flyTo([newBase.lat, newBase.lng], 7, { duration: 1.2 });
            }
          }}
          onRepairStructure={(structureId, cost) => {
            handleDeductMoney(cost);
            setPlacedStructures((prev) => {
              const next = repairStructureInList(prev, structureId);
              savePlacedStructures(next);
              return next;
            });
          }}
          onDemolishStructure={(structureId) => {
            setPlacedStructures((prev) => {
              const next = removeStructureFromList(prev, structureId);
              savePlacedStructures(next);
              return next;
            });
          }}
          onFlyToCoord={(lat, lng, zoom) => {
            if (mapInstanceRef.current) {
              mapInstanceRef.current.flyTo([lat, lng], zoom || 8, { duration: 1.2 });
            }
          }}
          onAddNotification={handleAddNotification}
          onClose={() => {
            setIsConstructOpen(false);
            setInitialBuildCoord(null);
          }}
        />
      )}

      {/* FULL PAGE MILITARY COMMAND MODAL: Top nav bar only, restricted bases, Airtable 7 tables */}
      {isMilitaryOpen && (
        <MilitaryModal
          userCountry={selectedCountry}
          money={money}
          aiAgents={aiAgents}
          occupiedCityIds={occupiedCityIds}
          occupiedBaseIds={occupiedBaseIds}
          onToggleOccupyBase={handleToggleOccupyBase}
          onDeductMoney={handleDeductMoney}
          onAddNotification={handleAddNotification}
          onFlyToBase={(lat, lng, zoom) => {
            if (mapInstanceRef.current) {
              mapInstanceRef.current.flyTo([lat, lng], zoom || 8, { duration: 1.5 });
            }
          }}
          onOpenBase={(b) => setSelectedBase(b)}
          onClose={() => setIsMilitaryOpen(false)}
        />
      )}

      {/* INITIAL GAME SETUP MODAL: Input country, User ID, World ID on first load */}
      {isGameInitModalOpen && (
        <GameInitModal
          initialCountry={selectedCountry}
          initialUserId={userId}
          initialWorldId={worldId}
          canCancel={isGameInitialized}
          onCancel={() => setIsGameInitModalOpen(false)}
          onInitializeGame={handleInitializeGame}
        />
      )}

      {/* FULL PAGE DIPLOMACY MODAL: World countries tabular view */}
      {isDiplomacyOpen && (
        <DiplomacyModal
          userCountry={selectedCountry}
          money={money}
          allBases={allBases}
          aiAgents={aiAgents}
          placedStructures={placedStructures}
          occupiedCityIds={occupiedCityIds}
          cities={knownCities}
          diplomacyState={diplomacyState}
          onUpdateDiplomacy={handleUpdateDiplomacy}
          onDeductMoney={handleDeductMoney}
          onRewardMoney={handleRewardMoney}
          onFlyToLocation={(lat, lng, zoom) => {
            if (mapInstanceRef.current) {
              mapInstanceRef.current.flyTo([lat, lng], zoom || 5, { duration: 1.2 });
            }
          }}
          onDeclareWarTriggered={(targetCode, targetName) => {
            scheduleAiRetaliation(
              targetCode,
              `${targetName} responded to your formal declaration of war`,
              3500
            );
          }}
          onAddNotification={handleAddNotification}
          onClose={() => setIsDiplomacyOpen(false)}
        />
      )}

      {/* FULL PAGE USER INFO MODAL: Emerges when user taps the country flag button */}
      {isUserInfoOpen && (
        <UserInfoModal
          country={selectedCountry}
          userId={userId}
          worldId={worldId}
          onOpenGameSetup={() => setIsGameInitModalOpen(true)}
          onSelectCountry={handleSelectCountry}
          onClose={() => setIsUserInfoOpen(false)}
          onShowComingSoon={showComingSoon}
        />
      )}

      {/* FLOATING ACTIVE OPERATIONS / SORTIE HUD: Allows live halt/resume and telemetry monitoring on map */}
      {activeMissions.some((m) => m.status !== 'completed') && (
        <aside
          id="floating-operations-hud"
          className="fixed top-24 left-2.5 sm:left-4 z-40 w-72 sm:w-80 bg-zinc-950/90 backdrop-blur-md border border-zinc-700/90 rounded-xl p-3 shadow-2xl space-y-2.5 animate-in fade-in"
        >
          <div className="border-b border-zinc-800 pb-2 space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Radio className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
                <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-200">
                  Active Map Sorties ({activeMissions.filter((m) => m.status !== 'completed').length})
                </span>
              </div>
              <span className="text-[9px] font-mono text-amber-300 font-bold">5x REAL-TIME</span>
            </div>
            <div className="flex items-center gap-2.5 text-[9px] font-mono text-zinc-400">
              <span className="flex items-center gap-1"><i className="w-2 h-0.5 bg-red-500 inline-block" />Enemy</span>
              <span className="flex items-center gap-1"><i className="w-2 h-0.5 bg-blue-500 inline-block" />Strike</span>
              <span className="flex items-center gap-1"><i className="w-2 h-0.5 bg-white inline-block" />Ally</span>
              <span className="flex items-center gap-1"><i className="w-2 h-0.5 bg-emerald-500 inline-block" />Neutral</span>
            </div>
          </div>

          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {activeMissions
              .filter((m) => m.status !== 'completed')
              .map((m) => {
                const isHalted = m.status === 'halted';
                const isFighting = m.status === 'fighting';
                const isReturning = m.status === 'returning';
                const remainingKm = Math.round(m.totalDistanceKm * (1 - m.progress));
                const style = getMissionLineColor(m, selectedCountry.code, diplomacyState);
                const etaMs = isReturning
                  ? (m.returnDurationMs ?? m.durationMs) * (1 - m.progress)
                  : m.durationMs * (1 - m.progress);
                const fightRemainingSec = isFighting
                  ? Math.max(
                      0,
                      Math.ceil(
                        ((m.fightDurationMs ?? 10_000) -
                          (Date.now() - (m.fightStartTime ?? Date.now()))) /
                          1000
                      )
                    )
                  : 0;

                return (
                  <div
                    key={m.id}
                    className={`p-2.5 rounded-lg border text-xs font-mono space-y-1.5 transition-all ${
                      isHalted
                        ? 'bg-amber-950/30 border-amber-500/50'
                        : isFighting
                        ? 'bg-orange-950/40 border-orange-500/70'
                        : style.cardBorder
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`px-1.5 py-0.2 rounded text-[9px] font-bold uppercase ${
                          isFighting ? 'bg-orange-500 text-zinc-950' : style.badgeBg
                        }`}
                      >
                        {isReturning ? 'RTB' : isFighting ? 'FIGHTING' : style.label}
                      </span>
                      <span className="text-[10px] text-zinc-300 font-bold truncate max-w-[125px]">
                        {isReturning ? `→ ${m.baseName}` : m.targetName || 'Target Sector'}
                      </span>
                      <span
                        className={`text-[9px] font-bold uppercase ${
                          isHalted
                            ? 'text-amber-400 animate-pulse'
                            : isFighting
                            ? 'text-orange-300 animate-pulse'
                            : 'text-emerald-400'
                        }`}
                      >
                        {isHalted
                          ? 'HALTED'
                          : isFighting
                          ? `${fightRemainingSec}s LEFT`
                          : `ETA ${formatDurationEta(etaMs)}`}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-zinc-400">
                      <span>
                        {isFighting ? (
                          <strong className="text-orange-300">Combat engaged</strong>
                        ) : (
                          <>
                            <strong className="text-zinc-200">{remainingKm.toLocaleString()} km</strong> • {m.cruisingSpeedKmH} km/h
                          </>
                        )}
                      </span>
                      <span
                        className={`font-bold ${
                          (m.condition ?? 100) >= 70
                            ? 'text-emerald-400'
                            : (m.condition ?? 100) >= 35
                            ? 'text-amber-400'
                            : 'text-red-400'
                        }`}
                      >
                        {m.condition ?? 100}% • {m.strength ?? m.maxStrength ?? 500} STR
                      </span>
                    </div>

                    {/* Progress track */}
                    <div className="w-full bg-zinc-800 rounded-full h-1 overflow-hidden">
                      <div
                        className="h-full transition-all duration-300"
                        style={{
                          width: `${Math.round(m.progress * 100)}%`,
                          backgroundColor: isHalted
                            ? '#fbbf24'
                            : isFighting
                            ? '#fb923c'
                            : style.color,
                        }}
                      />
                    </div>

                    {/* Quick Halt / Resume / Recall buttons */}
                    {!isFighting && !isReturning && (
                      <div className="flex items-center justify-end gap-1.5 pt-1">
                        {isHalted ? (
                          <button
                            onClick={() => handleResumeMission(m.id)}
                            className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Play className="w-2.5 h-2.5" />
                            <span>Resume</span>
                          </button>
                        ) : (
                          <button
                            onClick={() => handleHaltMission(m.id)}
                            className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Pause className="w-2.5 h-2.5" />
                            <span>Halt Unit</span>
                          </button>
                        )}

                        <button
                          onClick={() => handleAbortMission(m.id)}
                          className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[10px] flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-2.5 h-2.5" />
                          <span>Recall</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        </aside>
      )}

      {/* FULL PAGE BASE MODAL: Emerges when a military base on map or command list is clicked */}
      {selectedBase && (
        <BaseModal
          key={`${selectedBase.id}-${initialBaseTargetCoord?.lat ?? ''}-${initialBaseTargetCoord?.lng ?? ''}`}
          base={selectedBase}
          baseIntegrity={getBaseIntegrity(selectedBase, baseIntegrityMap)}
          allBases={allBases}
          userCountry={selectedCountry}
          pinnedCoord={pinnedCoord}
          initialTargetCoord={initialBaseTargetCoord}
          placedStructures={placedStructures}
          activeMissions={activeMissions}
          onLaunchMission={handleLaunchMission}
          onHaltMission={handleHaltMission}
          onResumeMission={handleResumeMission}
          onAbortMission={handleAbortMission}
          onTargetForeignBase={(foreignBase) => {
            const playerBase = allBases.find(
              (b) => b.countryCode.toUpperCase() === selectedCountry.code.toUpperCase()
            );
            setInitialBaseTargetCoord({
              lat: foreignBase.lat,
              lng: foreignBase.lng,
              name: foreignBase.name,
            });
            if (playerBase) {
              setSelectedBase(playerBase);
            }
          }}
          onClose={() => {
            setSelectedBase(null);
            setInitialBaseTargetCoord(null);
          }}
          onShowComingSoon={showComingSoon}
          onBaseUpdated={(updated) => {
            setSelectedBase(updated);
            setBasesVersion((v) => v + 1);
          }}
          onAddNotification={(title, msg) => {
            setNotifications((n) => [
              {
                id: `base-notif-${Date.now()}`,
                category: 'military',
                title,
                summary: msg,
                detail: msg,
                timestamp: new Date().toISOString(),
                timeAgo: 'Just now',
                severity: 'info',
                source: 'BASE COMMAND',
                isRead: false,
              },
              ...n.slice(0, 59),
            ]);
          }}
          onRewardMoney={(amt) =>
            setMoney((m) => {
              const next = m + amt;
              localStorage.setItem('base_warfare_treasury', String(next));
              return next;
            })
          }
        />
      )}

      {/* First-Time Resource Downloader & Delta Update Popup */}
      {!showSplash && showUpdateModal && updateCheckResult && (
        <ResourceUpdateModal
          checkResult={updateCheckResult}
          onDismiss={() => {
            updateCheckDismissedRef.current = true;
            setShowUpdateModal(false);
          }}
          onComplete={() => {
            setShowUpdateModal(false);
            setUpdateCheckResult(null);
          }}
        />
      )}

      {/* Offline status indicator & app update prompt */}
      <OfflineIndicator />

      {/* 5-SECOND HEAVY GRAPHICS SPLASH SCREEN WITH MOVING MILITARY & ECONOMIC VALUE ANIMATIONS */}
      {showSplash && (
        <SplashScreen
          onComplete={() => {
            setShowSplash(false);
            if (!isGameInitialized) {
              setIsGameInitModalOpen(true);
            }
          }}
        />
      )}
    </main>
  );
}
