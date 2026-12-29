// Mission service: Handles real-world km movement, speed, trajectory paths, and unit positions on the world map.

export type MissionType = 'strike' | 'deploy';

export interface MissionSquadUnit {
  unitId: string;
  name: string;
  count: number;
  category: 'air' | 'missile' | 'armor' | 'infantry' | 'air-defense' | 'naval';
}

export interface ActiveMission {
  id: string;
  type: MissionType; // 'strike' | 'deploy'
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
  totalDistanceKm: number;
  cruisingSpeedKmH: number;
  durationMs: number;
  startTime: number;
  elapsedMs: number;
  status: 'active' | 'halted' | 'fighting' | 'returning' | 'completed';
  progress: number; // 0.0 to 1.0
  currentLat: number;
  currentLng: number;
  headingDeg: number;
  isHostileEngaged?: boolean;
  fightStartTime?: number;
  fightDurationMs?: number;
  returnStartTime?: number;
  returnDurationMs?: number;
  returningUnits?: MissionSquadUnit[];
  unitsRestored?: boolean;
  strength?: number;
  maxStrength?: number;
  condition?: number; // 1-100%
  isAiMission?: boolean;
}

const STORAGE_KEY_MISSIONS = 'base_warfare_active_missions';

/**
 * Calculates Haversine real-world distance between two geographic coordinates in kilometers.
 */
export function calculateHaversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/**
 * Calculates initial compass bearing / heading in degrees from point 1 to point 2 (0 - 360 deg).
 */
export function calculateBearingDegrees(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;

  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  const θ = Math.atan2(y, x);
  const brng = ((θ * 180) / Math.PI + 360) % 360;
  return Math.round(brng);
}

/**
 * Interpolates coordinates between start and target along linear or great-circle path.
 */
export function interpolateCoordinates(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
  progress: number
): { lat: number; lng: number } {
  const clampedP = Math.max(0, Math.min(1, progress));
  const lat = lat1 + (lat2 - lat1) * clampedP;
  const lng = lng1 + (lat2 - lat1 !== 0 || lng2 - lng1 !== 0 ? (lng2 - lng1) * clampedP : 0);
  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
  };
}

/**
 * Global simulation speed multiplier relative to real-world travel time.
 * 5x means units traverse real-world kilometers at 5 times their real cruising speed.
 */
export const REAL_TIME_SPEED_MULTIPLIER = 5;

export interface MissionLineStyle {
  color: string;
  glow: string;
  label: 'MY STRIKE' | 'FRIENDLY' | 'ENEMY' | 'ALLY' | 'NEUTRAL';
  badgeBg: string;
  textColor: string;
  dotColor: string;
  cardBorder: string;
}

/**
 * Determines exact tactical line & badge color from diplomatic relationship:
 * - Red: Enemy movement (country at war with player)
 * - Blue: My strike (player's own strike mission)
 * - White: Allies (allied nation or player non-strike movement)
 * - Green: Neutral (country not at war and not allied, e.g. passing through)
 */
export function getMissionLineColor(
  mission: Pick<ActiveMission, 'countryCode' | 'type' | 'isAiMission'>,
  playerCountryCode: string,
  diplomacy: {
    wars: Record<string, boolean>;
    relations: Record<string, number>;
    treaties: Record<string, { type: 'non-aggression' | 'alliance' }>;
  }
): MissionLineStyle {
  const code = mission.countryCode.toUpperCase();
  const playerCode = playerCountryCode.toUpperCase();

  if (code === playerCode) {
    if (mission.type === 'strike') {
      return {
        color: '#3b82f6',
        glow: '#2563eb',
        label: 'MY STRIKE',
        badgeBg: 'bg-blue-600 text-white',
        textColor: 'text-blue-300',
        dotColor: 'bg-blue-400',
        cardBorder: 'bg-blue-950/30 border-blue-500/60',
      };
    }
    return {
      color: '#ffffff',
      glow: '#e4e4e7',
      label: 'FRIENDLY',
      badgeBg: 'bg-zinc-200 text-zinc-950',
      textColor: 'text-zinc-100',
      dotColor: 'bg-white',
      cardBorder: 'bg-zinc-900/90 border-zinc-500/60',
    };
  }

  if (diplomacy.wars[code]) {
    return {
      color: '#ef4444',
      glow: '#dc2626',
      label: 'ENEMY',
      badgeBg: 'bg-red-600 text-white',
      textColor: 'text-red-300',
      dotColor: 'bg-red-500',
      cardBorder: 'bg-red-950/30 border-red-500/60',
    };
  }

  const isAlly =
    diplomacy.treaties[code]?.type === 'alliance' || (diplomacy.relations[code] ?? 50) >= 80;
  if (isAlly) {
    return {
      color: '#ffffff',
      glow: '#e4e4e7',
      label: 'ALLY',
      badgeBg: 'bg-zinc-100 text-zinc-950',
      textColor: 'text-white',
      dotColor: 'bg-white',
      cardBorder: 'bg-zinc-900/90 border-zinc-400/70',
    };
  }

  return {
    color: '#22c55e',
    glow: '#16a34a',
    label: 'NEUTRAL',
    badgeBg: 'bg-emerald-600 text-white',
    textColor: 'text-emerald-300',
    dotColor: 'bg-emerald-400',
    cardBorder: 'bg-emerald-950/30 border-emerald-500/60',
  };
}

/**
 * Formats a duration in milliseconds into a concise ETA string (e.g. "42s", "2m 30s", "1h 12m").
 */
export function formatDurationEta(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

/**
 * Determines realistic real-world cruising speed in km/h for a squadron.
 */
export function getSquadronSpeedKmH(
  units: MissionSquadUnit[],
  primaryCategory: 'missile' | 'air' | 'armor' | 'infantry' | 'air-defense' | 'naval'
): number {
  if (primaryCategory === 'missile') return 4800; // Hypersonic/supersonic standoff cruise missile (~Mach 4)
  if (primaryCategory === 'air') return 2200; // Supersonic jet fighter / bomber (~Mach 1.8)
  if (primaryCategory === 'armor') return 75; // Armored tracked vehicles & MBTs
  if (primaryCategory === 'naval') return 55; // Naval carrier strike & frigate fleet (approx 30 knots)
  if (primaryCategory === 'air-defense') return 60; // Mobile SAM air defense battery convoy
  return 40; // Motorized mechanized infantry transport
}

/**
 * Calculates travel duration in milliseconds following exact real-time movement at 5x speed:
 * durationMs = (distanceKm / (speedKmH * 5)) * 3,600,000
 */
export function calculateGameTravelDurationMs(
  distanceKm: number,
  primaryCategory: string,
  cruisingSpeedKmH?: number
): number {
  const speed =
    cruisingSpeedKmH && cruisingSpeedKmH > 0
      ? cruisingSpeedKmH
      : getSquadronSpeedKmH(
          [],
          primaryCategory as 'missile' | 'air' | 'armor' | 'infantry' | 'air-defense' | 'naval'
        );
  const effectiveSpeedKmH = speed * REAL_TIME_SPEED_MULTIPLIER;
  const realHours = Math.max(0, distanceKm) / Math.max(1, effectiveSpeedKmH);
  return Math.max(1000, Math.round(realHours * 3600 * 1000));
}

/**
 * Retrieves all stored active missions from local storage.
 * Smoothly upgrades any legacy missions saved with compressed durations to 5x real-time speed.
 */
export function getSavedMissions(): ActiveMission[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_MISSIONS);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ActiveMission[];
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed
      .filter((m) => m && m.status !== 'completed')
      .map((m) => {
        const expected = calculateGameTravelDurationMs(
          m.totalDistanceKm,
          m.primaryCategory,
          m.cruisingSpeedKmH
        );
        if (m.totalDistanceKm > 200 && m.durationMs < expected * 0.5) {
          const clampedProgress = Math.max(0, Math.min(0.99, m.progress || 0));
          return {
            ...m,
            durationMs: expected,
            elapsedMs: Math.round(expected * clampedProgress),
            startTime: now,
          };
        }
        return m;
      });
  } catch {
    return [];
  }
}

/**
 * Persists active missions to local storage.
 */
export function saveMissions(missions: ActiveMission[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    localStorage.setItem(STORAGE_KEY_MISSIONS, JSON.stringify(missions));
  } catch {}
}

/**
 * Creates and launches a new mission.
 */
export function launchMission({
  type,
  baseId,
  baseName,
  countryCode,
  units,
  primaryCategory,
  startLat,
  startLng,
  targetLat,
  targetLng,
  targetName,
  isAiMission,
}: {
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
}): ActiveMission {
  const distanceKm = calculateHaversineDistanceKm(startLat, startLng, targetLat, targetLng);
  const cruisingSpeedKmH = getSquadronSpeedKmH(units, primaryCategory);
  const durationMs = calculateGameTravelDurationMs(distanceKm, primaryCategory, cruisingSpeedKmH);
  const headingDeg = calculateBearingDegrees(startLat, startLng, targetLat, targetLng);

  let rawStrength = 150;
  for (const u of units) {
    let perUnit = 10;
    if (u.category === 'missile') perUnit = 40;
    else if (u.category === 'air') perUnit = 38;
    else if (u.category === 'armor') perUnit = 26;
    else if (u.category === 'naval') perUnit = 55;
    else if (u.category === 'air-defense') perUnit = 22;
    rawStrength += Math.max(1, u.count) * perUnit;
  }
  const maxStrength = Math.max(250, Math.min(2500, Math.round(rawStrength)));

  const newMission: ActiveMission = {
    id: `mission-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    type,
    baseId,
    baseName,
    countryCode,
    units,
    primaryCategory,
    startLat,
    startLng,
    targetLat,
    targetLng,
    targetName: targetName || `Coords ${targetLat.toFixed(2)}°, ${targetLng.toFixed(2)}°`,
    totalDistanceKm: distanceKm,
    cruisingSpeedKmH,
    durationMs,
    startTime: Date.now(),
    elapsedMs: 0,
    status: 'active',
    progress: 0,
    currentLat: startLat,
    currentLng: startLng,
    headingDeg,
    strength: maxStrength,
    maxStrength,
    condition: 100,
    isAiMission,
  };

  const current = getSavedMissions();
  current.push(newMission);
  saveMissions(current);

  return newMission;
}

export const createMission = launchMission;
export const saveActiveMissions = saveMissions;

/**
 * Halts an en-route mission in its tracks.
 */
export function haltMission(missionId: string): ActiveMission[] {
  const current = getSavedMissions();
  const updated = current.map((m) => {
    if (m.id === missionId && m.status === 'active') {
      const elapsed = Date.now() - m.startTime;
      const progress = Math.min(1, Math.max(0, elapsed / m.durationMs));
      const pos = interpolateCoordinates(m.startLat, m.startLng, m.targetLat, m.targetLng, progress);
      return {
        ...m,
        status: 'halted' as const,
        elapsedMs: elapsed,
        progress,
        currentLat: pos.lat,
        currentLng: pos.lng,
      };
    }
    return m;
  });
  saveMissions(updated);
  return updated;
}

/**
 * Resumes a halted mission.
 */
export function resumeMission(missionId: string): ActiveMission[] {
  const current = getSavedMissions();
  const updated = current.map((m) => {
    if (m.id === missionId && m.status === 'halted') {
      const remainingProgress = 1 - m.progress;
      const remainingDuration = m.durationMs * remainingProgress;
      return {
        ...m,
        status: 'active' as const,
        startTime: Date.now() - m.durationMs * m.progress,
        durationMs: m.durationMs,
      };
    }
    return m;
  });
  saveMissions(updated);
  return updated;
}

/**
 * Aborts and cancels an en-route mission.
 */
export function abortMission(missionId: string): ActiveMission[] {
  const current = getSavedMissions();
  const updated = current.filter((m) => m.id !== missionId);
  saveMissions(updated);
  return updated;
}
