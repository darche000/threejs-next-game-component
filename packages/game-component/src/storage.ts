export type SaveData = Record<string, unknown>;

/**
 * Deliberately in-memory only.
 * This starter avoids localStorage / IndexedDB because local disk is scarce.
 */
let volatileSave: SaveData | null = null;

export function saveToMemory(data: SaveData) {
  volatileSave = data;
}

export function loadFromMemory() {
  return volatileSave;
}

export function clearMemorySave() {
  volatileSave = null;
}
