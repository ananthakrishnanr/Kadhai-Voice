import type { WordTiming } from "./tts";

const DB_NAME = "reading-check-voices";
const DB_VERSION = 1;
const STORE_NAME = "voices";

export interface StoredVoiceEntry {
  cacheKey: string;
  text: string;
  voice: string;
  model: string;
  provider?: "gemini" | "groq" | "sarvam";
  pace?: number;
  audioBase64: string;
  mimeType: string;
  languageUsed: string;
  wordTimings: WordTiming[];
  timingsAvailable: boolean;
  timingsError: string | null;
  generationMs: number | null;
  timingMs: number | null;
  updatedAt: number;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openVoiceDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "cacheKey" });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      request.onblocked = () => {
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

export async function getVoiceFromDb(
  cacheKey: string
): Promise<StoredVoiceEntry | null> {
  const db = await openVoiceDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(cacheKey);
      req.onsuccess = () => {
        const val = req.result as StoredVoiceEntry | undefined;
        resolve(val && val.audioBase64 ? val : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveVoiceToDb(entry: StoredVoiceEntry): Promise<void> {
  const db = await openVoiceDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function updateVoiceTimingsInDb(
  cacheKey: string,
  patch: {
    wordTimings: WordTiming[];
    timingsAvailable: boolean;
    timingsError: string | null;
    timingMs: number | null;
  }
): Promise<void> {
  const db = await openVoiceDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(cacheKey);
      getReq.onsuccess = () => {
        const existing = getReq.result as StoredVoiceEntry | undefined;
        if (!existing) {
          resolve();
          return;
        }
        const updated: StoredVoiceEntry = {
          ...existing,
          wordTimings: patch.wordTimings,
          timingsAvailable: patch.timingsAvailable,
          timingsError: patch.timingsError,
          timingMs: patch.timingMs,
          updatedAt: Date.now(),
        };
        store.put(updated);
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteVoicesFromDb(cacheKeys: string[]): Promise<void> {
  const db = await openVoiceDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      for (const key of cacheKeys) {
        store.delete(key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function listVoicesInDb(): Promise<StoredVoiceEntry[]> {
  const db = await openVoiceDb();
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result)
          ? (req.result as StoredVoiceEntry[])
          : [];
        resolve(rows.filter((row) => Boolean(row && row.cacheKey && row.audioBase64)));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export function isSarvamDbEntry(entry: StoredVoiceEntry): boolean {
  if (entry.provider === "sarvam") return true;
  const keyLower = (entry.cacheKey || "").toLowerCase();
  const modelLower = (entry.model || "").toLowerCase();
  return (
    keyLower.startsWith("sarvam::") ||
    keyLower.startsWith("bulbul:") ||
    modelLower.includes("bulbul")
  );
}

export async function getSavedVoiceByText(
  text: string,
  preferredKeys: string[] = []
): Promise<StoredVoiceEntry | null> {
  const cleanText = text.trim();
  if (!cleanText) return null;

  for (const key of preferredKeys) {
    const entry = await getVoiceFromDb(key);
    if (entry) return entry;
  }

  // Only fall back to legacy/alternate keys for Gemini clips so stale Sarvam clips
  // with an old speaker or pace are never reused.
  const all = await listVoicesInDb();
  return (
    all.find(
      (entry) =>
        (entry.text || "").trim() === cleanText && !isSarvamDbEntry(entry)
    ) ?? null
  );
}
