import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Trip } from '../types';

interface LorgaTripDB extends DBSchema {
  trips: {
    key: string;
    value: Trip;
  };
}

const DB_NAME = 'lorgatrip-db';
const DB_VERSION = 1;
const STORE_NAME = 'trips';

let dbPromise: Promise<IDBPDatabase<LorgaTripDB>> | null = null;

function getDb(): Promise<IDBPDatabase<LorgaTripDB>> {
  if (!dbPromise) {
    dbPromise = openDB<LorgaTripDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export async function getAllTrips(): Promise<Trip[]> {
  const db = await getDb();
  const trips = await db.getAll(STORE_NAME);
  return trips.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getTrip(id: string): Promise<Trip | undefined> {
  const db = await getDb();
  return db.get(STORE_NAME, id);
}

export async function saveTrip(trip: Trip): Promise<void> {
  const db = await getDb();
  await db.put(STORE_NAME, trip);
}

export async function deleteTrip(id: string): Promise<void> {
  const db = await getDb();
  await db.delete(STORE_NAME, id);
}

export async function replaceAllTrips(trips: Trip[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  await tx.store.clear();
  for (const trip of trips) {
    await tx.store.put(trip);
  }
  await tx.done;
}

export async function mergeTrips(trips: Trip[]): Promise<number> {
  const db = await getDb();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  let count = 0;
  for (const trip of trips) {
    await tx.store.put(trip);
    count += 1;
  }
  await tx.done;
  return count;
}
