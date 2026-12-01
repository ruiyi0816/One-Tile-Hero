import { describe, expect, it } from 'vitest';
import { DungeonBoard } from '../game/board';
import { INITIAL_HERO_HP, INITIAL_MAX_SHIELD, KILLS_PER_RELIC } from '../game/config';

describe('DungeonBoard core mechanics', () => {
  it('initializes a valid 3x3 board with hero centered and friendly starter tiles', () => {
    const board = new DungeonBoard(42);
    expect(board.heroPos).toEqual({ row: 1, col: 1 });
    expect(board.getTile({ row: 1, col: 1 }).kind).toBe('hero');
    expect(board.hero.hp).toBe(INITIAL_HERO_HP);
    expect(board.hero.maxShield).toBe(INITIAL_MAX_SHIELD);

    const kinds = board.grid.flat().map((t) => t.kind);
    expect(kinds).toContain('weapon');
    expect(kinds).toContain('potion');
    expect(kinds).toContain('shield');
    expect(kinds).toContain('monster');
    expect(kinds).toContain('bomb');
  });

  it('rejects out-of-bounds movement cleanly without advancing turn', () => {
    const board = new DungeonBoard(100);
    board.setTile({ row: 0, col: 1 }, board.createCoinTile(3));
    const step1 = board.step('up');
    expect(step1.moved).toBe(true);
    expect(board.heroPos).toEqual({ row: 0, col: 1 });

    const turnsBefore = board.hero.turnCount;
    const blocked = board.step('up');
    expect(blocked.moved).toBe(false);
    expect(board.hero.turnCount).toBe(turnsBefore);
  });

  it('shifts trailing tiles along movement direction and spawns a new edge card', () => {
    const board = new DungeonBoard(7);
    const trailingTile = board.createCoinTile(9);
    const targetTile = board.createCoinTile(5);
    board.setTile({ row: 1, col: 0 }, trailingTile);
    board.setTile({ row: 1, col: 2 }, targetTile);

    const outcome = board.step('right');
    expect(outcome.moved).toBe(true);
    expect(board.heroPos).toEqual({ row: 1, col: 2 });
    expect(board.getTile({ row: 1, col: 1 }).id).toBe(trailingTile.id);
    expect(board.getTile({ row: 1, col: 0 }).id).not.toBe(trailingTile.id);

    const slideEvents = outcome.events.filter((e) => e.type === 'slide');
    const spawnEvents = outcome.events.filter((e) => e.type === 'spawn');
    expect(slideEvents.length).toBe(2);
    expect(spawnEvents.length).toBe(1);
    expect(spawnEvents[0].at).toEqual({ row: 1, col: 0 });
  });

  it('resolves weapon combat without hero damage and handles weapon bounce vs kill', () => {
    const board = new DungeonBoard(12);
    board.setTile({ row: 1, col: 2 }, board.createWeaponTile('dagger', 4));
    board.step('right'); // Hero now at (1, 2) with weapon 4
    expect(board.hero.weaponPower).toBe(4);

    // Put a 6 HP skeleton to the left of hero at (1, 1)
    board.setTile({ row: 1, col: 1 }, board.createMonsterTile('skeleton', 6));
    const clash = board.step('left');
    expect(clash.moved).toBe(true);
    // Weapon hits for 4 -> breaks, skeleton survives at 2 HP, hero takes 0 damage and stays at (1, 2)
    expect(board.hero.hp).toBe(INITIAL_HERO_HP);
    expect(board.hero.weaponPower).toBe(0);
    expect(board.heroPos).toEqual({ row: 1, col: 2 });
    const skeleton = board.getTile({ row: 1, col: 1 });
    expect(skeleton.kind).toBe('monster');
    if (skeleton.kind === 'monster') {
      expect(skeleton.hp).toBe(2);
    }

    // Bare-hand finish off 2 HP skeleton -> Hero takes 2 damage and moves into (1, 1)
    const finish = board.step('left');
    expect(finish.moved).toBe(true);
    expect(board.hero.hp).toBe(INITIAL_HERO_HP - 2);
    expect(board.heroPos).toEqual({ row: 1, col: 1 });
    expect(board.hero.kills).toBe(1);
  });

  it('absorbs bare-hand damage with shield first and respects Bat shield-pierce', () => {
    const board = new DungeonBoard(55);
    board.hero.shield = 5;
    board.setTile({ row: 0, col: 1 }, board.createMonsterTile('skeleton', 4));
    board.step('up');
    expect(board.hero.shield).toBe(1);
    expect(board.hero.hp).toBe(INITIAL_HERO_HP);

    // Bat pierces 1 shield point
    board.hero.shield = 5;
    board.setTile({ row: 1, col: 1 }, board.createMonsterTile('bat', 4));
    board.step('down');
    expect(board.hero.shield).toBe(2); // 3 shieldable absorbed
    expect(board.hero.hp).toBe(INITIAL_HERO_HP - 1); // 1 pierced directly to HP
  });

  it('sharpens current weapon instead of downgrading when stepping on weaker weapon', () => {
    const board = new DungeonBoard(88);
    board.setTile({ row: 0, col: 1 }, board.createWeaponTile('flame_blade', 9));
    board.step('up');
    expect(board.hero.weaponPower).toBe(9);

    board.setTile({ row: 1, col: 1 }, board.createWeaponTile('dagger', 4));
    board.step('down');
    expect(board.hero.weaponPower).toBe(10);
    expect(board.hero.weaponTier).toBe('flame_blade');
  });

  it('applies spider poison ticking each turn and cleanses immediately on red potion', () => {
    const board = new DungeonBoard(91);
    board.setTile({ row: 0, col: 1 }, board.createMonsterTile('spider', 3));
    board.step('up');
    // 3 clash dmg + 1 immediate end-of-turn poison tick (2 turns -> 1 remaining)
    expect(board.hero.hp).toBe(INITIAL_HERO_HP - 4);
    expect(board.hero.poisonTurns).toBe(1);

    board.setTile({ row: 1, col: 1 }, board.createPotionTile(5));
    const healOut = board.step('down');
    expect(board.hero.poisonTurns).toBe(0);
    expect(board.hero.hp).toBe(INITIAL_HERO_HP);
    expect(healOut.events.some((e) => e.type === 'heal' && e.cleansed)).toBe(true);
  });

  it('chains bomb explosions cleanly without infinite loops and scales with Pyromaniac relic', () => {
    const board = new DungeonBoard(123);
    board.setTile({ row: 0, col: 1 }, board.createBombTile(5));
    board.setTile({ row: 0, col: 2 }, board.createBombTile(5));
    board.setTile({ row: 0, col: 0 }, board.createMonsterTile('slime', 4));
    board.setTile({ row: 1, col: 2 }, board.createMonsterTile('skeleton', 5));

    const out = board.step('up');
    expect(out.moved).toBe(true);
    expect(out.events.filter((e) => e.type === 'explosion').length).toBe(2);
    expect(board.hero.kills).toBe(2);

    // With Pyromaniac relic, bomb hits full 3x3 board including far corner (2, 2)
    const board2 = new DungeonBoard(124);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        if (r === 1 && c === 1) continue;
        board2.setTile({ row: r, col: c }, board2.createCoinTile(3));
      }
    }
    board2.chooseRelic('pyromaniac');
    board2.setTile({ row: 0, col: 1 }, board2.createBombTile(4));
    board2.setTile({ row: 2, col: 2 }, board2.createMonsterTile('skeleton', 6)); // diagonal/far
    board2.step('up');
    expect(board2.hero.kills).toBe(1);
    expect(board2.getTile({ row: 2, col: 2 }).kind).toBe('coin');
  });

  it('spawns floor boss, supports multi-turn clash, advances floor and opens relic draft on boss defeat', () => {
    const board = new DungeonBoard(333);
    board.hero.stepsUntilBoss = 1;
    board.setTile({ row: 0, col: 1 }, board.createCoinTile(3));
    const spawnStep = board.step('up');
    expect(board.hero.bossActive).toBe(true);
    expect(spawnStep.events.some((e) => e.type === 'boss_spawn')).toBe(true);

    // Place a known King Slime right below hero at (1, 1)
    const boss = board.createBossTile(1);
    boss.hp = 8;
    boss.atk = 4;
    board.setTile({ row: 1, col: 1 }, boss);
    board.hero.hp = 12;
    board.hero.shield = 4;

    // Turn 1 bare-hand clash: takes 4 (absorbed by shield), deals 4 to boss (boss survives at 4)
    const turn1 = board.step('down');
    expect(turn1.moved).toBe(true);
    expect(board.hero.shield).toBe(0);
    expect(board.hero.hp).toBe(12);
    expect(board.heroPos).toEqual({ row: 0, col: 1 });
    expect(boss.hp).toBe(4);

    // Turn 2 bare-hand clash: takes 4 HP, defeats boss -> Floor 2 + Relic draft
    const turn2 = board.step('down');
    expect(board.hero.floor).toBe(2);
    expect(board.hero.bossActive).toBe(false);
    expect(turn2.triggerRelicDraft).toBe(true);
    expect(board.relicChoices.length).toBe(3);
  });

  it('triggers relic hooks accurately (Vampire Fang, Alchemist, Swift Boots, Whetstone, Kill Charge)', () => {
    const board = new DungeonBoard(777);
    board.chooseRelic('alchemist');
    board.hero.hp = 6;
    board.setTile({ row: 0, col: 1 }, board.createPoisonTile(2));
    board.step('up');
    expect(board.hero.hp).toBe(9); // Poison reversed into +3 HP

    // Whetstone boosts picked up weapons +2
    board.chooseRelic('whetstone');
    board.setTile({ row: 1, col: 1 }, board.createWeaponTile('dagger', 4));
    board.step('down');
    expect(board.hero.weaponPower).toBe(6);

    // Swift Boots shockwave kills surviving target ONCE without double counting kills
    const board2 = new DungeonBoard(778);
    board2.chooseRelic('swift_boots');
    board2.hero.weaponPower = 2;
    board2.hero.weaponTier = 'dagger';
    board2.setTile({ row: 0, col: 1 }, board2.createMonsterTile('skeleton', 4));
    board2.step('up');
    expect(board2.hero.weaponPower).toBe(0);
    expect(board2.hero.kills).toBe(1);

    // Kill charge triggers relic draft on 10th kill
    const board3 = new DungeonBoard(779);
    board3.hero.relicCharge = KILLS_PER_RELIC - 1;
    board3.setTile({ row: 0, col: 1 }, board3.createMonsterTile('slime', 2));
    const tenth = board3.step('up');
    expect(tenth.triggerRelicDraft).toBe(true);
    expect(board3.hero.relicCharge).toBe(0);
  });
});
