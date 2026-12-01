export const PALETTE = {
  bgDeep: '#0f0c17',
  bgWall: '#1a1527',
  bgWallBrick: '#241e36',
  bgBoardFrame: '#141020',
  cardBg: '#221c33',
  cardBgHero: '#2a2240',
  cardBgBoss: '#2d1834',
  borderDark: '#09070f',
  borderStone: '#3c3456',
  borderHighlight: '#615485',

  ivory: '#f4f1de',
  muted: '#9b91b8',
  dimText: '#6f668c',

  gold: '#f7c948',
  goldDark: '#b8831f',
  torch: '#ff8c42',
  crimson: '#e84545',
  crimsonDark: '#8f1d2c',
  shield: '#4ea8de',
  shieldDark: '#1e5c8a',
  poison: '#52b788',
  poisonDark: '#1d6b47',
  purple: '#b967ff',
  purpleDark: '#5b268f',
  steel: '#c4cdd9',
  steelDark: '#6c7a89',
} as const;

export const SPRITE_COLORS: Record<string, string> = {
  '.': '', // transparent
  k: '#0d0a14', // dark outline
  w: '#f4f1de', // bright ivory / white highlight
  s: '#cfd8e3', // bright steel / bone highlight
  g: '#8d99ae', // mid steel / stone gray
  d: '#4a4e69', // dark slate / shadow steel
  r: '#e84545', // crimson red
  R: '#9b1c2c', // dark red shadow
  o: '#ff8c42', // bright flame orange
  y: '#f7c948', // bright gold / torch yellow
  Y: '#b87d1a', // warm bronze / dark gold
  b: '#4ea8de', // bright azure / knight blue
  B: '#22577a', // deep royal blue
  c: '#72efdd', // glowing cyan / magic
  e: '#52b788', // bright slime / emerald green
  E: '#226f4c', // dark forest / slime shadow
  l: '#95d5b2', // light mint specular
  p: '#b967ff', // bright arcane purple
  P: '#5a2682', // deep shadow purple
  n: '#a46b3e', // warm wood brown
  N: '#5e3719', // dark wood shadow
  f: '#f3c6a5', // warm skin / highlight
};
