import { ALL_RELIC_IDS, RELIC_CATALOG } from './config';
import type { BoardEvent, GridPos, HeroState, RelicDefinition, RelicId } from './types';

export function getRelicStacks(hero: HeroState, id: RelicId): number {
  let count = 0;
  for (const r of hero.relics) {
    if (r === id) count += 1;
  }
  return count;
}

export function getUniqueRelics(hero: HeroState): Array<{ def: RelicDefinition; stacks: number }> {
  const map = new Map<RelicId, number>();
  for (const id of hero.relics) {
    map.set(id, (map.get(id) ?? 0) + 1);
  }
  const result: Array<{ def: RelicDefinition; stacks: number }> = [];
  for (const [id, stacks] of map.entries()) {
    result.push({ def: RELIC_CATALOG[id], stacks });
  }
  return result;
}

export function rollRelicChoices(
  hero: HeroState,
  nextRandom: () => number,
  count = 3,
): RelicDefinition[] {
  const eligible = ALL_RELIC_IDS.filter(
    (id) => getRelicStacks(hero, id) < RELIC_CATALOG[id].maxStacks,
  );
  const pool = eligible.length >= count ? [...eligible] : [...ALL_RELIC_IDS];

  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(nextRandom() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  return pool.slice(0, count).map((id) => RELIC_CATALOG[id]);
}

export function applyRelicPickup(
  hero: HeroState,
  id: RelicId,
  heroPos: GridPos,
  events: BoardEvent[],
): void {
  hero.relics.push(id);
  hero.score += 35;

  if (id === 'vitality_chalice') {
    hero.maxHp += 3;
    const before = hero.hp;
    hero.hp = Math.min(hero.maxHp, hero.hp + 4);
    const healed = hero.hp - before;
    events.push({ type: 'heal', at: { ...heroPos }, amount: Math.max(healed, 3) });
  } else if (id === 'bulwark') {
    hero.maxShield += 4;
    const before = hero.shield;
    hero.shield = Math.min(hero.maxShield, hero.shield + 2);
    const gained = hero.shield - before;
    if (gained > 0) {
      events.push({ type: 'shield', at: { ...heroPos }, amount: gained });
    }
  } else if (id === 'whetstone' && hero.weaponPower > 0) {
    hero.weaponPower += 2;
    events.push({ type: 'equip', at: { ...heroPos }, power: hero.weaponPower, sharpened: true });
  }
}
