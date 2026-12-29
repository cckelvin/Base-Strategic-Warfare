import { COUNTRIES } from './countries';
import { CACHE_NAMES, requestPersistentStorage } from './offlineCache';

export const RESOURCE_MANIFEST_URL = '/resource-manifest.json';
const INSTALLED_LEDGER_KEY = 'base_warfare_installed_resource_ledger_v1';
const INSTALLED_GAME_VERSION_KEY = 'base_warfare_installed_game_version';

const SATELLITE_TILE_TEMPLATE = (z: number, y: number, x: number) =>
  `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;

const REFERENCE_TILE_TEMPLATE = (z: number, y: number, x: number) =>
  `https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/${z}/${y}/${x}`;

export interface ResourceManifestItem {
  id: string;
  url: string;
  sizeBytes?: number;
  mode?: RequestMode;
}

export interface ResourceTileSpec {
  layer: 'satellite' | 'reference';
  minZoom: number;
  maxZoom: number;
}

export interface ResourcePack {
  id: string;
  name: string;
  description: string;
  category: 'core' | 'units' | 'flags' | 'maps' | 'data';
  version: string;
  cacheName: string;
  sizeBytes: number;
  items?: ResourceManifestItem[];
  dynamicSource?: 'countries-flags';
  tileSpec?: ResourceTileSpec;
}

export interface ResourceManifest {
  manifestVersion: number;
  gameVersion: string;
  releaseNotes?: string;
  packs: ResourcePack[];
}

export interface InstalledPackRecord {
  version: string;
  sizeBytes: number;
  installedAt: string;
  itemVersions?: Record<string, string>; // tracks individual URL hashes/keys so only new/changed items inside a pack re-download
}

export type InstalledLedger = Record<string, InstalledPackRecord>;

export interface PackDelta {
  pack: ResourcePack;
  reason: 'new' | 'updated';
  deltaBytes: number;
  changedItemIds: string[]; // empty means whole dynamic/tile pack needs downloading
}

export interface UpdateCheckResult {
  mode: 'first-install' | 'delta-update' | 'up-to-date' | 'offline';
  manifest: ResourceManifest | null;
  installedVersion: string | null;
  latestVersion: string | null;
  pendingDeltas: PackDelta[];
  totalDeltaBytes: number;
  hasCodeUpdate: boolean;
}

export interface DownloadProgress {
  currentPackName: string;
  downloadedBytes: number;
  totalBytes: number;
  completedFiles: number;
  totalFiles: number;
  percent: number;
  speedBytesPerSec: number;
}

export function formatMB(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb < 0.01 && bytes > 0) return '0.01 MB';
  return `${mb.toFixed(2)} MB`;
}

export function getInstalledLedger(): InstalledLedger {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = localStorage.getItem(INSTALLED_LEDGER_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveInstalledLedger(ledger: InstalledLedger, gameVersion?: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    localStorage.setItem(INSTALLED_LEDGER_KEY, JSON.stringify(ledger));
    if (gameVersion) {
      localStorage.setItem(INSTALLED_GAME_VERSION_KEY, gameVersion);
    }
  } catch {
    // ignore quota errors
  }
}

export function getInstalledGameVersion(): string | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  return localStorage.getItem(INSTALLED_GAME_VERSION_KEY);
}

export function clearInstalledLedgerForMaps(): void {
  const ledger = getInstalledLedger();
  const next: InstalledLedger = {};
  for (const [id, rec] of Object.entries(ledger)) {
    if (!id.startsWith('world-map-')) {
      next[id] = rec;
    }
  }
  saveInstalledLedger(next);
}

function buildTileRangeUrls(spec: ResourceTileSpec): Array<{ id: string; url: string; mode: RequestMode; sizeBytes: number }> {
  const urls: Array<{ id: string; url: string; mode: RequestMode; sizeBytes: number }> = [];
  const approxPerTile = spec.layer === 'satellite' ? 28000 : 11000;
  for (let z = spec.minZoom; z <= spec.maxZoom; z++) {
    const size = Math.pow(2, z);
    for (let x = 0; x < size; x++) {
      for (let y = 0; y < size; y++) {
        const url =
          spec.layer === 'satellite'
            ? SATELLITE_TILE_TEMPLATE(z, y, x)
            : REFERENCE_TILE_TEMPLATE(z, y, x);
        urls.push({
          id: `${spec.layer}-${z}-${x}-${y}`,
          url,
          mode: 'cors',
          sizeBytes: approxPerTile,
        });
      }
    }
  }
  return urls;
}

function resolvePackItems(pack: ResourcePack): Array<{ id: string; url: string; mode: RequestMode; sizeBytes: number }> {
  if (pack.items && pack.items.length > 0) {
    const fallbackPerItem = pack.sizeBytes / Math.max(1, pack.items.length);
    return pack.items.map((item) => ({
      id: item.id,
      url: item.url,
      mode: item.mode || (item.url.startsWith('/') ? 'same-origin' : 'no-cors'),
      sizeBytes: item.sizeBytes ?? fallbackPerItem,
    }));
  }

  if (pack.dynamicSource === 'countries-flags') {
    const urls = Array.from(
      new Set([...COUNTRIES.map((c) => c.flagUrl), 'https://flagcdn.com/w80/un.png'])
    );
    const perFlag = Math.round(pack.sizeBytes / Math.max(1, urls.length));
    return urls.map((url) => ({
      id: `flag-${url.split('/').pop() || url}`,
      url,
      mode: 'no-cors',
      sizeBytes: perFlag,
    }));
  }

  if (pack.tileSpec) {
    return buildTileRangeUrls(pack.tileSpec);
  }

  return [];
}

/**
 * Checks the server resource-manifest.json against the device's installed ledger.
 * Computes ONLY the new/updated packs or individual items (delta update).
 */
export async function checkForResourceUpdates(hasCodeUpdate = false): Promise<UpdateCheckResult> {
  const installedVersion = getInstalledGameVersion();
  const ledger = getInstalledLedger();
  const isFirstInstall = Object.keys(ledger).length === 0;

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      mode: 'offline',
      manifest: null,
      installedVersion,
      latestVersion: installedVersion,
      pendingDeltas: [],
      totalDeltaBytes: 0,
      hasCodeUpdate: false,
    };
  }

  let manifest: ResourceManifest | null = null;
  try {
    const resp = await fetch(`${RESOURCE_MANIFEST_URL}?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!resp.ok) throw new Error('Manifest fetch failed');
    manifest = (await resp.json()) as ResourceManifest;
  } catch {
    return {
      mode: 'offline',
      manifest: null,
      installedVersion,
      latestVersion: installedVersion,
      pendingDeltas: [],
      totalDeltaBytes: 0,
      hasCodeUpdate,
    };
  }

  const pendingDeltas: PackDelta[] = [];
  let totalDeltaBytes = 0;

  for (const pack of manifest.packs) {
    const record = ledger[pack.id];

    if (!record) {
      pendingDeltas.push({
        pack,
        reason: 'new',
        deltaBytes: pack.sizeBytes,
        changedItemIds: [],
      });
      totalDeltaBytes += pack.sizeBytes;
      continue;
    }

    if (record.version !== pack.version) {
      // If pack has explicit items, compute exact item-level delta so unchanged items are NOT re-downloaded!
      if (pack.items && pack.items.length > 0 && record.itemVersions) {
        const changedItems = pack.items.filter(
          (item) => record.itemVersions?.[item.id] !== item.url
        );
        if (changedItems.length > 0) {
          const fallbackPerItem = pack.sizeBytes / Math.max(1, pack.items.length);
          const deltaBytes = changedItems.reduce(
            (sum, item) => sum + (item.sizeBytes ?? fallbackPerItem),
            0
          );
          pendingDeltas.push({
            pack,
            reason: 'updated',
            deltaBytes,
            changedItemIds: changedItems.map((i) => i.id),
          });
          totalDeltaBytes += deltaBytes;
        } else {
          // Version bumped without any URL change (metadata only)
          const nextLedger = getInstalledLedger();
          nextLedger[pack.id] = {
            ...record,
            version: pack.version,
            installedAt: new Date().toISOString(),
          };
          saveInstalledLedger(nextLedger);
        }
      } else {
        // Dynamic or tile pack version changed
        pendingDeltas.push({
          pack,
          reason: 'updated',
          deltaBytes: pack.sizeBytes,
          changedItemIds: [],
        });
        totalDeltaBytes += pack.sizeBytes;
      }
    }
  }

  if (pendingDeltas.length === 0 && !hasCodeUpdate) {
    // Keep stored version synced
    if (manifest.gameVersion && installedVersion !== manifest.gameVersion) {
      saveInstalledLedger(ledger, manifest.gameVersion);
    }
    return {
      mode: 'up-to-date',
      manifest,
      installedVersion: manifest.gameVersion,
      latestVersion: manifest.gameVersion,
      pendingDeltas: [],
      totalDeltaBytes: 0,
      hasCodeUpdate: false,
    };
  }

  return {
    mode: isFirstInstall ? 'first-install' : 'delta-update',
    manifest,
    installedVersion,
    latestVersion: manifest.gameVersion,
    pendingDeltas,
    totalDeltaBytes,
    hasCodeUpdate,
  };
}

/**
 * Downloads ONLY the delta packs/items and saves them permanently in CacheStorage.
 * Existing unchanged assets and tiles are skipped completely.
 */
export async function downloadResourceDeltas(
  deltas: PackDelta[],
  latestGameVersion: string,
  onProgress?: (progress: DownloadProgress) => void
): Promise<InstalledLedger> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return getInstalledLedger();
  }

  await requestPersistentStorage();

  // Build exact download queue containing ONLY new/changed items
  interface QueueTask {
    pack: ResourcePack;
    itemId: string;
    url: string;
    mode: RequestMode;
    estimatedBytes: number;
    cache: Cache;
  }

  const tasks: QueueTask[] = [];
  const cacheMap = new Map<string, Cache>();

  for (const delta of deltas) {
    const { pack, changedItemIds } = delta;
    let cache = cacheMap.get(pack.cacheName);
    if (!cache) {
      cache = await caches.open(pack.cacheName || CACHE_NAMES.APP_SHELL);
      cacheMap.set(pack.cacheName, cache);
    }

    const allItems = resolvePackItems(pack);
    const itemsToFetch =
      changedItemIds.length > 0
        ? allItems.filter((it) => changedItemIds.includes(it.id))
        : allItems;

    for (const item of itemsToFetch) {
      tasks.push({
        pack,
        itemId: item.id,
        url: item.url,
        mode: item.mode,
        estimatedBytes: item.sizeBytes,
        cache,
      });
    }
  }

  const totalBytes = Math.max(
    1,
    tasks.reduce((sum, t) => sum + t.estimatedBytes, 0)
  );
  const totalFiles = tasks.length;
  let completedFiles = 0;
  let downloadedBytes = 0;
  const startedAt = performance.now();

  const report = (packName: string) => {
    const elapsedSec = Math.max(0.25, (performance.now() - startedAt) / 1000);
    onProgress?.({
      currentPackName: packName,
      downloadedBytes: Math.min(downloadedBytes, totalBytes),
      totalBytes,
      completedFiles,
      totalFiles,
      percent: totalFiles > 0 ? Math.min(100, Math.round((completedFiles / totalFiles) * 100)) : 100,
      speedBytesPerSec: downloadedBytes / elapsedSec,
    });
  };

  if (tasks.length > 0) {
    report(tasks[0].pack.name);
  }

  const fetchAndCache = async (task: QueueTask) => {
    try {
      // Skip if already present in cache with matching URL (unless forced by item update)
      const existing = await task.cache.match(task.url);
      if (existing) {
        completedFiles++;
        downloadedBytes += task.estimatedBytes;
        report(task.pack.name);
        return;
      }

      let response: Response | null = null;
      try {
        response = await fetch(task.url, { mode: task.mode });
      } catch {
        if (task.mode === 'cors') {
          response = await fetch(task.url, { mode: 'no-cors' });
        }
      }

      if (response && (response.ok || response.type === 'opaque')) {
        await task.cache.put(task.url, response.clone());
        const cl = Number(response.headers.get('content-length') || '0');
        downloadedBytes += cl > 0 ? cl : task.estimatedBytes;
      } else {
        downloadedBytes += task.estimatedBytes;
      }
    } catch {
      downloadedBytes += task.estimatedBytes;
    } finally {
      completedFiles++;
      report(task.pack.name);
    }
  };

  // Moderate concurrency (6) so the UI thread stays silky smooth while downloading
  const CONCURRENCY = 6;
  let index = 0;
  const worker = async () => {
    while (index < tasks.length) {
      const current = tasks[index++];
      await fetchAndCache(current);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, Math.max(1, tasks.length)) }, () => worker())
  );

  // Update the device's installed resource ledger with all completed packs
  const nextLedger = getInstalledLedger();
  const nowIso = new Date().toISOString();

  for (const delta of deltas) {
    const { pack } = delta;
    const itemVersions: Record<string, string> = {};
    if (pack.items) {
      for (const item of pack.items) {
        itemVersions[item.id] = item.url;
      }
    }
    nextLedger[pack.id] = {
      version: pack.version,
      sizeBytes: pack.sizeBytes,
      installedAt: nowIso,
      itemVersions: Object.keys(itemVersions).length > 0 ? itemVersions : undefined,
    };
  }

  saveInstalledLedger(nextLedger, latestGameVersion);
  try {
    localStorage.setItem('base_warfare_offline_last_cached', nowIso);
    const hasZ3 = Boolean(nextLedger['world-map-satellite-z3']);
    const hasZ2 = Boolean(nextLedger['world-map-satellite-z0-z2']);
    if (hasZ3) localStorage.setItem('base_warfare_offline_max_zoom', '3');
    else if (hasZ2) localStorage.setItem('base_warfare_offline_max_zoom', '2');
  } catch {
    // ignore
  }

  return nextLedger;
}
