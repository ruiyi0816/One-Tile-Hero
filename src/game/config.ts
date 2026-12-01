import type {
  BossSpecies,
  MonsterSpecies,
  RelicDefinition,
  RelicId,
  ShieldTier,
  WeaponTier,
} from './types';

export const BOARD_SIZE = 3;
export const INITIAL_HERO_HP = 12;
export const INITIAL_MAX_SHIELD = 8;
export const STEPS_PER_BOSS = 18;
export const KILLS_PER_RELIC = 10;

export interface MonsterTemplate {
  species: MonsterSpecies;
  name: string;
  baseHp: number;
  hpPerFloor: number;
  hpVariance: number;
  goldDrop: number;
  minFloor: number;
  weight: number;
  tag?: string;
}

export const MONSTER_TEMPLATES: Record<MonsterSpecies, MonsterTemplate> = {
  slime: {
    species: 'slime',
    name: '绿史莱姆',
    baseHp: 2,
    hpPerFloor: 1,
    hpVariance: 2,
    goldDrop: 3,
    minFloor: 1,
    weight: 30,
  },
  skeleton: {
    species: 'skeleton',
    name: '地牢骷髅',
    baseHp: 4,
    hpPerFloor: 1,
    hpVariance: 2,
    goldDrop: 5,
    minFloor: 1,
    weight: 26,
  },
  bat: {
    species: 'bat',
    name: '暗影蝙蝠',
    baseHp: 3,
    hpPerFloor: 1,
    hpVariance: 2,
    goldDrop: 5,
    minFloor: 1,
    weight: 18,
    tag: '破盾',
  },
  spider: {
    species: 'spider',
    name: '毒液蜘蛛',
    baseHp: 4,
    hpPerFloor: 1,
    hpVariance: 2,
    goldDrop: 6,
    minFloor: 2,
    weight: 20,
    tag: '剧毒',
  },
  fire_imp: {
    species: 'fire_imp',
    name: '火焰哥布林',
    baseHp: 5,
    hpPerFloor: 1,
    hpVariance: 2,
    goldDrop: 7,
    minFloor: 2,
    weight: 18,
    tag: '自爆',
  },
  golem: {
    species: 'golem',
    name: '熔岩魔像',
    baseHp: 8,
    hpPerFloor: 2,
    hpVariance: 2,
    goldDrop: 12,
    minFloor: 3,
    weight: 14,
    tag: '掉宝',
  },
};

export interface BossTemplate {
  species: BossSpecies;
  name: string;
  baseHp: number;
  baseAtk: number;
  goldDrop: number;
  skillCooldown: number;
  skillLabel: string;
}

export const BOSS_TEMPLATES: Record<BossSpecies, BossTemplate> = {
  king_slime: {
    species: 'king_slime',
    name: '史莱姆王',
    baseHp: 16,
    baseAtk: 4,
    goldDrop: 25,
    skillCooldown: 3,
    skillLabel: '分裂召唤',
  },
  bone_lord: {
    species: 'bone_lord',
    name: '骷髅领主',
    baseHp: 24,
    baseAtk: 5,
    goldDrop: 38,
    skillCooldown: 3,
    skillLabel: '骸骨再生',
  },
  abyss_reaper: {
    species: 'abyss_reaper',
    name: '深渊死神',
    baseHp: 32,
    baseAtk: 6,
    goldDrop: 55,
    skillCooldown: 3,
    skillLabel: '腐毒降临',
  },
};

export function getBossSpeciesForFloor(floor: number): BossSpecies {
  if (floor === 1) return 'king_slime';
  if (floor === 2) return 'bone_lord';
  if (floor === 3) return 'abyss_reaper';
  const cycle: BossSpecies[] = ['king_slime', 'bone_lord', 'abyss_reaper'];
  return cycle[(floor - 1) % cycle.length];
}

export const WEAPON_CONFIG: Record<
  WeaponTier,
  { name: string; basePower: number; minFloor: number }
> = {
  dagger: { name: '铁短剑', basePower: 4, minFloor: 1 },
  iron_sword: { name: '骑士长剑', basePower: 6, minFloor: 1 },
  flame_blade: { name: '烈焰大剑', basePower: 9, minFloor: 2 },
};

export const SHIELD_CONFIG: Record<
  ShieldTier,
  { name: string; baseValue: number; minFloor: number }
> = {
  wood_shield: { name: '橡木圆盾', baseValue: 3, minFloor: 1 },
  knight_shield: { name: '精钢塔盾', baseValue: 5, minFloor: 2 },
};

export const RELIC_CATALOG: Record<RelicId, RelicDefinition> = {
  vampire_fang: {
    id: 'vampire_fang',
    name: '吸血獠牙',
    shortTag: '吸血',
    description: '每击杀 2 只怪物回复 +1 生命',
    sprite: 'icon_heart',
    accentColor: '#e84545',
    maxStacks: 2,
  },
  whetstone: {
    id: 'whetstone',
    name: '铁匠磨刀石',
    shortTag: '锋刃',
    description: '拾取武器时额外获得 +2 攻击力',
    sprite: 'iron_sword',
    accentColor: '#f7c948',
    maxStacks: 3,
  },
  thorn_mail: {
    id: 'thorn_mail',
    name: '荆棘护甲',
    shortTag: '反伤',
    description: '护盾抵伤时对随机敌人反弹 2 伤害',
    sprite: 'knight_shield',
    accentColor: '#4ea8de',
    maxStacks: 3,
  },
  pyromaniac: {
    id: 'pyromaniac',
    name: '爆破专家',
    shortTag: '爆破',
    description: '炸弹改为全棋盘爆炸且伤害 +3',
    sprite: 'bomb',
    accentColor: '#ff8c42',
    maxStacks: 2,
  },
  vitality_chalice: {
    id: 'vitality_chalice',
    name: '生命圣杯',
    shortTag: '圣杯',
    description: '立即 +3 生命上限并回复 4 生命',
    sprite: 'potion',
    accentColor: '#ff5d73',
    maxStacks: 3,
  },
  alchemist: {
    id: 'alchemist',
    name: '炼金术士',
    shortTag: '炼金',
    description: '红药回血 +2，毒瓶逆转为 +3 生命',
    sprite: 'poison',
    accentColor: '#52b788',
    maxStacks: 2,
  },
  greed_emblem: {
    id: 'greed_emblem',
    name: '贪婪徽章',
    shortTag: '贪婪',
    description: '金币 +50%，每攒 20 金币获 +2 盾',
    sprite: 'coin',
    accentColor: '#f7c948',
    maxStacks: 2,
  },
  swift_boots: {
    id: 'swift_boots',
    name: '疾风战靴',
    shortTag: '碎刃波',
    description: '武器碎裂时向十字邻格造成 2 伤害',
    sprite: 'flame_blade',
    accentColor: '#c77dff',
    maxStacks: 3,
  },
  bulwark: {
    id: 'bulwark',
    name: '坚壁徽记',
    shortTag: '坚壁',
    description: '护盾上限 +4，拾盾额外 +1（立即+2盾）',
    sprite: 'wood_shield',
    accentColor: '#64dfdf',
    maxStacks: 2,
  },
  crit_rune: {
    id: 'crit_rune',
    name: '暴击符文',
    shortTag: '暴击',
    description: '武器攻击 30% 概率双倍暴击不耗额外耐久',
    sprite: 'icon_sword',
    accentColor: '#ffd166',
    maxStacks: 2,
  },
};

export const ALL_RELIC_IDS = Object.keys(RELIC_CATALOG) as RelicId[];
