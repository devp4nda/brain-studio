import type { NoteRecord, VaultIndexPayload } from "./types";

const DB_NAME = "brain-studio-cache";
const DB_VERSION = 1;
const STORE_META = "meta";
const STORE_NOTES = "notes";

export interface CachedIndexRecord {
  key: "index";
  payload: VaultIndexPayload;
  cachedAt: number;
}

export interface CachedNoteRecord {
  path: string;
  note: NoteRecord;
  cachedAt: number;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: "key" });
        }
        if (!db.objectStoreNames.contains(STORE_NOTES)) {
          db.createObjectStore(STORE_NOTES, { keyPath: "path" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function readCachedIndex(): Promise<CachedIndexRecord | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_META, "readonly");
    const req = tx.objectStore(STORE_META).get("index");
    req.onsuccess = () => resolve((req.result as CachedIndexRecord | undefined) ?? null);
    req.onerror = () => resolve(null);
  });
}

export async function writeCachedIndex(payload: VaultIndexPayload): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_META, "readwrite");
    const record: CachedIndexRecord = {
      key: "index",
      payload,
      cachedAt: Date.now(),
    };
    tx.objectStore(STORE_META).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function readCachedNote(notePath: string): Promise<CachedNoteRecord | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NOTES, "readonly");
    const req = tx.objectStore(STORE_NOTES).get(notePath);
    req.onsuccess = () => resolve((req.result as CachedNoteRecord | undefined) ?? null);
    req.onerror = () => resolve(null);
  });
}

export async function writeCachedNote(note: NoteRecord): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NOTES, "readwrite");
    const record: CachedNoteRecord = {
      path: note.path,
      note,
      cachedAt: Date.now(),
    };
    tx.objectStore(STORE_NOTES).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function deleteCachedNote(notePath: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NOTES, "readwrite");
    tx.objectStore(STORE_NOTES).delete(notePath);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}
