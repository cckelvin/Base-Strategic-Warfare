import { COUNTRIES } from './countries';

export const CACHE_NAMES = {
  APP_SHELL: 'base-warfare-app-shell-v1',
  SATELLITE_TILES: 'esri-satellite-tiles',
  REFERENCE_TILES: 'esri-reference-tiles',
  FLAGS: 'flagcdn-flags',
  UNIT_IMAGES: 'unsplash-unit-images',
  DROPBOX_MEDIA: 'dropbox-media-cache',
} as const;

const LAST_CACHED_KEY = 'base_warfare_offline_last_cached';
const CACHED_MAX_ZOOM_KEY = 'base_warfare_offline_max_zoom';

const CORE_LOCAL_ASSETS = [
  '/',
  '/index.html',
  '/icon.svg',
  '/apple-touch-icon.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/1790089900467.png',
];

const UNIT_IMAGE_URLS = [
  'https://images.unsplash.com/photo-1508614589041-895b88991e3e?w=800&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=800&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1517976487507-5b3b4a450710?w=800&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=800&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1519074069444-1ba4ea16e6a1?w=800&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1540959733332-eab4deabeeaf?w=800&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?w=800&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1559628233-eb1b1a45564b?w=800&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1568605117036-5fe5e7bab0b7?w=800&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1579829366248-204fe8413f31?w=800&auto=format&fit=crop&q=80',
];

const SATELLITE_TILE_TEMPLATE = (z: number, y: number, x: number) =>
  `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;

const REFERENCE_TILE_TEMPLATE = (z: number, y: number, x: number) =>
  `https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/${z}/${y}/${x}`;

export interface OfflineCacheProgress {
  phase: string;
  completed: number;
  total: number;
  percent: number;
}

export interface OfflineCacheStats {
  satelliteTiles: number;
  referenceTiles: number;
  flags: number;
  unitImages: number;
  appAssets: number;
  storageUsedMb: number;
  storageQuotaMb: number;
  isPersisted: boolean;
  hasServiceWorker: boolean;
  savedKeysCount: number;
  lastCachedAt: string | null;
  cachedMaxZoom: number;
}

export interface SwStatusState {
  offlineReady: boolean;
  needRefresh: boolean;
}

type SwListener = (state: SwStatusState) => void;

let swState: SwStatusState = {
  offlineReady: false,
  needRefresh: false,
};
let swUpdateFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
const swListeners = new Set<SwListener>();

function emitSwState() {
  swListeners.forEach((listener) => listener(swState));
}

export function setSwOfflineReady() {
  swState = { ...swState, offlineReady: true };
  emitSwState();
}

export function setSwNeedRefresh(updateFn: (reloadPage?: boolean) => Promise<void>) {
  swUpdateFn = updateFn;
  swState = { ...swState, needRefresh: true };
  emitSwState();
}

export function applySwUpdate() {
  if (swUpdateFn) {
    return swUpdateFn(true);
  }
  window.location.reload();
  return Promise.resolve();
}

export function subscribeSwStatus(listener: SwListener): () => void {
  swListeners.add(listener);
  listener(swState);
  return () => {
    swListeners.delete(listener);
  };
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return false;
  }
  try {
    const alreadyPersisted = await navigator.storage.persisted?.();
    if (alreadyPersisted) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

async function cacheSingleUrl(cache: Cache, url: string, mode: RequestMode = 'cors'): Promise<boolean> {
  try {
    const existing = await cache.match(url);
    if (existing) return true;

    const response = await fetch(url, { mode });
    if (response.ok || response.type === 'opaque') {
      await cache.put(url, response.clone());
      return true;
    }
    if (mode === 'cors') {
      const opaqueResp = await fetch(url, { mode: 'no-cors' });
      if (opaqueResp.type === 'opaque' || opaqueResp.ok) {
        await cache.put(url, opaqueResp.clone());
        return true;
      }
    }
  } catch {
    // Fallback to no-cors opaque fetch if CORS blocked while online
    if (mode === 'cors') {
      try {
        const opaqueResp = await fetch(url, { mode: 'no-cors' });
        if (opaqueResp.type === 'opaque' || opaqueResp.ok) {
          await cache.put(url, opaqueResp.clone());
          return true;
        }
      } catch {
        // Offline or unreachable
      }
    }
  }
  return false;
}

async function runPool(
  items: Array<{ cache: Cache; url: string; mode: RequestMode }>,
  concurrency: number,
  onStep: () => void
) {
  let index = 0;
  const worker = async () => {
    while (index < items.length) {
      const current = items[index++];
      await cacheSingleUrl(current.cache, current.url, current.mode);
      onStep();
    }
  };
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);
}

function buildGlobalTileCoords(maxZoom: number): Array<{ z: number; x: number; y: number }> {
  const coords: Array<{ z: number; x: number; y: number }> = [];
  for (let z = 0; z <= maxZoom; z++) {
    const size = Math.pow(2, z);
    for (let x = 0; x < size; x++) {
      for (let y = 0; y < size; y++) {
        coords.push({ z, x, y });
      }
    }
  }
  return coords;
}

export async function getOfflineCacheStats(): Promise<OfflineCacheStats> {
  let satelliteTiles = 0;
  let referenceTiles = 0;
  let flags = 0;
  let unitImages = 0;
  let appAssets = 0;
  let storageUsedMb = 0;
  let storageQuotaMb = 0;
  let isPersisted = false;

  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const [satCache, refCache, flagCache, imgCache, shellCache] = await Promise.all([
        caches.open(CACHE_NAMES.SATELLITE_TILES),
        caches.open(CACHE_NAMES.REFERENCE_TILES),
        caches.open(CACHE_NAMES.FLAGS),
        caches.open(CACHE_NAMES.UNIT_IMAGES),
        caches.open(CACHE_NAMES.APP_SHELL),
      ]);

      const [satKeys, refKeys, flagKeys, imgKeys, shellKeys] = await Promise.all([
        satCache.keys(),
        refCache.keys(),
        flagCache.keys(),
        imgCache.keys(),
        shellCache.keys(),
      ]);

      satelliteTiles = satKeys.length;
      referenceTiles = refKeys.length;
      flags = flagKeys.length;
      unitImages = imgKeys.length;
      appAssets = shellKeys.length;

      // Also include Workbox precache entries in appAssets count
      const allCacheNames = await caches.keys();
      for (const name of allCacheNames) {
        if (name.startsWith('workbox-precache')) {
          const wbCache = await caches.open(name);
          const wbKeys = await wbCache.keys();
          appAssets += wbKeys.length;
        }
      }
    } catch {
      // ignore
    }
  }

  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      if (navigator.storage.persisted) {
        isPersisted = await navigator.storage.persisted();
      }
      if (navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        storageUsedMb = Number(((est.usage || 0) / (1024 * 1024)).toFixed(2));
        storageQuotaMb = Number(((est.quota || 0) / (1024 * 1024)).toFixed(0));
      }
    } catch {
      // ignore
    }
  }

  const hasServiceWorker =
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    !!navigator.serviceWorker.controller;

  let savedKeysCount = 0;
  let lastCachedAt: string | null = null;
  let cachedMaxZoom = 0;
  if (typeof window !== 'undefined' && window.localStorage) {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('base_warfare_')) {
        savedKeysCount++;
      }
    }
    lastCachedAt = localStorage.getItem(LAST_CACHED_KEY);
    cachedMaxZoom = Number(localStorage.getItem(CACHED_MAX_ZOOM_KEY) || '0');
  }

  return {
    satelliteTiles,
    referenceTiles,
    flags,
    unitImages,
    appAssets,
    storageUsedMb,
    storageQuotaMb,
    isPersisted,
    hasServiceWorker,
    savedKeysCount,
    lastCachedAt,
    cachedMaxZoom,
  };
}

export async function cacheEntireGameOffline(
  options: { maxZoom?: number; onProgress?: (progress: OfflineCacheProgress) => void } = {}
): Promise<OfflineCacheStats> {
  const maxZoom = options.maxZoom ?? 3; // zoom 0..3 covers the entire world (85 tiles/layer)
  const onProgress = options.onProgress;

  if (typeof window === 'undefined' || !('caches' in window)) {
    return getOfflineCacheStats();
  }

  // Request persistent storage so the device keeps game data and caches safe
  await requestPersistentStorage();

  const [shellCache, flagCache, imgCache, satCache, refCache] = await Promise.all([
    caches.open(CACHE_NAMES.APP_SHELL),
    caches.open(CACHE_NAMES.FLAGS),
    caches.open(CACHE_NAMES.UNIT_IMAGES),
    caches.open(CACHE_NAMES.SATELLITE_TILES),
    caches.open(CACHE_NAMES.REFERENCE_TILES),
  ]);

  const flagUrls = Array.from(
    new Set([...COUNTRIES.map((c) => c.flagUrl), 'https://flagcdn.com/w80/un.png'])
  );
  const tileCoords = buildGlobalTileCoords(maxZoom);

  const shellTasks = CORE_LOCAL_ASSETS.map((url) => ({ cache: shellCache, url, mode: 'same-origin' as RequestMode }));
  const flagTasks = flagUrls.map((url) => ({ cache: flagCache, url, mode: 'no-cors' as RequestMode }));
  const imageTasks = UNIT_IMAGE_URLS.map((url) => ({ cache: imgCache, url, mode: 'no-cors' as RequestMode }));
  const satTasks = tileCoords.map(({ z, x, y }) => ({
    cache: satCache,
    url: SATELLITE_TILE_TEMPLATE(z, y, x),
    mode: 'cors' as RequestMode,
  }));
  const refTasks = tileCoords.map(({ z, x, y }) => ({
    cache: refCache,
    url: REFERENCE_TILE_TEMPLATE(z, y, x),
    mode: 'cors' as RequestMode,
  }));

  const total =
    shellTasks.length + flagTasks.length + imageTasks.length + satTasks.length + refTasks.length;
  let completed = 0;

  const report = (phase: string) => {
    onProgress?.({
      phase,
      completed,
      total,
      percent: total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 100,
    });
  };

  report('Caching game shell & splash screen...');
  await runPool(shellTasks, 4, () => {
    completed++;
    report('Caching game shell & splash screen...');
  });

  report('Caching sovereign nation flags...');
  await runPool(flagTasks, 8, () => {
    completed++;
    report('Caching sovereign nation flags...');
  });

  report('Caching military unit imagery...');
  await runPool(imageTasks, 6, () => {
    completed++;
    report('Caching military unit imagery...');
  });

  report(`Caching global satellite map (z0–z${maxZoom})...`);
  await runPool(satTasks, 8, () => {
    completed++;
    report(`Caching global satellite map (z0–z${maxZoom})...`);
  });

  report(`Caching world borders & labels (z0–z${maxZoom})...`);
  await runPool(refTasks, 8, () => {
    completed++;
    report(`Caching world borders & labels (z0–z${maxZoom})...`);
  });

  try {
    localStorage.setItem(LAST_CACHED_KEY, new Date().toISOString());
    const prevZoom = Number(localStorage.getItem(CACHED_MAX_ZOOM_KEY) || '0');
    localStorage.setItem(CACHED_MAX_ZOOM_KEY, String(Math.max(prevZoom, maxZoom)));
  } catch {
    // ignore quota errors
  }

  return getOfflineCacheStats();
}

export async function clearMapTileCache(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  await Promise.all([
    caches.delete(CACHE_NAMES.SATELLITE_TILES),
    caches.delete(CACHE_NAMES.REFERENCE_TILES),
    caches.delete('base-warfare-map-tiles-v1'),
  ]);
  try {
    localStorage.removeItem(CACHED_MAX_ZOOM_KEY);
  } catch {
    // ignore
  }
}

export async function autoWarmOfflineCacheIfNeeded(): Promise<void> {
  if (typeof window === 'undefined' || !navigator.onLine) return;
  const stats = await getOfflineCacheStats();
  // Request persistent storage silently on launch
  await requestPersistentStorage();
  // If core world map z0-z2 hasn't been cached yet, quietly warm it in the background
  if (stats.cachedMaxZoom < 2 || stats.flags < 10) {
    await cacheEntireGameOffline({ maxZoom: 2 });
  }
}
