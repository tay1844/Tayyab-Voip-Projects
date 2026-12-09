import { openDB, type IDBPDatabase } from 'idb';
import type { LocalStorageSummary } from '../types/documents';

const DB_NAME = 'voipvault_local_files_v1';
const STORE_NAME = 'fileBlobs';

interface StoredFileRecord {
  key: string;
  ownerId: string;
  docId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  buffer: ArrayBuffer;
  savedAt: string;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, 1, {
      upgrade(database) {
        if (!database.objectStoreNames.contains(STORE_NAME)) {
          const store = database.createObjectStore(STORE_NAME, { keyPath: 'key' });
          store.createIndex('by_owner', 'ownerId', { unique: false });
        }
      },
    });
  }
  return dbPromise;
}

function makeKey(ownerId: string, docId: string): string {
  return `${ownerId}::${docId}`;
}

export async function saveLocalFileBlob(
  ownerId: string,
  docId: string,
  fileName: string,
  mimeType: string,
  buffer: ArrayBuffer
): Promise<void> {
  const db = await getDb();
  const record: StoredFileRecord = {
    key: makeKey(ownerId, docId),
    ownerId,
    docId,
    fileName,
    mimeType: mimeType || 'application/octet-stream',
    sizeBytes: buffer.byteLength,
    buffer,
    savedAt: new Date().toISOString(),
  };
  await db.put(STORE_NAME, record);
}

export async function getLocalFileBlob(
  ownerId: string,
  docId: string
): Promise<StoredFileRecord | null> {
  const db = await getDb();
  const result = await db.get(STORE_NAME, makeKey(ownerId, docId));
  return (result as StoredFileRecord | undefined) || null;
}

export async function deleteLocalFileBlob(ownerId: string, docId: string): Promise<void> {
  const db = await getDb();
  await db.delete(STORE_NAME, makeKey(ownerId, docId));
}

export async function getLocalStorageSummary(ownerId: string): Promise<LocalStorageSummary> {
  const db = await getDb();
  const tx = db.transaction(STORE_NAME, 'readonly');
  const index = tx.store.index('by_owner');
  const records = (await index.getAll(ownerId)) as StoredFileRecord[];
  const availableIds = new Set<string>();
  let totalBytes = 0;
  for (const rec of records) {
    availableIds.add(rec.docId);
    totalBytes += rec.sizeBytes || rec.buffer?.byteLength || 0;
  }
  return {
    blobCount: records.length,
    totalBytes,
    availableIds,
  };
}

export async function getAllOwnerBlobs(ownerId: string): Promise<StoredFileRecord[]> {
  const db = await getDb();
  const tx = db.transaction(STORE_NAME, 'readonly');
  const index = tx.store.index('by_owner');
  return (await index.getAll(ownerId)) as StoredFileRecord[];
}

export async function clearOwnerBlobs(ownerId: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  const index = tx.store.index('by_owner');
  const keys = await index.getAllKeys(ownerId);
  for (const key of keys) {
    await tx.store.delete(key);
  }
  await tx.done;
}
