export type Direction = 'up' | 'down' | 'left' | 'right';

export interface GridPos {
  row: number;
  col: number;
}

export type MonsterSpecies = 'slime' | 'skeleton' | 'bat' | 'spider' | 'fire_imp' | 'golem';

export type BossSpecies = 'king_slime' | 'bone_lord' | 'abyss_reaper';

export type WeaponTier = 'dagger' | 'iron_sword' | 'flame_blade';

export type ShieldTier = 'wood_shield' | 'knight_shield';

export type RelicId =
  | 'vampire_fang'
  | 'whetstone'
  | 'thorn_mail'
  | 'pyromaniac'
  | 'vitality_chalice'
  | 'alchemist'
  | 'greed_emblem'
  | 'swift_boots'
  | 'bulwark'
  | 'crit_rune';

export type SpriteKey =
  | 'hero_0'
  | 'hero_1'
  | 'slime'
  | 'skeleton'
  | 'bat'
  | 'spider'
  | 'fire_imp'
  | 'golem'
  | 'king_slime'
  | 'bone_lord'
  | 'abyss_reaper'
  | 'dagger'
  | 'iron_sword'
  | 'flame_blade'
  | 'wood_shield'
  | 'knight_shield'
  | 'potion'
  | 'poison'
  | 'coin'
  | 'chest'
  | 'bomb'
  | 'icon_heart'
  | 'icon_shield'
  | 'icon_sword'
  | 'icon_coin'
  | 'icon_skull'
  | 'icon_poison'
  | 'icon_crown'
  | 'icon_sound_on'
  | 'icon_sound_off';

export interface BaseTile {
  id: number;
  name: string;
  sprite: SpriteKey;
}

export interface HeroTile extends BaseTile {
  kind: 'hero';
}

export interface MonsterTile extends BaseTile {
  kind: 'monster';
  species: MonsterSpecies;
  hp: number;
  maxHp: number;
  goldDrop: number;
  tag?: string;
}

export interface BossTile extends BaseTile {
  kind: 'boss';
  species: BossSpecies;
  hp: number;
  maxHp: number;
  atk: number;
  goldDrop: number;
  skillCooldown: number;
  maxSkillCooldown: number;
}

export interface WeaponTile extends BaseTile {
  kind: 'weapon';
  tier: WeaponTier;
  value: number;
}

export interface ShieldTile extends BaseTile {
  kind: 'shield';
  tier: ShieldTier;
  value: number;
}

export interface PotionTile extends BaseTile {
  kind: 'potion';
  value: number;
}

export interface PoisonTile extends BaseTile {
  kind: 'poison';
  value: number;
}

export interface CoinTile extends BaseTile {
  kind: 'coin';
  value: number;
}

export interface ChestTile extends BaseTile {
  kind: 'chest';
  tier: number;
}

export interface BombTile extends BaseTile {
  kind: 'bomb';
  value: number;
}

export type Tile =
  | HeroTile
  | MonsterTile
  | BossTile
  | WeaponTile
  | ShieldTile
  | PotionTile
  | PoisonTile
  | CoinTile
  | ChestTile
  | BombTile;

export type TileKind = Tile['kind'];

export interface RelicDefinition {
  id: RelicId;
  name: string;
  shortTag: string;
  description: string;
  sprite: SpriteKey;
  accentColor: string;
  maxStacks: number;
}

export interface HeroState {
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  weaponPower: number;
  weaponTier: WeaponTier | null;
  weaponName: string;
  poisonTurns: number;
  gold: number;
  greedGoldCarry: number;
  kills: number;
  vampireKillCarry: number;
  score: number;
  floor: number;
  stepsOnFloor: number;
  stepsUntilBoss: number;
  bossActive: boolean;
  relicCharge: number;
  relics: RelicId[];
  turnCount: number;
}

export type DamageSource =
  | 'weapon'
  | 'crit'
  | 'clash'
  | 'bomb'
  | 'thorn'
  | 'imp'
  | 'shockwave'
  | 'poison';

export type BoardEvent =
  | { type: 'slide'; tileId: number; from: GridPos; to: GridPos }
  | { type: 'spawn'; tileId: number; at: GridPos; kind: TileKind }
  | { type: 'lunge'; from: GridPos; to: GridPos }
  | {
      type: 'damage';
      at: GridPos;
      amount: number;
      source: DamageSource;
      target: 'hero' | 'enemy';
    }
  | { type: 'heal'; at: GridPos; amount: number; cleansed?: boolean }
  | { type: 'shield'; at: GridPos; amount: number; blocked?: boolean }
  | { type: 'equip'; at: GridPos; power: number; sharpened?: boolean }
  | { type: 'weapon_break'; at: GridPos }
  | { type: 'gold'; at: GridPos; amount: number }
  | { type: 'kill'; at: GridPos; isBoss: boolean; species: MonsterSpecies | BossSpecies; sprite: SpriteKey }
  | { type: 'explosion'; at: GridPos; fullBoard: boolean }
  | { type: 'poison_apply'; at: GridPos; turns: number }
  | { type: 'chest_open'; at: GridPos; rewardText: string }
  | { type: 'boss_spawn'; at: GridPos; name: string }
  | { type: 'boss_skill'; at: GridPos; label: string }
  | { type: 'floor_clear'; newFloor: number }
  | { type: 'relic_ready'; reason: 'kills' | 'boss' }
  | { type: 'hero_dead'; at: GridPos };

export interface StepOutcome {
  moved: boolean;
  events: BoardEvent[];
  triggerRelicDraft: boolean;
  gameOver: boolean;
}

export type GameScreen = 'TITLE' | 'PLAYING' | 'RELIC_DRAFT' | 'GAME_OVER';

export interface SaveData {
  bestScore: number;
  bestFloor: number;
  totalKills: number;
  totalRuns: number;
  muted: boolean;
}
