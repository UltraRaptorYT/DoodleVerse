import type { Character } from "./events";

export type DeviceCharacter = Character & { controlToken?: string; status?: string };
type Entry = DeviceCharacter & { event: string };

function deviceDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("doodleverse-device", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("characters", { keyPath: ["event", "id"] }).createIndex("event", "event");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function listDeviceCharacters(event: string) {
  const database = await deviceDatabase();
  try {
    return await new Promise<DeviceCharacter[]>((resolve, reject) => {
      const request = database.transaction("characters").objectStore("characters").index("event").getAll(event);
      request.onsuccess = () => resolve(request.result as Entry[]);
      request.onerror = () => reject(request.error);
    });
  } finally {
    database.close();
  }
}

export async function saveDeviceCharacter(event: string, character: DeviceCharacter) {
  const database = await deviceDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction("characters", "readwrite");
      transaction.objectStore("characters").put({ ...character, event } satisfies Entry);
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}
