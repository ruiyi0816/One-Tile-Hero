import type { SaveData } from './types';

const STORAGE_KEY = 'one_tile_hero_save_v1';

export interface KeyValueStorage {
  getStorage(key: string): string | null;
  setStorage(key: string, value: string): void;
}

export const DEFAULT_SAVE: SaveData = {
  bestScore: 0,
  bestFloor: 1,
  totalKills: 0,
  totalRuns: 0,
  muted: false,
};

export function loadSaveData(storage: KeyValueStorage): SaveData {
  try {
    const raw = storage.getStorage(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE };
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      bestScore: typeof parsed.bestScore === 'number' ? parsed.bestScore : 0,
      bestFloor: typeof parsed.bestFloor === 'number' ? parsed.bestFloor : 1,
      totalKills: typeof parsed.totalKills === 'number' ? parsed.totalKills : 0,
      totalRuns: typeof parsed.totalRuns === 'number' ? parsed.totalRuns : 0,
      muted: Boolean(parsed.muted),
    };
  } catch {
    return { ...DEFAULT_SAVE };
  }
}

export function persistSaveData(storage: KeyValueStorage, data: SaveData): void {
  try {
    storage.setStorage(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota or sandbox restrictions gracefully
  }
}
