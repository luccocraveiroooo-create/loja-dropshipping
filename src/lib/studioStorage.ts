// TikTok Auto-Video Studio - IndexedDB Storage Helper

const DB_NAME = 'TikTokAutoVideoStudioDB';
const DB_VERSION = 1;

export interface BackgroundMedia {
  id: string;
  name: string;
  dataUrl: string;
  type: 'image' | 'video';
  createdAt: number;
}

export interface LogoSettings {
  dataUrl: string;
  position: 'top-center' | 'top-right' | 'top-left' | 'bottom-center' | 'bottom-right' | 'bottom-left';
  size: number; // percentage 10 to 40
  opacity: number; // 0.1 to 1.0
}

export interface StudioPreferences {
  voiceSpeed: number;
  voiceName?: string;
  voicePitch: number;
  subtitleSize: number;
  subtitleHighlightColor: string;
  apiKey?: string;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      return reject(new Error('Window not available'));
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains('backgrounds')) {
        db.createObjectStore('backgrounds', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// Background Media Operations
export async function getAllBackgrounds(): Promise<BackgroundMedia[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('backgrounds', 'readonly');
    const store = tx.objectStore('backgrounds');
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function addBackground(name: string, dataUrl: string, type: 'image' | 'video' = 'image'): Promise<BackgroundMedia> {
  const db = await openDB();
  const item: BackgroundMedia = {
    id: 'bg_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
    name,
    dataUrl,
    type,
    createdAt: Date.now()
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction('backgrounds', 'readwrite');
    const store = tx.objectStore('backgrounds');
    const req = store.add(item);
    req.onsuccess = () => resolve(item);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteBackground(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('backgrounds', 'readwrite');
    const store = tx.objectStore('backgrounds');
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

// Logo Settings
export async function saveLogoSettings(logo: LogoSettings | null): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('settings', 'readwrite');
    const store = tx.objectStore('settings');
    const req = store.put({ key: 'logo_settings', value: logo });
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function getLogoSettings(): Promise<LogoSettings | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('settings', 'readonly');
    const store = tx.objectStore('settings');
    const req = store.get('logo_settings');
    req.onsuccess = () => resolve(req.result ? req.result.value : null);
    req.onerror = () => reject(req.error);
  });
}

// User Preferences
export async function savePreferences(prefs: StudioPreferences): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('settings', 'readwrite');
    const store = tx.objectStore('settings');
    const req = store.put({ key: 'studio_preferences', value: prefs });
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function getPreferences(): Promise<StudioPreferences> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('settings', 'readonly');
    const store = tx.objectStore('settings');
    const req = store.get('studio_preferences');
    req.onsuccess = () => {
      const defaultPrefs: StudioPreferences = {
        voiceSpeed: 1.05,
        voicePitch: 1.0,
        subtitleSize: 64,
        subtitleHighlightColor: '#FFE500',
      };
      resolve(req.result ? { ...defaultPrefs, ...req.result.value } : defaultPrefs);
    };
    req.onerror = () => reject(req.error);
  });
}
