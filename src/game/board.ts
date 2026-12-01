import {
  BOARD_SIZE,
  BOSS_TEMPLATES,
  INITIAL_HERO_HP,
  INITIAL_MAX_SHIELD,
  KILLS_PER_RELIC,
  MONSTER_TEMPLATES,
  SHIELD_CONFIG,
  STEPS_PER_BOSS,
  WEAPON_CONFIG,
  getBossSpeciesForFloor,
} from './config';
import { applyRelicPickup, getRelicStacks, rollRelicChoices } from './relics';
import type {
  BoardEvent,
  BossTile,
  Direction,
  GridPos,
  HeroState,
  MonsterSpecies,
  MonsterTile,
  RelicDefinition,
  RelicId,
  ShieldTier,
  StepOutcome,
  Tile,
  WeaponTier,
} from './types';

export class SeededRng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0 || 0x12345678;
  }

  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  int(min: number, maxInclusive: number): number {
    if (maxInclusive <= min) return min;
    return min + Math.floor(this.next() * (maxInclusive - min + 1));
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)];
  }
}

const DIR_DELTAS: Record<Direction, GridPos> = {
  up: { row: -1, col: 0 },
  down: { row: 1, col: 0 },
  left: { row: 0, col: -1 },
  right: { row: 0, col: 1 },
};

const ORTHO_OFFSETS: readonly GridPos[] = [
  { row: -1, col: 0 },
  { row: 1, col: 0 },
  { row: 0, col: -1 },
  { row: 0, col: 1 },
];

export class DungeonBoard {
  public grid: Tile[][] = [];
  public heroPos: GridPos = { row: 1, col: 1 };
  public hero: HeroState;
  public relicChoices: RelicDefinition[] = [];
  private rng: SeededRng;
  private nextTileId = 1;
  private pendingRelicDraft = false;
  private pendingRelicReason: 'kills' | 'boss' = 'kills';

  constructor(seed = Date.now()) {
    this.rng = new SeededRng(seed);
    this.hero = this.createInitialHero();
    this.reset(seed);
  }

  private createInitialHero(): HeroState {
    return {
      hp: INITIAL_HERO_HP,
      maxHp: INITIAL_HERO_HP,
      shield: 0,
      maxShield: INITIAL_MAX_SHIELD,
      weaponPower: 0,
      weaponTier: null,
      weaponName: '',
      poisonTurns: 0,
      gold: 0,
      greedGoldCarry: 0,
      kills: 0,
      vampireKillCarry: 0,
      score: 0,
      floor: 1,
      stepsOnFloor: 0,
      stepsUntilBoss: STEPS_PER_BOSS,
      bossActive: false,
      relicCharge: 0,
      relics: [],
      turnCount: 0,
    };
  }

  public allocId(): number {
    return this.nextTileId++;
  }

  public reset(seed = Date.now()): void {
    this.rng = new SeededRng(seed);
    this.nextTileId = 1;
    this.hero = this.createInitialHero();
    this.heroPos = { row: 1, col: 1 };
    this.relicChoices = [];
    this.pendingRelicDraft = false;

    const openingTiles: Tile[] = [
      this.createWeaponTile('dagger', 4),
      this.createMonsterTile('slime', 2),
      this.createMonsterTile('slime', 3),
      this.createMonsterTile('skeleton', 4),
      this.createPotionTile(4),
      this.createShieldTile('wood_shield', 3),
      this.createCoinTile(4),
      this.createBombTile(4),
    ];

    for (let i = openingTiles.length - 1; i > 0; i--) {
      const j = this.rng.int(0, i);
      const tmp = openingTiles[i];
      openingTiles[i] = openingTiles[j];
      openingTiles[j] = tmp;
    }

    this.grid = [];
    let cursor = 0;
    for (let r = 0; r < BOARD_SIZE; r++) {
      const row: Tile[] = [];
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (r === 1 && c === 1) {
          row.push({
            id: this.allocId(),
            kind: 'hero',
            name: '一格勇者',
            sprite: 'hero_0',
          });
        } else {
          row.push(openingTiles[cursor++]);
        }
      }
      this.grid.push(row);
    }
  }

  public isInBounds(row: number, col: number): boolean {
    return row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE;
  }

  public getTile(pos: GridPos): Tile {
    return this.grid[pos.row][pos.col];
  }

  public setTile(pos: GridPos, tile: Tile): void {
    this.grid[pos.row][pos.col] = tile;
  }

  public getDirectionTo(target: GridPos): Direction | null {
    const dr = target.row - this.heroPos.row;
    const dc = target.col - this.heroPos.col;
    if (Math.abs(dr) + Math.abs(dc) !== 1) return null;
    if (dr === -1) return 'up';
    if (dr === 1) return 'down';
    if (dc === -1) return 'left';
    return 'right';
  }

  public step(dir: Direction): StepOutcome {
    if (this.hero.hp <= 0) {
      return { moved: false, events: [], triggerRelicDraft: false, gameOver: true };
    }

    const delta = DIR_DELTAS[dir];
    const target: GridPos = {
      row: this.heroPos.row + delta.row,
      col: this.heroPos.col + delta.col,
    };

    if (!this.isInBounds(target.row, target.col)) {
      return { moved: false, events: [], triggerRelicDraft: false, gameOver: false };
    }

    const events: BoardEvent[] = [];
    this.pendingRelicDraft = false;

    const tile = this.getTile(target);
    let shouldSlide = true;

    switch (tile.kind) {
      case 'monster':
        shouldSlide = this.resolveMonsterCombat(tile, target, events);
        break;
      case 'boss':
        shouldSlide = this.resolveBossCombat(tile, target, events);
        break;
      case 'weapon':
        this.resolveWeaponPickup(tile.tier, tile.value, target, events);
        break;
      case 'shield':
        this.resolveShieldPickup(tile.value, target, events);
        break;
      case 'potion':
        this.resolvePotionPickup(tile.value, target, events);
        break;
      case 'poison':
        this.resolvePoisonVial(tile.value, target, events);
        break;
      case 'coin':
        this.grantGold(tile.value, target, events);
        break;
      case 'chest':
        this.resolveChest(tile.tier, target, events);
        break;
      case 'bomb':
        this.triggerBombAt(target, tile.value, new Set<string>(), events);
        break;
      case 'hero':
        return { moved: false, events: [], triggerRelicDraft: false, gameOver: false };
    }

    if (this.hero.hp <= 0) {
      events.push({ type: 'hero_dead', at: { ...this.heroPos } });
      return { moved: true, events, triggerRelicDraft: false, gameOver: true };
    }

    this.hero.turnCount += 1;
    this.hero.stepsOnFloor += 1;
    if (!this.hero.bossActive && this.hero.stepsUntilBoss > 0) {
      this.hero.stepsUntilBoss -= 1;
    }

    if (shouldSlide) {
      this.slideHeroInto(target, dir, events);
    }

    this.tickEndOfTurn(events);

    if (this.hero.hp <= 0) {
      events.push({ type: 'hero_dead', at: { ...this.heroPos } });
      return { moved: true, events, triggerRelicDraft: false, gameOver: true };
    }

    let triggerRelicDraft = false;
    if (this.pendingRelicDraft) {
      triggerRelicDraft = true;
      this.relicChoices = rollRelicChoices(this.hero, () => this.rng.next(), 3);
      events.push({ type: 'relic_ready', reason: this.pendingRelicReason });
    }

    return {
      moved: true,
      events,
      triggerRelicDraft,
      gameOver: false,
    };
  }

  public chooseRelic(id: RelicId): BoardEvent[] {
    const events: BoardEvent[] = [];
    applyRelicPickup(this.hero, id, this.heroPos, events);
    this.relicChoices = [];
    this.pendingRelicDraft = false;
    return events;
  }

  private resolveMonsterCombat(
    monster: MonsterTile,
    target: GridPos,
    events: BoardEvent[],
  ): boolean {
    if (this.hero.weaponPower > 0) {
      const { damage, durabilityCost, isCrit } = this.computeWeaponStrike(monster.hp);
      monster.hp -= damage;
      this.hero.weaponPower = Math.max(0, this.hero.weaponPower - durabilityCost);

      events.push({
        type: 'damage',
        at: { ...target },
        amount: damage,
        source: isCrit ? 'crit' : 'weapon',
        target: 'enemy',
      });

      if (this.hero.weaponPower === 0) {
        const survivedBeforeBreak = monster.hp > 0;
        this.handleWeaponBreak(events);
        if (survivedBeforeBreak && monster.hp <= 0) {
          events.push({ type: 'lunge', from: { ...this.heroPos }, to: { ...target } });
          return false;
        }
      }

      if (monster.hp > 0) {
        events.push({ type: 'lunge', from: { ...this.heroPos }, to: { ...target } });
        return false;
      }

      this.handleEnemyKilled(monster, target, true, events);
      return true;
    }

    // Bare-hand clash: shield absorbs first, overflow reduces HP, monster dies if hero survives
    const pierce = monster.species === 'bat' ? 1 : 0;
    const shieldable = Math.max(0, monster.hp - pierce);
    this.applyDamageToHero(shieldable, pierce, 'clash', events, target);

    if (this.hero.hp <= 0) {
      return false;
    }

    if (monster.species === 'spider') {
      this.hero.poisonTurns = Math.max(this.hero.poisonTurns, 2);
      events.push({ type: 'poison_apply', at: { ...target }, turns: 2 });
    }

    monster.hp = 0;
    this.handleEnemyKilled(monster, target, true, events);
    return true;
  }

  private resolveBossCombat(boss: BossTile, target: GridPos, events: BoardEvent[]): boolean {
    if (this.hero.weaponPower > 0) {
      const { damage, durabilityCost, isCrit } = this.computeWeaponStrike(boss.hp);
      boss.hp -= damage;
      this.hero.weaponPower = Math.max(0, this.hero.weaponPower - durabilityCost);

      events.push({
        type: 'damage',
        at: { ...target },
        amount: damage,
        source: isCrit ? 'crit' : 'weapon',
        target: 'enemy',
      });

      if (this.hero.weaponPower === 0) {
        const survivedBeforeBreak = boss.hp > 0;
        this.handleWeaponBreak(events);
        if (survivedBeforeBreak && boss.hp <= 0) {
          events.push({ type: 'lunge', from: { ...this.heroPos }, to: { ...target } });
          return false;
        }
      }

      if (boss.hp > 0) {
        events.push({ type: 'lunge', from: { ...this.heroPos }, to: { ...target } });
        return false;
      }

      this.handleEnemyKilled(boss, target, true, events);
      return true;
    }

    // Bare-hand Boss clash: exchange boss.atk damage so Boss fights are multi-turn puzzles
    const clashDmg = Math.min(boss.hp, boss.atk);
    this.applyDamageToHero(clashDmg, 0, 'clash', events, target);

    if (this.hero.hp <= 0) {
      return false;
    }

    boss.hp = Math.max(0, boss.hp - clashDmg);
    events.push({
      type: 'damage',
      at: { ...target },
      amount: clashDmg,
      source: 'clash',
      target: 'enemy',
    });

    if (boss.hp > 0) {
      events.push({ type: 'lunge', from: { ...this.heroPos }, to: { ...target } });
      return false;
    }

    this.handleEnemyKilled(boss, target, true, events);
    return true;
  }

  private computeWeaponStrike(targetHp: number): {
    damage: number;
    durabilityCost: number;
    isCrit: boolean;
  } {
    const critStacks = getRelicStacks(this.hero, 'crit_rune');
    const critChance = Math.min(0.75, critStacks * 0.3);
    const isCrit = critChance > 0 && this.rng.next() < critChance;

    if (isCrit) {
      const maxPotential = this.hero.weaponPower * 2;
      const damage = Math.min(targetHp, maxPotential);
      const durabilityCost = Math.min(this.hero.weaponPower, Math.ceil(damage / 2));
      return { damage, durabilityCost, isCrit: true };
    }

    const damage = Math.min(targetHp, this.hero.weaponPower);
    return { damage, durabilityCost: damage, isCrit: false };
  }

  private handleWeaponBreak(events: BoardEvent[]): void {
    this.hero.weaponTier = null;
    this.hero.weaponName = '';
    events.push({ type: 'weapon_break', at: { ...this.heroPos } });

    const bootsStacks = getRelicStacks(this.hero, 'swift_boots');
    if (bootsStacks > 0) {
      const shockDmg = 2 * bootsStacks;
      for (const offset of ORTHO_OFFSETS) {
        const nr = this.heroPos.row + offset.row;
        const nc = this.heroPos.col + offset.col;
        if (!this.isInBounds(nr, nc)) continue;
        this.damageIndirectEnemy({ row: nr, col: nc }, shockDmg, 'shockwave', events);
      }
    }
  }

  private applyDamageToHero(
    shieldableDmg: number,
    pierceDmg: number,
    source: 'clash' | 'poison',
    events: BoardEvent[],
    excludeThornTarget?: GridPos,
  ): void {
    let absorbed = 0;
    let remaining = shieldableDmg;

    if (remaining > 0 && this.hero.shield > 0) {
      absorbed = Math.min(this.hero.shield, remaining);
      this.hero.shield -= absorbed;
      remaining -= absorbed;
      events.push({ type: 'shield', at: { ...this.heroPos }, amount: absorbed, blocked: true });
    }

    const totalHpLoss = remaining + pierceDmg;
    if (totalHpLoss > 0) {
      this.hero.hp = Math.max(0, this.hero.hp - totalHpLoss);
      events.push({
        type: 'damage',
        at: { ...this.heroPos },
        amount: totalHpLoss,
        source,
        target: 'hero',
      });
    }

    if (absorbed > 0) {
      const thornStacks = getRelicStacks(this.hero, 'thorn_mail');
      if (thornStacks > 0) {
        const enemies = this.findEnemyPositions().filter(
          (pos) =>
            !excludeThornTarget ||
            pos.row !== excludeThornTarget.row ||
            pos.col !== excludeThornTarget.col,
        );
        if (enemies.length > 0) {
          const picked = this.rng.pick(enemies);
          this.damageIndirectEnemy(picked, 2 * thornStacks, 'thorn', events);
        }
      }
    }
  }

  private damageIndirectEnemy(
    pos: GridPos,
    amount: number,
    source: 'bomb' | 'thorn' | 'imp' | 'shockwave',
    events: BoardEvent[],
  ): void {
    const tile = this.getTile(pos);
    if (tile.kind !== 'monster' && tile.kind !== 'boss') return;
    if (tile.hp <= 0) return;

    tile.hp = Math.max(0, tile.hp - amount);
    events.push({
      type: 'damage',
      at: { ...pos },
      amount,
      source,
      target: 'enemy',
    });

    if (tile.hp <= 0) {
      this.handleEnemyKilled(tile, pos, false, events);
    }
  }

  private handleEnemyKilled(
    enemy: MonsterTile | BossTile,
    pos: GridPos,
    heroMovingHere: boolean,
    events: BoardEvent[],
  ): void {
    const isBoss = enemy.kind === 'boss';
    this.hero.kills += 1;
    this.hero.score += isBoss ? 150 * this.hero.floor : 15 + this.hero.floor * 5;

    events.push({
      type: 'kill',
      at: { ...pos },
      isBoss,
      species: enemy.species,
      sprite: enemy.sprite,
    });

    this.grantGold(enemy.goldDrop, pos, events);

    // Vampire Fang relic: every 2 kills -> +1 HP per stack
    const vampStacks = getRelicStacks(this.hero, 'vampire_fang');
    if (vampStacks > 0) {
      this.hero.vampireKillCarry += 1;
      if (this.hero.vampireKillCarry >= 2) {
        this.hero.vampireKillCarry -= 2;
        const before = this.hero.hp;
        this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + vampStacks);
        if (this.hero.hp > before) {
          events.push({
            type: 'heal',
            at: { ...this.heroPos },
            amount: this.hero.hp - before,
          });
        }
      }
    }

    // Relic charge from kills
    this.hero.relicCharge += isBoss ? 0 : 1;
    if (!isBoss && this.hero.relicCharge >= KILLS_PER_RELIC) {
      this.hero.relicCharge -= KILLS_PER_RELIC;
      this.pendingRelicDraft = true;
      this.pendingRelicReason = 'kills';
    }

    // Fire Imp death splash
    if (enemy.kind === 'monster' && enemy.species === 'fire_imp') {
      events.push({ type: 'explosion', at: { ...pos }, fullBoard: false });
      for (const offset of ORTHO_OFFSETS) {
        const nr = pos.row + offset.row;
        const nc = pos.col + offset.col;
        if (!this.isInBounds(nr, nc)) continue;
        this.damageIndirectEnemy({ row: nr, col: nc }, 2, 'imp', events);
      }
    }

    // Replace indirect kill tile with loot so grid stays populated
    if (!heroMovingHere) {
      let replacement: Tile;
      if (isBoss) {
        replacement = this.createChestTile(this.hero.floor + 1);
      } else if (enemy.species === 'golem') {
        replacement = this.createChestTile(this.hero.floor);
      } else {
        replacement = this.createCoinTile(Math.max(3, enemy.goldDrop));
      }
      this.setTile(pos, replacement);
      events.push({ type: 'spawn', tileId: replacement.id, at: { ...pos }, kind: replacement.kind });
    } else if (enemy.kind === 'monster' && enemy.species === 'golem') {
      // Direct kill of Golem grants bonus immediate chest reward
      this.resolveChest(this.hero.floor, pos, events);
    }

    if (isBoss) {
      this.hero.bossActive = false;
      this.hero.floor += 1;
      this.hero.stepsOnFloor = 0;
      this.hero.stepsUntilBoss = STEPS_PER_BOSS;
      this.pendingRelicDraft = true;
      this.pendingRelicReason = 'boss';
      events.push({ type: 'floor_clear', newFloor: this.hero.floor });
    }
  }

  private resolveWeaponPickup(
    tier: WeaponTier,
    baseValue: number,
    at: GridPos,
    events: BoardEvent[],
  ): void {
    const whetstoneStacks = getRelicStacks(this.hero, 'whetstone');
    const boosted = baseValue + whetstoneStacks * 2;
    const cfg = WEAPON_CONFIG[tier];

    if (boosted > this.hero.weaponPower) {
      this.hero.weaponPower = boosted;
      this.hero.weaponTier = tier;
      this.hero.weaponName = cfg.name;
      events.push({ type: 'equip', at: { ...at }, power: boosted, sharpened: false });
    } else {
      const bonus = 1 + whetstoneStacks;
      this.hero.weaponPower += bonus;
      events.push({ type: 'equip', at: { ...at }, power: this.hero.weaponPower, sharpened: true });
    }
    this.hero.score += 10;
  }

  private resolveShieldPickup(baseValue: number, at: GridPos, events: BoardEvent[]): void {
    const bulwarkStacks = getRelicStacks(this.hero, 'bulwark');
    const gain = baseValue + bulwarkStacks;
    const before = this.hero.shield;
    this.hero.shield = Math.min(this.hero.maxShield, this.hero.shield + gain);
    const actual = this.hero.shield - before;
    events.push({ type: 'shield', at: { ...at }, amount: actual > 0 ? actual : gain, blocked: false });
    this.hero.score += 8;
  }

  private resolvePotionPickup(baseValue: number, at: GridPos, events: BoardEvent[]): void {
    const alchemistStacks = getRelicStacks(this.hero, 'alchemist');
    const healAmount = baseValue + alchemistStacks * 2;
    const wasPoisoned = this.hero.poisonTurns > 0;
    this.hero.poisonTurns = 0;

    const before = this.hero.hp;
    this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + healAmount);
    const actual = this.hero.hp - before;
    events.push({
      type: 'heal',
      at: { ...at },
      amount: actual > 0 ? actual : healAmount,
      cleansed: wasPoisoned,
    });
    this.hero.score += 6;
  }

  private resolvePoisonVial(baseDmg: number, at: GridPos, events: BoardEvent[]): void {
    const alchemistStacks = getRelicStacks(this.hero, 'alchemist');
    if (alchemistStacks > 0) {
      const heal = 3 * alchemistStacks;
      const before = this.hero.hp;
      this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + heal);
      events.push({
        type: 'heal',
        at: { ...at },
        amount: Math.max(0, this.hero.hp - before) || heal,
      });
      return;
    }

    this.applyDamageToHero(0, baseDmg, 'poison', events);
  }

  private grantGold(baseAmount: number, at: GridPos, events: BoardEvent[]): void {
    const greedStacks = getRelicStacks(this.hero, 'greed_emblem');
    const amount = Math.round(baseAmount * (1 + 0.5 * greedStacks));
    this.hero.gold += amount;
    this.hero.score += amount * 3;
    events.push({ type: 'gold', at: { ...at }, amount });

    if (greedStacks > 0) {
      this.hero.greedGoldCarry += amount;
      while (this.hero.greedGoldCarry >= 20) {
        this.hero.greedGoldCarry -= 20;
        const shieldGain = 2 * greedStacks;
        const before = this.hero.shield;
        this.hero.shield = Math.min(this.hero.maxShield, this.hero.shield + shieldGain);
        if (this.hero.shield > before) {
          events.push({
            type: 'shield',
            at: { ...this.heroPos },
            amount: this.hero.shield - before,
            blocked: false,
          });
        }
      }
    }
  }

  private resolveChest(tier: number, at: GridPos, events: BoardEvent[]): void {
    const roll = this.rng.next();
    if (roll < 0.38) {
      const weaponTier: WeaponTier = tier >= 2 ? 'flame_blade' : 'iron_sword';
      const power = WEAPON_CONFIG[weaponTier].basePower + Math.floor(tier * 0.8);
      this.resolveWeaponPickup(weaponTier, power, at, events);
      events.push({ type: 'chest_open', at: { ...at }, rewardText: `${WEAPON_CONFIG[weaponTier].name}!` });
    } else if (roll < 0.68) {
      const shieldVal = 4 + Math.min(3, tier);
      this.resolveShieldPickup(shieldVal, at, events);
      events.push({ type: 'chest_open', at: { ...at }, rewardText: `秘银护盾 +${shieldVal}` });
    } else {
      const goldVal = 12 + tier * 5;
      this.grantGold(goldVal, at, events);
      events.push({ type: 'chest_open', at: { ...at }, rewardText: `宝藏 +${goldVal}G` });
    }
  }

  private triggerBombAt(
    origin: GridPos,
    baseDamage: number,
    visited: Set<string>,
    events: BoardEvent[],
  ): void {
    const key = `${origin.row},${origin.col}`;
    if (visited.has(key)) return;
    visited.add(key);

    const pyroStacks = getRelicStacks(this.hero, 'pyromaniac');
    const fullBoard = pyroStacks > 0;
    const damage = baseDamage + pyroStacks * 3;
    events.push({ type: 'explosion', at: { ...origin }, fullBoard });

    const targets: GridPos[] = [];
    if (fullBoard) {
      for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          if (r === origin.row && c === origin.col) continue;
          targets.push({ row: r, col: c });
        }
      }
    } else {
      for (const offset of ORTHO_OFFSETS) {
        const nr = origin.row + offset.row;
        const nc = origin.col + offset.col;
        if (this.isInBounds(nr, nc)) {
          targets.push({ row: nr, col: nc });
        }
      }
    }

    for (const pos of targets) {
      const neighbor = this.getTile(pos);
      if (neighbor.kind === 'monster' || neighbor.kind === 'boss') {
        this.damageIndirectEnemy(pos, damage, 'bomb', events);
      } else if (neighbor.kind === 'bomb') {
        const chainedDamage = neighbor.value;
        const coin = this.createCoinTile(4);
        this.setTile(pos, coin);
        events.push({ type: 'spawn', tileId: coin.id, at: { ...pos }, kind: coin.kind });
        this.triggerBombAt(pos, chainedDamage, visited, events);
      }
    }
  }

  private slideHeroInto(target: GridPos, dir: Direction, events: BoardEvent[]): void {
    const from = { ...this.heroPos };
    const heroTile = this.getTile(from);
    const delta = DIR_DELTAS[dir];

    // Move Hero into target
    this.setTile(target, heroTile);
    this.heroPos = { ...target };
    events.push({ type: 'slide', tileId: heroTile.id, from, to: { ...target } });

    // Shift trailing tiles along dir toward `from`
    let curr: GridPos = { ...from };
    while (true) {
      const prev: GridPos = {
        row: curr.row - delta.row,
        col: curr.col - delta.col,
      };
      if (!this.isInBounds(prev.row, prev.col)) {
        const spawned = this.spawnNextTile(curr, events);
        this.setTile(curr, spawned);
        events.push({ type: 'spawn', tileId: spawned.id, at: { ...curr }, kind: spawned.kind });
        break;
      }

      const trailing = this.getTile(prev);
      this.setTile(curr, trailing);
      events.push({ type: 'slide', tileId: trailing.id, from: prev, to: { ...curr } });
      curr = prev;
    }
  }

  private tickEndOfTurn(events: BoardEvent[]): void {
    // 1. Hero poison damage
    if (this.hero.poisonTurns > 0) {
      this.hero.poisonTurns -= 1;
      this.applyDamageToHero(0, 1, 'poison', events);
      if (this.hero.hp <= 0) return;
    }

    // 2. Active Boss periodic skill
    const bossPos = this.findBossPosition();
    if (!bossPos) return;
    const boss = this.getTile(bossPos);
    if (boss.kind !== 'boss') return;

    boss.skillCooldown -= 1;
    if (boss.skillCooldown > 0) return;
    boss.skillCooldown = boss.maxSkillCooldown;

    if (boss.species === 'king_slime') {
      const coinPos = this.findRandomTileOfKinds(['coin', 'poison']);
      if (coinPos) {
        const mini = this.createMonsterTile('slime', 2 + Math.floor(this.hero.floor / 2));
        this.setTile(coinPos, mini);
        events.push({ type: 'spawn', tileId: mini.id, at: coinPos, kind: 'monster' });
        events.push({ type: 'boss_skill', at: bossPos, label: '分裂史莱姆!' });
      } else {
        boss.hp = Math.min(boss.maxHp, boss.hp + 2);
        events.push({ type: 'boss_skill', at: bossPos, label: '粘液回复 +2' });
      }
    } else if (boss.species === 'bone_lord') {
      const heal = 2 + Math.floor(this.hero.floor / 3);
      boss.hp = Math.min(boss.maxHp, boss.hp + heal);
      events.push({ type: 'boss_skill', at: bossPos, label: `骸骨再生 +${heal}` });
    } else if (boss.species === 'abyss_reaper') {
      const targetPos = this.findRandomTileOfKinds(['coin', 'potion', 'shield']);
      if (targetPos) {
        const vial = this.createPoisonTile(2);
        this.setTile(targetPos, vial);
        events.push({ type: 'spawn', tileId: vial.id, at: targetPos, kind: 'poison' });
        events.push({ type: 'boss_skill', at: bossPos, label: '腐毒污染!' });
      } else {
        this.hero.poisonTurns = Math.max(this.hero.poisonTurns, 1);
        events.push({ type: 'poison_apply', at: { ...this.heroPos }, turns: 1 });
        events.push({ type: 'boss_skill', at: bossPos, label: '死神诅咒!' });
      }
    }
  }

  private spawnNextTile(at: GridPos, events: BoardEvent[]): Tile {
    if (!this.hero.bossActive && this.hero.stepsUntilBoss <= 0) {
      const boss = this.createBossTile(this.hero.floor);
      this.hero.bossActive = true;
      events.push({ type: 'boss_spawn', at: { ...at }, name: boss.name });
      return boss;
    }

    const counts = this.countBoardKinds();
    const monsterRatioHigh = counts.monster >= 5;
    const needUtility = counts.potion + counts.weapon + counts.shield === 0;
    const allowPoison = this.hero.floor >= 2 && counts.poison < 1;
    const allowBomb = counts.bomb < 2;

    if (needUtility) {
      const roll = this.rng.next();
      if (roll < 0.4) return this.rollWeaponTile();
      if (roll < 0.72) return this.rollPotionTile();
      return this.rollShieldTile();
    }

    const roll = this.rng.next();
    if (!monsterRatioHigh && roll < 0.44) {
      return this.rollMonsterTile();
    }
    if (roll < 0.6) {
      return this.rollWeaponTile();
    }
    if (roll < 0.72) {
      return this.rollShieldTile();
    }
    if (roll < 0.84) {
      return this.rollPotionTile();
    }
    if (roll < 0.91) {
      return this.createCoinTile(this.rng.int(3, 5 + this.hero.floor * 2));
    }
    if (roll < 0.95 && allowBomb) {
      return this.createBombTile(4 + this.hero.floor);
    }
    if (roll < 0.98) {
      return this.createChestTile(this.hero.floor);
    }
    if (allowPoison) {
      return this.createPoisonTile(2);
    }
    return this.createCoinTile(4 + this.hero.floor);
  }

  private countBoardKinds(): Record<string, number> {
    const counts: Record<string, number> = {
      monster: 0,
      weapon: 0,
      shield: 0,
      potion: 0,
      bomb: 0,
      poison: 0,
    };
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const k = this.grid[r][c].kind;
        if (k in counts) counts[k] += 1;
      }
    }
    return counts;
  }

  private findEnemyPositions(): GridPos[] {
    const list: GridPos[] = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const k = this.grid[r][c].kind;
        if (k === 'monster' || k === 'boss') {
          list.push({ row: r, col: c });
        }
      }
    }
    return list;
  }

  private findBossPosition(): GridPos | null {
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (this.grid[r][c].kind === 'boss') return { row: r, col: c };
      }
    }
    return null;
  }

  private findRandomTileOfKinds(kinds: readonly Tile['kind'][]): GridPos | null {
    const candidates: GridPos[] = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (kinds.includes(this.grid[r][c].kind)) {
          candidates.push({ row: r, col: c });
        }
      }
    }
    if (candidates.length === 0) return null;
    return this.rng.pick(candidates);
  }

  private rollMonsterTile(): MonsterTile {
    const available = (Object.values(MONSTER_TEMPLATES) as Array<
      (typeof MONSTER_TEMPLATES)[MonsterSpecies]
    >).filter((t) => t.minFloor <= this.hero.floor);
    const totalWeight = available.reduce((acc, t) => acc + t.weight, 0);
    let r = this.rng.next() * totalWeight;
    let chosen = available[0];
    for (const tpl of available) {
      r -= tpl.weight;
      if (r <= 0) {
        chosen = tpl;
        break;
      }
    }
    const hp =
      chosen.baseHp +
      (this.hero.floor - 1) * chosen.hpPerFloor +
      this.rng.int(0, chosen.hpVariance);
    return this.createMonsterTile(chosen.species, hp);
  }

  public createMonsterTile(species: MonsterSpecies, hp: number): MonsterTile {
    const tpl = MONSTER_TEMPLATES[species];
    return {
      id: this.allocId(),
      kind: 'monster',
      species,
      name: tpl.name,
      sprite: species,
      hp,
      maxHp: hp,
      goldDrop: tpl.goldDrop + Math.floor((this.hero.floor - 1) * 1.5),
      tag: tpl.tag,
    };
  }

  public createBossTile(floor: number): BossTile {
    const species = getBossSpeciesForFloor(floor);
    const tpl = BOSS_TEMPLATES[species];
    const endlessBonus = Math.max(0, floor - 3);
    const hp = tpl.baseHp + endlessBonus * 10;
    const atk = tpl.baseAtk + endlessBonus;
    return {
      id: this.allocId(),
      kind: 'boss',
      species,
      name: floor > 3 ? `深渊·${tpl.name}` : tpl.name,
      sprite: species,
      hp,
      maxHp: hp,
      atk,
      goldDrop: tpl.goldDrop + endlessBonus * 15,
      skillCooldown: tpl.skillCooldown,
      maxSkillCooldown: tpl.skillCooldown,
    };
  }

  private rollWeaponTile(): Tile {
    const roll = this.rng.next();
    let tier: WeaponTier = 'dagger';
    if (this.hero.floor >= 2 && roll > 0.72) {
      tier = 'flame_blade';
    } else if (roll > 0.35) {
      tier = 'iron_sword';
    }
    const base = WEAPON_CONFIG[tier].basePower;
    const value = base + Math.floor((this.hero.floor - 1) * 0.8) + this.rng.int(0, 1);
    return this.createWeaponTile(tier, value);
  }

  public createWeaponTile(tier: WeaponTier, value: number): Tile {
    return {
      id: this.allocId(),
      kind: 'weapon',
      tier,
      name: WEAPON_CONFIG[tier].name,
      sprite: tier,
      value,
    };
  }

  private rollShieldTile(): Tile {
    const tier: ShieldTier =
      this.hero.floor >= 2 && this.rng.next() > 0.45 ? 'knight_shield' : 'wood_shield';
    const value = SHIELD_CONFIG[tier].baseValue + this.rng.int(0, Math.min(2, this.hero.floor - 1));
    return this.createShieldTile(tier, value);
  }

  public createShieldTile(tier: ShieldTier, value: number): Tile {
    return {
      id: this.allocId(),
      kind: 'shield',
      tier,
      name: SHIELD_CONFIG[tier].name,
      sprite: tier,
      value,
    };
  }

  private rollPotionTile(): Tile {
    const value = this.rng.int(3, 5) + Math.floor((this.hero.floor - 1) / 2);
    return this.createPotionTile(value);
  }

  public createPotionTile(value: number): Tile {
    return {
      id: this.allocId(),
      kind: 'potion',
      name: '生命药水',
      sprite: 'potion',
      value,
    };
  }

  public createPoisonTile(value: number): Tile {
    return {
      id: this.allocId(),
      kind: 'poison',
      name: '剧毒药瓶',
      sprite: 'poison',
      value,
    };
  }

  public createCoinTile(value: number): Tile {
    return {
      id: this.allocId(),
      kind: 'coin',
      name: '地牢金币',
      sprite: 'coin',
      value,
    };
  }

  public createChestTile(tier: number): Tile {
    return {
      id: this.allocId(),
      kind: 'chest',
      name: '古旧宝箱',
      sprite: 'chest',
      tier,
    };
  }

  public createBombTile(value: number): Tile {
    return {
      id: this.allocId(),
      kind: 'bomb',
      name: '黑火药桶',
      sprite: 'bomb',
      value,
    };
  }
}
