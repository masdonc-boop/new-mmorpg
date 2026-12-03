// Static game data for Riftlands: Age of Hearths.
// Shared verbatim between server (authoritative rules) and client (tooltips/UI).

export const GAME_NAME = 'Riftlands';
export const GAME_SUBTITLE = 'Age of Hearths';
export const MAX_LEVEL = 25;

export function xpToNext(lvl) {
  return Math.floor(120 * Math.pow(lvl, 1.65));
}

// ---------------------------------------------------------------- classes
export const ARCH_ORDER = ['guardian', 'warrior', 'rogue', 'ranger', 'mage', 'summoner', 'cleric', 'bard'];

export const ARCHETYPES = {
  guardian: { name: 'Guardian', role: 'Tank', color: '#6f95c9', weapon: 'sword', hp: 1.35, mana: 0.9, power: 0.85, armor: 1.4, crit: 0.05, range: 3.6,
    desc: 'An immovable wall of steel. Draws enemies away from allies and soaks the blows that would fell others.' },
  warrior: { name: 'Warrior', role: 'Melee damage', color: '#c9573f', weapon: 'sword', hp: 1.15, mana: 0.9, power: 1.05, armor: 1.15, crit: 0.06, range: 3.6,
    desc: 'A master of arms who thrives in the thick of battle, cleaving through groups of foes.' },
  rogue: { name: 'Rogue', role: 'Melee burst', color: '#6b6b7a', weapon: 'daggers', hp: 0.95, mana: 0.95, power: 1.15, armor: 0.9, crit: 0.12, range: 3.3,
    desc: 'Strikes from the shadows with poison and precision. Fragile, but devastating.' },
  ranger: { name: 'Ranger', role: 'Ranged damage', color: '#5f9a4e', weapon: 'bow', hp: 0.95, mana: 1.0, power: 1.08, armor: 0.95, crit: 0.08, range: 26,
    desc: 'A keen-eyed hunter who controls the battlefield from afar.' },
  mage: { name: 'Mage', role: 'Ranged magic', color: '#9a5fd0', weapon: 'staff', hp: 0.85, mana: 1.35, power: 1.2, armor: 0.8, crit: 0.06, range: 24,
    desc: 'Wields fire, frost and raw arcana. The greatest area damage in the Riftlands.' },
  summoner: { name: 'Summoner', role: 'Pets & drain', color: '#3fb0a6', weapon: 'staff', hp: 0.95, mana: 1.25, power: 0.95, armor: 0.85, crit: 0.05, range: 22,
    desc: 'Binds spirits to fight at their side and siphons life from the living.' },
  cleric: { name: 'Cleric', role: 'Healer', color: '#e6c55a', weapon: 'mace', hp: 1.0, mana: 1.3, power: 0.9, armor: 1.05, crit: 0.05, range: 22,
    desc: 'Channels the light of the Hearths to mend wounds and shield the faithful.' },
  bard: { name: 'Bard', role: 'Support', color: '#d07aa0', weapon: 'lute', hp: 1.0, mana: 1.15, power: 0.95, armor: 0.95, crit: 0.06, range: 20,
    desc: 'Songs that quicken allies, soothe wounds and lull enemies to sleep.' },
};

// Secondary archetype = "augment" that changes how every ability behaves.
export const AUGMENTS = {
  guardian: { name: 'Bulwark', desc: 'Every ability you cast grants a shield worth 4% of your max health.' },
  warrior: { name: 'Ferocity', desc: '+10% ability damage. Damaging abilities make the target bleed.' },
  rogue: { name: 'Venom', desc: '+10% critical chance. Damaging abilities poison the target.' },
  ranger: { name: 'Marksman', desc: '+25% ability range. Damaging abilities briefly slow the target.' },
  mage: { name: 'Arcana', desc: 'Damaging abilities splash 30% of their damage onto nearby enemies.' },
  summoner: { name: 'Spiritbound', desc: '20% chance on cast to call a spirit wisp that fights for 10s.' },
  cleric: { name: 'Grace', desc: '+20% healing. Damaging abilities heal you for 10% of damage dealt.' },
  bard: { name: 'Harmony', desc: 'Every cast inspires nearby party members: +6% power for 6s.' },
};

// 64 class titles: CLASS_NAMES[primary][secondary]
const CN = {
  guardian: ['Bulwark', 'Juggernaut', 'Shadowwarden', 'Sentinel', 'Runeguard', 'Soulwarden', 'Aegis Knight', 'Warhorn'],
  warrior: ['Ironbreaker', 'Blademaster', 'Reaver', 'Skirmisher', 'Spellblade', 'Beastlord', 'Crusader', 'Warsinger'],
  rogue: ['Bruiser', 'Cutthroat', 'Nightblade', 'Stalker', 'Hexblade', 'Shade', 'Penitent', 'Trickster'],
  ranger: ['Pathwarden', 'Huntmaster', 'Poacher', 'Deadeye', 'Arcane Archer', 'Beastcaller', 'Wayfinder', 'Windsinger'],
  mage: ['Battlemage', 'Warlock', 'Illusionist', 'Stormcaller', 'Archmage', 'Conjurer', 'Lightweaver', 'Chanter'],
  summoner: ['Golemancer', 'Bonelord', 'Puppeteer', 'Packmaster', 'Elementalist', 'Primal Lord', 'Spiritkeeper', 'Dirgecaller'],
  cleric: ['Templar', 'Inquisitor', 'Confessor', 'Pilgrim', 'Oracle', 'Shaman', 'High Cleric', 'Psalmist'],
  bard: ['Herald', 'Battle Bard', 'Rake', 'Troubadour', 'Enchanter', 'Beastsinger', 'Cantor', 'Virtuoso'],
};
export function className(primary, secondary) {
  const row = CN[primary];
  if (!row) return '?';
  return row[ARCH_ORDER.indexOf(secondary)] || ARCHETYPES[primary].name;
}

// Ability effect vocabulary (interpreted by server/combat.js):
//  dmg{m}            damage = m * power
//  dot{m,dur}        total damage m*power over dur seconds
//  hot{m,dur}        total healing over dur
//  heal{m}           heal m*power
//  shield{m|pct}     absorb shield (m*power or pct of max hp)
//  stun{dur} slow{p,dur} taunt{} buff{id,dur,stats} dash{to,dist} summon{mob,dur} drain{p} nextcrit{}
// target: enemy | ally | self | none  (none = self-centred AoE / movement)
// aoe: radius (around target for enemy, around caster for none). allies:true = AoE hits friends instead.
export const ABILITIES = {
  // Guardian
  shield_slam: { name: 'Shield Slam', icon: '🛡️', arch: 'guardian', lvl: 1, cd: 6, cost: 10, range: 4, target: 'enemy', threat: 3,
    fx: 'slash', eff: [{ k: 'dmg', m: 1.4 }, { k: 'stun', dur: 1 }], desc: 'Bash an enemy, stunning it for 1s. Generates high threat.' },
  rallying_roar: { name: 'Rallying Roar', icon: '📯', arch: 'guardian', lvl: 2, cd: 15, cost: 15, target: 'none', aoe: 10,
    fx: 'ring', eff: [{ k: 'taunt' }, { k: 'buff', self: true, id: 'roar', dur: 6, stats: { armorMul: 0.5 } }], desc: 'Taunt every enemy within 10m and gain +50% armor for 6s.' },
  aegis: { name: 'Aegis', icon: '🔰', arch: 'guardian', lvl: 4, cd: 20, cost: 20, target: 'self',
    fx: 'shield', eff: [{ k: 'shield', pct: 0.25, dur: 8 }], desc: 'Absorb damage equal to 25% of your max health for 8s.' },
  intercept: { name: 'Intercept', icon: '💨', arch: 'guardian', lvl: 7, cd: 14, cost: 10, range: 22, target: 'enemy',
    fx: 'slash', eff: [{ k: 'dash', to: 'target' }, { k: 'dmg', m: 0.8 }, { k: 'slow', p: 0.4, dur: 3 }], desc: 'Charge to an enemy, damaging and slowing it.' },
  earthbreaker: { name: 'Earthbreaker', icon: '🌋', arch: 'guardian', lvl: 10, cd: 18, cost: 30, target: 'none', aoe: 8,
    fx: 'quake', eff: [{ k: 'dmg', m: 1.8 }, { k: 'slow', p: 0.5, dur: 4 }], desc: 'Shatter the ground, damaging and slowing nearby enemies.' },
  // Warrior
  cleave: { name: 'Cleave', icon: '🪓', arch: 'warrior', lvl: 1, cd: 5, cost: 10, range: 4, target: 'enemy', aoe: 4, max: 4,
    fx: 'slash', eff: [{ k: 'dmg', m: 1.3 }], desc: 'Strike your target and up to 3 enemies beside it.' },
  rend: { name: 'Rend', icon: '🩸', arch: 'warrior', lvl: 2, cd: 8, cost: 10, range: 4, target: 'enemy',
    fx: 'slash', eff: [{ k: 'dmg', m: 0.8 }, { k: 'dot', m: 1.6, dur: 8 }], desc: 'Tear into an enemy, causing heavy bleeding.' },
  leap_strike: { name: 'Leap Strike', icon: '🦘', arch: 'warrior', lvl: 4, cd: 12, cost: 15, range: 20, target: 'enemy',
    fx: 'quake', eff: [{ k: 'dash', to: 'target' }, { k: 'dmg', m: 1.5 }], desc: 'Leap to an enemy and crash down upon it.' },
  war_cry: { name: 'War Cry', icon: '📣', arch: 'warrior', lvl: 7, cd: 30, cost: 15, target: 'none', aoe: 15, allies: true,
    fx: 'ring', eff: [{ k: 'buff', id: 'warcry', dur: 10, stats: { powerMul: 0.25 } }], desc: 'You and nearby allies gain +25% power for 10s.' },
  bladestorm: { name: 'Bladestorm', icon: '🌀', arch: 'warrior', lvl: 10, cd: 16, cost: 30, target: 'none', aoe: 6,
    fx: 'spin', eff: [{ k: 'dmg', m: 2.6 }], desc: 'Spin in a storm of steel, hitting all nearby enemies.' },
  // Rogue
  backstab: { name: 'Backstab', icon: '🗡️', arch: 'rogue', lvl: 1, cd: 5, cost: 10, range: 4, target: 'enemy', behind: 0.5,
    fx: 'slash', eff: [{ k: 'dmg', m: 1.7 }], desc: 'Stab an enemy. +50% damage from behind.' },
  envenom: { name: 'Envenom', icon: '🧪', arch: 'rogue', lvl: 2, cd: 9, cost: 10, range: 4, target: 'enemy',
    fx: 'poison', eff: [{ k: 'dmg', m: 0.5 }, { k: 'dot', m: 2.0, dur: 9 }], desc: 'Coat your blade in venom, poisoning the target.' },
  shadowstep: { name: 'Shadowstep', icon: '👤', arch: 'rogue', lvl: 4, cd: 14, cost: 15, range: 20, target: 'enemy',
    fx: 'shadow', eff: [{ k: 'dash', to: 'behind' }, { k: 'nextcrit' }], desc: 'Step through shadow behind an enemy. Your next hit is a critical strike.' },
  evasion: { name: 'Evasion', icon: '🌫️', arch: 'rogue', lvl: 7, cd: 25, cost: 15, target: 'self',
    fx: 'shadow', eff: [{ k: 'buff', id: 'evasion', dur: 5, stats: { dodge: 0.6 } }], desc: 'Dodge 60% of incoming attacks for 5s.' },
  eviscerate: { name: 'Eviscerate', icon: '☠️', arch: 'rogue', lvl: 10, cd: 15, cost: 30, range: 4, target: 'enemy',
    fx: 'slash', eff: [{ k: 'dmg', m: 3.4 }], desc: 'A brutal finishing strike.' },
  // Ranger
  aimed_shot: { name: 'Aimed Shot', icon: '🎯', arch: 'ranger', lvl: 1, cd: 6, cost: 10, range: 30, target: 'enemy', cast: 0.8,
    fx: 'arrow', eff: [{ k: 'dmg', m: 1.9 }], desc: 'Take careful aim and loose a powerful arrow.' },
  crippling_arrow: { name: 'Crippling Arrow', icon: '🏹', arch: 'ranger', lvl: 2, cd: 9, cost: 10, range: 28, target: 'enemy',
    fx: 'arrow', eff: [{ k: 'dmg', m: 0.9 }, { k: 'slow', p: 0.5, dur: 5 }], desc: 'An arrow to the leg slows the target by 50%.' },
  volley: { name: 'Volley', icon: '🌧️', arch: 'ranger', lvl: 4, cd: 14, cost: 20, range: 28, target: 'enemy', aoe: 6,
    fx: 'volley', eff: [{ k: 'dmg', m: 1.3 }], desc: 'Rain arrows on the target area.' },
  disengage: { name: 'Disengage', icon: '🐇', arch: 'ranger', lvl: 7, cd: 12, cost: 10, target: 'none',
    fx: 'dash', eff: [{ k: 'dash', to: 'back', dist: 13 }], desc: 'Leap backwards out of danger.' },
  hawks_focus: { name: "Hawk's Focus", icon: '🦅', arch: 'ranger', lvl: 10, cd: 30, cost: 15, target: 'self',
    fx: 'ring', eff: [{ k: 'buff', id: 'hawk', dur: 8, stats: { crit: 0.35, powerMul: 0.15 } }], desc: '+35% critical chance and +15% power for 8s.' },
  // Mage
  firebolt: { name: 'Firebolt', icon: '🔥', arch: 'mage', lvl: 1, cd: 2, cost: 8, range: 26, target: 'enemy', cast: 1.2,
    fx: 'fire', eff: [{ k: 'dmg', m: 1.7 }], desc: 'Hurl a bolt of fire.' },
  frost_nova: { name: 'Frost Nova', icon: '❄️', arch: 'mage', lvl: 2, cd: 14, cost: 15, target: 'none', aoe: 7,
    fx: 'frost', eff: [{ k: 'dmg', m: 0.8 }, { k: 'slow', p: 0.9, dur: 3 }], desc: 'Freeze nearby enemies in place.' },
  arcane_barrage: { name: 'Arcane Barrage', icon: '✨', arch: 'mage', lvl: 4, cd: 7, cost: 12, range: 26, target: 'enemy',
    fx: 'arcane', eff: [{ k: 'dmg', m: 1.9 }], desc: 'An instant volley of arcane missiles.' },
  blink: { name: 'Blink', icon: '⚡', arch: 'mage', lvl: 7, cd: 12, cost: 10, target: 'none',
    fx: 'arcane', eff: [{ k: 'dash', to: 'forward', dist: 15 }], desc: 'Teleport 15m forward.' },
  meteor: { name: 'Meteor', icon: '☄️', arch: 'mage', lvl: 10, cd: 20, cost: 35, range: 26, target: 'enemy', aoe: 7, cast: 1.8,
    fx: 'meteor', eff: [{ k: 'dmg', m: 3.0 }, { k: 'dot', m: 0.6, dur: 4 }], desc: 'Call down a meteor, leaving the ground burning.' },
  // Summoner
  spirit_lash: { name: 'Spirit Lash', icon: '👻', arch: 'summoner', lvl: 1, cd: 3, cost: 8, range: 24, target: 'enemy',
    fx: 'spirit', eff: [{ k: 'dmg', m: 1.3 }], desc: 'Lash an enemy with spectral energy.' },
  call_familiar: { name: 'Call Familiar', icon: '🐺', arch: 'summoner', lvl: 2, cd: 30, cost: 25, target: 'self', cast: 1.5,
    fx: 'spirit', eff: [{ k: 'summon', mob: 'familiar' }], desc: 'Summon a loyal spirit wolf that fights at your side.' },
  siphon_life: { name: 'Siphon Life', icon: '🫀', arch: 'summoner', lvl: 4, cd: 8, cost: 12, range: 22, target: 'enemy',
    fx: 'drain', eff: [{ k: 'dmg', m: 1.2 }, { k: 'drain', p: 0.6 }], desc: 'Drain life, healing you for 60% of the damage.' },
  binding_chains: { name: 'Binding Chains', icon: '⛓️', arch: 'summoner', lvl: 7, cd: 18, cost: 15, range: 22, target: 'enemy',
    fx: 'spirit', eff: [{ k: 'dmg', m: 0.4 }, { k: 'stun', dur: 2.5 }], desc: 'Bind an enemy in spectral chains for 2.5s.' },
  swarm: { name: 'Swarm', icon: '🦇', arch: 'summoner', lvl: 10, cd: 16, cost: 30, range: 24, target: 'enemy', aoe: 7,
    fx: 'poison', eff: [{ k: 'dot', m: 3.0, dur: 8 }], desc: 'A swarm of spirits devours everything in an area.' },
  // Cleric
  smite: { name: 'Smite', icon: '☀️', arch: 'cleric', lvl: 1, cd: 3, cost: 8, range: 24, target: 'enemy',
    fx: 'holy', eff: [{ k: 'dmg', m: 1.3 }], desc: 'Strike an enemy with radiant light.' },
  mend: { name: 'Mend', icon: '💚', arch: 'cleric', lvl: 2, cd: 4, cost: 15, range: 26, target: 'ally', cast: 1.0,
    fx: 'heal', eff: [{ k: 'heal', m: 2.6 }], desc: 'Heal yourself or an ally.' },
  sanctuary: { name: 'Sanctuary', icon: '⛪', arch: 'cleric', lvl: 4, cd: 16, cost: 25, target: 'none', aoe: 12, allies: true,
    fx: 'heal', eff: [{ k: 'heal', m: 1.6 }, { k: 'hot', m: 1.6, dur: 6 }], desc: 'Heal all allies around you, then heal them more over time.' },
  divine_ward: { name: 'Divine Ward', icon: '✝️', arch: 'cleric', lvl: 7, cd: 20, cost: 20, range: 26, target: 'ally',
    fx: 'shield', eff: [{ k: 'shield', m: 2.5, dur: 10 }], desc: 'Shield an ally from harm.' },
  judgment: { name: 'Judgment', icon: '⚖️', arch: 'cleric', lvl: 10, cd: 14, cost: 25, range: 24, target: 'enemy',
    fx: 'holy', eff: [{ k: 'dmg', m: 2.4 }, { k: 'stun', dur: 1.5 }], desc: 'Pass judgment: heavy damage and a 1.5s stun.' },
  // Bard
  dissonance: { name: 'Dissonance', icon: '🎵', arch: 'bard', lvl: 1, cd: 3, cost: 8, range: 22, target: 'enemy',
    fx: 'sound', eff: [{ k: 'dmg', m: 1.25 }], desc: 'A jarring chord that wounds the target.' },
  ballad_of_vigor: { name: 'Ballad of Vigor', icon: '🎶', arch: 'bard', lvl: 2, cd: 20, cost: 20, target: 'none', aoe: 15, allies: true,
    fx: 'heal', eff: [{ k: 'hot', m: 2.4, dur: 10 }], desc: 'You and nearby allies regenerate health for 10s.' },
  tempo: { name: 'Tempo', icon: '🥁', arch: 'bard', lvl: 4, cd: 25, cost: 15, target: 'none', aoe: 15, allies: true,
    fx: 'ring', eff: [{ k: 'buff', id: 'tempo', dur: 8, stats: { speedMul: 0.3, haste: 0.2 } }], desc: 'Allies nearby move 30% faster and act 20% faster for 8s.' },
  lullaby: { name: 'Lullaby', icon: '💤', arch: 'bard', lvl: 7, cd: 18, cost: 15, range: 22, target: 'enemy',
    fx: 'sound', eff: [{ k: 'stun', dur: 3 }], desc: 'Sing an enemy to sleep for 3s.' },
  crescendo: { name: 'Crescendo', icon: '🎺', arch: 'bard', lvl: 10, cd: 14, cost: 30, target: 'none', aoe: 9,
    fx: 'sound', eff: [{ k: 'dmg', m: 2.2 }], desc: 'A thunderous finale that strikes all nearby enemies.' },
};
export function abilitiesFor(arch) {
  return Object.entries(ABILITIES).filter(([, a]) => a.arch === arch).map(([id]) => id);
}

// ---------------------------------------------------------------- items
export const RARITY = [
  { name: 'Common', color: '#d8d8d8', mul: 1.0 },
  { name: 'Uncommon', color: '#4fd16b', mul: 1.15 },
  { name: 'Rare', color: '#4f9ae8', mul: 1.35 },
  { name: 'Epic', color: '#b065ee', mul: 1.6 },
  { name: 'Legendary', color: '#f0a030', mul: 1.9 },
];

export const ITEMS = {};
const T = [null, 1, 2, 3];
const MAT_NAMES = {
  log: ['Pine Log', 'Oak Log', 'Ironwood Log'],
  ore: ['Copper Ore', 'Iron Ore', 'Starsteel Ore'],
  herb: ['Sunleaf', 'Moonbloom', 'Embermoss'],
  hide: ['Rough Hide', 'Thick Hide', 'Drakehide'],
  plank: ['Pine Plank', 'Oak Plank', 'Ironwood Plank'],
  ingot: ['Copper Ingot', 'Iron Ingot', 'Starsteel Ingot'],
  leather: ['Rough Leather', 'Thick Leather', 'Drake Leather'],
  ext: ['Sunleaf Extract', 'Moonbloom Extract', 'Embermoss Extract'],
};
const MAT_ICONS = { log: '🪵', ore: '🪨', herb: '🌿', hide: '🦴', plank: '🟫', ingot: '🧱', leather: '🟤', ext: '⚗️' };
for (const [k, names] of Object.entries(MAT_NAMES)) {
  const processed = ['plank', 'ingot', 'leather', 'ext'].includes(k);
  names.forEach((name, i) => {
    const tier = i + 1;
    ITEMS[k + tier] = { name, icon: MAT_ICONS[k], type: 'mat', cat: k, tier, stack: 99,
      value: Math.round((processed ? 6 : 2) * Math.pow(3, i)) };
  });
}
ITEMS.riftshard = { name: 'Rift Shard', icon: '💎', type: 'mat', cat: 'shard', tier: 4, stack: 99, value: 120, desc: 'Crystallised rift energy. Dropped by bosses; used in Riftforged gear.' };

const POTS = [['Minor', 120, 60], ['Greater', 320, 150], ['Superior', 700, 320]];
POTS.forEach(([pre, hp, mp], i) => {
  ITEMS['hpot' + (i + 1)] = { name: pre + ' Healing Draught', icon: '❤️', type: 'use', tier: i + 1, stack: 20, heal: hp, value: 8 * Math.pow(3, i), cd: 12 };
  ITEMS['mpot' + (i + 1)] = { name: pre + ' Mana Tonic', icon: '💙', type: 'use', tier: i + 1, stack: 20, mana: mp, value: 8 * Math.pow(3, i), cd: 12 };
});
ITEMS.elixir = { name: 'Elixir of Might', icon: '🧉', type: 'use', tier: 2, stack: 20, buff: { id: 'elixir', dur: 300, stats: { powerMul: 0.1 } }, value: 40, cd: 1 };
ITEMS.writ = { name: 'Siege Writ', icon: '📜', type: 'special', stack: 5, value: 400,
  desc: 'A sealed declaration of war. Use at a rival Hearth (stage 2+) to declare a siege upon it.' };
ITEMS.deed = { name: 'Homestead Deed', icon: '🏡', type: 'special', stack: 1, value: 1500,
  desc: 'Grants the right to raise a homestead in the wilds of a Village-stage (or higher) Hearth\'s territory.' };
ITEMS.recall = { name: 'Hearth Recall Stone', icon: '🔮', type: 'use', stack: 10, value: 30, recall: true, cd: 120,
  desc: 'Returns you to your bound Hearth (citizenship) or the Wayfarer\'s Landing after a 6s channel.' };

// ---- equipment
export const SLOTS = ['weapon', 'head', 'chest', 'legs', 'hands', 'feet'];
export const SLOT_NAMES = { weapon: 'Weapon', head: 'Head', chest: 'Chest', legs: 'Legs', hands: 'Hands', feet: 'Feet' };
export const WEAPONS = {
  sword: { name: 'Longsword', icon: '⚔️', for: ['guardian', 'warrior'], mat: 'ingot', mat2: 'leather', st: 'forge' },
  daggers: { name: 'Daggers', icon: '🗡️', for: ['rogue'], mat: 'ingot', mat2: 'leather', st: 'forge' },
  bow: { name: 'Longbow', icon: '🏹', for: ['ranger'], mat: 'plank', mat2: 'leather', st: 'workbench' },
  staff: { name: 'Staff', icon: '🪄', for: ['mage', 'summoner'], mat: 'plank', mat2: 'ext', st: 'workbench' },
  mace: { name: 'Mace', icon: '🔨', for: ['cleric'], mat: 'ingot', mat2: 'plank', st: 'forge' },
  lute: { name: 'Lute', icon: '🪕', for: ['bard'], mat: 'plank', mat2: 'ext', st: 'workbench' },
};
export const ARMORS = {
  plate: { name: 'Plate', mat: 'ingot', mat2: 'leather', st: 'forge', armor: 1.0, hp: 1.0, power: 0.15, mana: 0 },
  leather: { name: 'Leather', mat: 'leather', mat2: 'plank', st: 'workbench', armor: 0.6, hp: 0.65, power: 0.6, mana: 0.3 },
  cloth: { name: 'Spellweave', mat: 'ext', mat2: 'leather', st: 'workbench', armor: 0.3, hp: 0.45, power: 0.85, mana: 1.0 },
};
const ARMOR_PIECES = {
  plate: { head: 'Helm', chest: 'Breastplate', legs: 'Greaves', hands: 'Gauntlets', feet: 'Sabatons' },
  leather: { head: 'Hood', chest: 'Jerkin', legs: 'Leggings', hands: 'Gloves', feet: 'Boots' },
  cloth: { head: 'Cowl', chest: 'Robe', legs: 'Trousers', hands: 'Wraps', feet: 'Slippers' },
};
const SLOT_WEIGHT = { head: 0.6, chest: 1.0, legs: 0.8, hands: 0.5, feet: 0.5 };
const SLOT_COUNT = { head: 3, chest: 5, legs: 4, hands: 2, feet: 2 };
const SLOT_ICON = { head: '⛑️', chest: '🥋', legs: '👖', hands: '🧤', feet: '🥾' };
export const TIER_LEVEL = [0, 1, 8, 16, 22];
const TIER_PREFIX = {
  ingot: ['', 'Copper', 'Iron', 'Starsteel', 'Riftforged'],
  plank: ['', 'Pine', 'Oak', 'Ironwood', 'Riftforged'],
  leather: ['', 'Rough', 'Thick', 'Drake', 'Riftforged'],
  ext: ['', 'Sunleaf', 'Moonbloom', 'Embermoss', 'Riftforged'],
};
const WPOWER = [0, 8, 20, 34, 52];
const APOW = { armor: [0, 7, 16, 27, 40], hp: [0, 16, 38, 64, 96], power: [0, 2, 5, 9, 14], mana: [0, 10, 24, 42, 64] };
for (let tier = 1; tier <= 4; tier++) {
  for (const [wk, w] of Object.entries(WEAPONS)) {
    ITEMS[`${wk}_${tier}`] = { name: `${TIER_PREFIX[w.mat][tier]} ${w.name}`, icon: w.icon, type: 'gear', slot: 'weapon', wtype: wk, tier,
      lvl: TIER_LEVEL[tier], base: { power: WPOWER[tier] }, value: 15 * tier * tier, stack: 1 };
  }
  for (const [ak, a] of Object.entries(ARMORS)) {
    for (const slot of SLOTS.slice(1)) {
      const w = SLOT_WEIGHT[slot];
      const base = {};
      for (const s of ['armor', 'hp', 'power', 'mana']) {
        const v = Math.round(APOW[s][tier] * a[s] * w);
        if (v > 0) base[s] = v;
      }
      ITEMS[`${ak}_${slot}_${tier}`] = { name: `${TIER_PREFIX[a.mat][tier]} ${ARMOR_PIECES[ak][slot]}`, icon: SLOT_ICON[slot], type: 'gear', slot, atype: ak, tier,
        lvl: TIER_LEVEL[tier], base, value: Math.round(10 * tier * tier * w), stack: 1 };
    }
  }
}

// ---------------------------------------------------------------- recipes
// st: station; skill: process|craft; tier gate by hearth stage + profession level
export const STATIONS = {
  mill: { name: 'Sawmill', kind: 'process' },
  smelter: { name: 'Smelter', kind: 'process' },
  tannery: { name: 'Tannery', kind: 'process' },
  alchemy: { name: 'Alchemy Lab', kind: 'process' },
  forge: { name: 'Forge', kind: 'craft' },
  workbench: { name: 'Workbench', kind: 'craft' },
};
export const PROF_TIER_LVL = [0, 1, 10, 20, 28];
export const RECIPES = {};
const PROC = { plank: ['log', 'mill'], ingot: ['ore', 'smelter'], leather: ['hide', 'tannery'], ext: ['herb', 'alchemy'] };
for (let t = 1; t <= 3; t++) {
  for (const [out, [inp, st]] of Object.entries(PROC)) {
    RECIPES[out + t] = { out: out + t, n: 1, in: { [inp + t]: 2 }, st, skill: 'process', tier: t, xp: 6 * t };
  }
  RECIPES['hpot' + t] = { out: 'hpot' + t, n: 2, in: { ['ext' + t]: 1, ['herb' + t]: 1 }, st: 'alchemy', skill: 'process', tier: t, xp: 8 * t };
  RECIPES['mpot' + t] = { out: 'mpot' + t, n: 2, in: { ['ext' + t]: 1, ['plank' + t]: 1 }, st: 'alchemy', skill: 'process', tier: t, xp: 8 * t };
}
RECIPES.elixir = { out: 'elixir', n: 1, in: { ext2: 2, hide2: 1 }, st: 'alchemy', skill: 'process', tier: 2, xp: 20 };
for (let t = 1; t <= 4; t++) {
  const mt = Math.min(t, 3);
  const extra = t === 4 ? { riftshard: 2 } : {};
  const mul = t === 4 ? 2 : 1;
  for (const [wk, w] of Object.entries(WEAPONS)) {
    RECIPES[`${wk}_${t}`] = { out: `${wk}_${t}`, n: 1, in: { [w.mat + mt]: 4 * mul, [w.mat2 + mt]: 2 * mul, ...extra }, st: w.st, skill: 'craft', tier: t, xp: 25 * t };
  }
  for (const [ak, a] of Object.entries(ARMORS)) {
    for (const slot of SLOTS.slice(1)) {
      RECIPES[`${ak}_${slot}_${t}`] = { out: `${ak}_${slot}_${t}`, n: 1, in: { [a.mat + mt]: SLOT_COUNT[slot] * mul, [a.mat2 + mt]: 1 * mul, ...extra }, st: a.st, skill: 'craft', tier: t, xp: 12 * t * SLOT_COUNT[slot] / 2 };
    }
  }
}
RECIPES.writ = { out: 'writ', n: 1, in: { ingot2: 8, plank2: 8, ext2: 4 }, gold: 250, st: 'workbench', skill: 'craft', tier: 2, xp: 80 };
RECIPES.recall = { out: 'recall', n: 2, in: { ext1: 2, ore1: 2 }, st: 'alchemy', skill: 'process', tier: 1, xp: 6 };

export function profLevel(xp) {
  // level n requires 40*n*(n-1) total xp
  let l = 1;
  while (l < 40 && xp >= 40 * l * (l + 1)) l++;
  return l;
}
export function profXpFor(level) { return 40 * level * (level - 1); }

// ---------------------------------------------------------------- mobs
// hp/dmg are multipliers on level-scaled baselines.
export const MOBS = {
  wolf: { name: 'Greymaw Wolf', model: 'wolf', color: 0x7b7d80, hp: 0.8, dmg: 0.9, spd: 7.5, aggro: 13, loot: ['hide'] },
  boar: { name: 'Bristleback Boar', model: 'boar', color: 0x6b4a2f, hp: 1.05, dmg: 0.9, spd: 6.5, aggro: 0, loot: ['hide'] },
  bandit: { name: 'Roadside Brigand', model: 'humanoid', color: 0x8c3b2e, weapon: 'sword', hp: 1.0, dmg: 1.0, spd: 6.5, aggro: 15, loot: ['gold', 'gear'] },
  archer: { name: 'Brigand Bowman', model: 'humanoid', color: 0x6d5a2c, weapon: 'bow', hp: 0.8, dmg: 0.95, spd: 6.5, aggro: 20, ranged: 20, loot: ['gold', 'gear'] },
  spider: { name: 'Thicket Spider', model: 'spider', color: 0x2b2b30, hp: 0.9, dmg: 1.0, spd: 7, aggro: 11, loot: ['hide', 'herb'] },
  cragling: { name: 'Cragling', model: 'golem', color: 0x8a8378, hp: 1.35, dmg: 0.9, spd: 5, aggro: 11, loot: ['ore'] },
  troll: { name: 'Hill Troll', model: 'troll', color: 0x5d7a55, hp: 4.5, dmg: 1.7, spd: 6, aggro: 15, elite: true, scale: 1.7, loot: ['gold', 'gear', 'hide'] },
  frostwolf: { name: 'Rimefang', model: 'wolf', color: 0xdfe8f0, hp: 1.0, dmg: 1.1, spd: 8, aggro: 15, loot: ['hide'] },
  yeti: { name: 'Snowhulk', model: 'troll', color: 0xe8eef2, hp: 5, dmg: 1.8, spd: 6, aggro: 15, elite: true, scale: 1.9, loot: ['gold', 'gear', 'hide'] },
  crab: { name: 'Shoreclaw', model: 'crab', color: 0xc0583a, hp: 1.15, dmg: 0.8, spd: 5, aggro: 7, loot: ['hide'] },
  wraith: { name: 'Ashen Wraith', model: 'wraith', color: 0x3a3340, hp: 0.9, dmg: 1.25, spd: 7, aggro: 18, ranged: 16, loot: ['herb', 'gear'] },
  hound: { name: 'Cinder Hound', model: 'wolf', color: 0x7a2a1a, hp: 1.0, dmg: 1.2, spd: 8, aggro: 16, loot: ['hide'] },
  cultist: { name: 'Rift Cultist', model: 'humanoid', color: 0x5a2a7a, weapon: 'staff', hp: 0.9, dmg: 1.15, spd: 6.5, aggro: 18, ranged: 18, loot: ['gold', 'gear', 'herb'] },
  treant: { name: 'Elder Treant', model: 'treant', color: 0x4d3a26, hp: 5, dmg: 1.5, spd: 4.5, aggro: 12, elite: true, scale: 1.6, loot: ['log', 'gear', 'gold'] },
  // event / special
  raider: { name: 'Warband Raider', model: 'humanoid', color: 0x3a3a3a, weapon: 'sword', hp: 1.3, dmg: 1.15, spd: 6.5, aggro: 18, loot: ['gold'] },
  warchief: { name: 'Warband Chieftain', model: 'troll', color: 0x5a2020, hp: 9, dmg: 2.0, spd: 6, aggro: 20, elite: true, boss: true, scale: 2.0, loot: ['gold', 'gear', 'shard'] },
  hollowguard: { name: 'Hollow Sentinel', model: 'golem', color: 0x3c4a5e, hp: 2.5, dmg: 1.4, spd: 5.5, aggro: 14, elite: true, scale: 1.3, loot: ['ore', 'gear', 'gold'] },
  tyrant: { name: 'Hollow Tyrant', model: 'golem', color: 0x6a2ab0, hp: 16, dmg: 2.4, spd: 5.5, aggro: 18, elite: true, boss: true, scale: 2.6, loot: ['gold', 'gear', 'shard', 'shard'] },
  wyrm: { name: 'Emberwyrm', model: 'wyrm', color: 0xb8401a, hp: 45, dmg: 3.0, spd: 6, aggro: 22, elite: true, boss: true, worldboss: true, scale: 3.2, ranged: 14, loot: ['gold', 'gear', 'gear', 'shard', 'shard', 'shard'] },
  guard: { name: 'Hearth Warden', model: 'humanoid', color: 0x3060a0, weapon: 'sword', hp: 2.2, dmg: 1.3, spd: 7, aggro: 22, faction: 'guard', loot: [] },
  familiar: { name: 'Spirit Familiar', model: 'wolf', color: 0x5fe0d0, hp: 1.1, dmg: 0.55, spd: 9, aggro: 0, pet: true, loot: [] },
  wisp: { name: 'Spirit Wisp', model: 'wisp', color: 0x9ff0ff, hp: 0.4, dmg: 0.5, spd: 9, aggro: 0, pet: true, ranged: 14, loot: [] },
};
export const BIOME_MOBS = {
  grass: ['wolf', 'boar', 'bandit', 'archer'],
  forest: ['wolf', 'spider', 'bandit', 'boar', 'spider'],
  rock: ['cragling', 'archer', 'cragling', 'wolf'],
  snow: ['frostwolf', 'frostwolf', 'cragling'],
  sand: ['crab', 'crab', 'bandit'],
  ash: ['wraith', 'hound', 'cultist'],
};
export const BIOME_ELITES = { grass: 'troll', forest: 'treant', rock: 'troll', snow: 'yeti', sand: 'troll', ash: 'tyrant' };

// ---------------------------------------------------------------- hearths
export const STAGES = ['Wilds', 'Encampment', 'Hamlet', 'Village', 'Town', 'City', 'Metropolis'];
export const STAGE_XP = [0, 300, 1100, 3000, 7000, 14000, 26000];
export const HEARTH_TYPES = {
  sanctum: { name: 'Sanctum', icon: '✨', color: '#f0d070', desc: 'A divine hearth. Citizens earn +10% experience and healing. Mayor: the citizen with the most devotion (quests completed here).', election: 'devotion' },
  market: { name: 'Market', icon: '💰', color: '#60c080', desc: 'An economic hearth. Lower market tax, +25% caravan payouts on arrival. Mayor: the highest gold bid.', election: 'bid' },
  bastion: { name: 'Bastion', icon: '🛡️', color: '#d06050', desc: 'A military hearth. Stronger wardens; citizens see Outlaws on the map and collect bounties. Mayor: most kills in the territory.', election: 'kills' },
  athenaeum: { name: 'Athenaeum', icon: '📚', color: '#6090e0', desc: 'A scientific hearth. Citizens gain +15% profession XP and better craft quality. Mayor: popular vote among citizens.', election: 'vote' },
};
export const PROJECTS = {
  walls: { name: 'Stone Walls', cost: 1500, minStage: 3, desc: 'Hearthstone gains +60% health during sieges and assaults.' },
  barracks: { name: 'Barracks', cost: 1200, minStage: 3, desc: '+3 wardens, and wardens hit 30% harder.' },
  market_hall: { name: 'Market Hall', cost: 1000, minStage: 3, desc: 'Vendor prices -10% for everyone; market tax income +25%.' },
  shrine: { name: 'Hearth Shrine', cost: 1200, minStage: 3, desc: 'Citizens in the territory gain the Hearth\'s Blessing: +5% XP and +5% power.' },
  workshop: { name: 'Guild Workshop', cost: 1000, minStage: 3, desc: '+10% craft quality and 20% chance of double processing yield here.' },
};
// What each stage unlocks (also used by UI)
export const STAGE_UNLOCKS = [
  'Untamed wilds. Kill, gather and quest here to kindle the Hearth.',
  'Vendor, notice board, trade post (caravans), tier 1 processing.',
  'Regional market, citizenship, trainer, tier 1 crafting, tier 2 processing.',
  'Mayor elections & civic projects, homestead deeds, tier 2 crafting, tier 3 processing. A Hollow opens nearby. Vassals: neighbouring hearths are capped below this stage.',
  'Tier 3 crafting, improved vendor stock, more wardens.',
  'Tier 4 (Riftforged) crafting. An Emberwyrm makes its lair in the territory.',
  'Metropolis: citizens gain a permanent +5% power aura in the territory.',
];
export function processTierAt(stage) { return Math.min(3, stage); }
export function craftTierAt(stage) { return Math.max(0, Math.min(4, stage - 1)); }

// vendor stock by hearth stage
export function vendorStock(stage) {
  const s = ['hpot1', 'mpot1', 'recall'];
  if (stage >= 2) s.push('hpot2', 'mpot2');
  if (stage >= 4) s.push('hpot3', 'mpot3', 'elixir');
  const gearTier = stage >= 4 ? 2 : 1;
  for (const w of Object.keys(WEAPONS)) s.push(`${w}_${gearTier}`);
  for (const a of Object.keys(ARMORS)) s.push(`${a}_chest_${gearTier}`, `${a}_head_${gearTier}`, `${a}_legs_${gearTier}`);
  return s;
}
export const VENDOR_MARKUP = 3; // buy price = value * markup

export const CONFIG_DEFAULTS = {
  termMinutes: 30, // mayoral term length
  siegeWarmup: 180, // seconds between declaring and the battle
  siegeDuration: 480,
  warbandMin: 1200, warbandMax: 2100, // seconds between warband assaults on stage 3+ hearths
  dayLength: 1440, // seconds per full day
};
