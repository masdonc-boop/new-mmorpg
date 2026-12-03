# Riftlands: Age of Hearths

A browser MMORPG built around a **living, player-shaped world**. Settlements grow, become vassals, elect mayors, get besieged and burn down based on what players do.

The game is original: its own world, names, lore and art. Its design draws on the "node" family of sandbox MMOs (Ashes of Creation is the obvious reference) and changes them where that made the game better (see [Design changes](#design-changes-vs-the-genre-template)).

- **Server:** Node.js plus WebSockets. Authoritative 20 Hz simulation with JSON persistence.
- **Client:** Three.js (low-poly, flat-shaded) with an HTML/CSS HUD. Nothing to install in the browser.

## Running it

```bash
npm install
npm start               # http://localhost:3000
npm run dev             # same, with /dev cheat commands enabled
```

Open the page, pick a name and password (new names register automatically), and build a character. Open several tabs or invite friends on your LAN to play together.

| Env var | Default | Meaning |
|---|---|---|
| `PORT` | 3000 | HTTP + WebSocket port |
| `DEV` | off | enables `/dev` chat commands (level, gold, items, teleport, hearth XP, warbands…) |
| `DATA_DIR` | `./data` | where `accounts.json` and `world.json` are saved (autosave every 30s and on shutdown) |
| `HEARTH_XP_MUL` | 1 | speeds up settlement growth for small servers |
| `TERM_MINUTES` | 30 | mayoral term length |
| `SIEGE_WARMUP` / `SIEGE_DURATION` | 180 / 480 | siege timings in seconds |

Tests (run them against a running dev server):

```bash
DEV=1 PORT=3111 node server/index.js &
URL=ws://localhost:3111/ws node tools/smoke.js     # bots log in, fight, gather
URL=ws://localhost:3111/ws node tools/flowtest.js  # end-to-end: growth, vassals, crafting, market, caravans, party, sieges
```

## Controls

| Keys | Action |
|---|---|
| `W A S D` | move (relative to the camera) |
| Mouse drag / wheel | orbit / zoom the camera (holding both buttons runs forward) |
| Left-click / `Tab` | select / cycle enemy targets |
| Right-click | attack / gather / loot / talk |
| `1`–`5` | abilities |
| `6` / `7` | healing / mana potion |
| `R` | auto-attack |
| `Shift` | dodge roll (i-frames) |
| `Space` | jump |
| `Z` | mount |
| `E` / `F` | interact |
| `I` / `C` / `H` / `M` / `L` / `O` / `F1` | bags / character / settlement / map / quests / party & guild / guide |
| `Enter` | chat (`/help` lists commands such as `/p`, `/g`, `/w name`, `/invite`, `/gcreate`, `/roll`, `/who`, `/stuck`) |

## The game

### Hearths: the node system
The continent holds **eleven Hearths**. Each controls the territory closest to it. Killing monsters, gathering, crafting, completing notice-board tasks and delivering caravans in a territory all give that hearth XP. Each hearth advances through seven stages:

**Wilds → Encampment → Hamlet → Village → Town → City → Metropolis**

Each stage physically rebuilds the settlement (tents become huts, then houses, walls, temples and keeps) and unlocks more:
- vendors, then higher-tier processing and crafting stations
- a regional market and a trade post
- citizenship, a trainer, and more wardens
- **world content**: a Hollow with Rift Shard bosses opens near every Village, and an Emberwyrm makes its lair near every City

**Vassalage.** Once a hearth reaches Village, its road-neighbours become its vassals. A vassal cannot grow beyond one stage below its overlord and tithes 10% of its growth upward. The only way to free a vassal is to raze the overlord, so the server as a whole decides where its cities rise.

**Four hearth types** shape government:
- **Sanctum:** the mayor is the citizen with the most devotion (board tasks).
- **Market:** the highest bidder wins; losing bids are refunded.
- **Bastion:** the citizen with the most kills in the territory wins. Bastion citizens can also see outlaws on their map.
- **Athenaeum:** the mayor is chosen by popular vote.

Each type also gives its citizens a different bonus. Mayors set the tax rate and spend the treasury on civic projects (walls, barracks, market hall, shrine, workshop).

### Sieges and warbands
A crafted **Siege Writ** declares war on any Hamlet or larger hearth, and the whole world gets a warning. When the battle starts, attackers and defenders inside a 130 m battlefield can fight freely without infamy. If the attackers shatter the Hearthstone, the hearth is **razed to the Wilds**, its treasury is plundered and its vassals are freed. If the defenders hold, the hearth gains immunity.

**Monster warbands** periodically march on Villages and larger hearths. If the warband wins, the hearth drops a stage.

### Classes: 8 × 8 = 64
Pick a **primary archetype**: Guardian, Warrior, Rogue, Ranger, Mage, Summoner, Cleric or Bard. It gives you five abilities, unlocking at levels 1, 2, 4, 7 and 10.

Pick a **secondary archetype**. It is an augment that changes *every* ability:
- Venom adds poison.
- Bulwark adds shields.
- Spiritbound summons wisps.
- Harmony spreads heals to the party.

Every combination has its own class name, for example a Mage/Cleric is a *Lightweaver*. You can retrain your secondary at any trainer.

### Outlaws (open-world PvP)
- **Combatant:** attacking a player flags you for 60s.
- **Outlaw:** killing a non-combatant makes you an Outlaw. You gain **infamy**, deal less damage, wardens attack you, vendors refuse you, Bastion citizens can track you, and you may drop *equipped gear* on death.
- **Clearing infamy:** kill monsters to burn it off.
- **Death penalties:** peaceful players drop more materials on death than combatants do, so fighting back is rewarded. Everyone takes experience debt.
- **Safety:** the Landing is a strict sanctuary, and party and guild members cannot hurt each other.

### Artisanship and the economy
1. **Gather** wood, ore, herbs and hides (gathering tiers by skill level).
2. **Process** them at a Sawmill, Smelter, Tannery or Alchemy Lab.
3. **Craft** at a Forge or Workbench.

Station tiers are gated by hearth stage. Skill above a recipe's requirement raises the rarity of crafted items. Gear and consumables come in tiers 1–4.

- **Regional markets:** each settlement has its own order book. The UI shows prices elsewhere, so hauling goods to where they are scarce pays.
- **Caravans:** load materials onto a caravan and escort it by road. Payout grows with distance. Anyone can attack a caravan, and a destroyed caravan spills its cargo. Insurance is optional.
- **Homesteads:** buy a deed from a Village and own a house in the countryside with storage, tier 2 stations and a respawn point. It goes dormant if its hearth falls.

### The rest
- **Party** (shared XP and kill credit, group buffs) and **guilds** (permanent allies who join sieges together).
- Notice-board tasks that rotate every 15 minutes, and a tutorial chain.
- A day/night cycle in which monsters hit harder at night, plus rain and fog.
- Mounts, dodge rolls with i-frames, telegraphed boss slams.
- A minimap and a world map with level bands, vassal links and live siege/warband markers.

## Design changes vs. the genre template
- **Growth comes from everything.** Gathering, crafting, board tasks and caravans grow hearths too, not just monster XP, so non-combat players shape the map as much as fighters.
- **Elections fit the hearth type.** Each type picks its mayor in a way that rewards a different kind of play: devotion, wealth, valor or popularity.
- **Readable PvP.** Combatants drop fewer materials than peaceful players who don't fight back, so self-defence is rewarded. Outlaws are tracked and hunted systemically by wardens and Bastion citizens.
- **Siege immunity after a successful defence** prevents endless re-sieging of the same hearth.
- **Caravans work for solo players.** A single player can run one; insurance limits the loss, and distance multiplies the reward.
- **Short sessions matter.** Tasks rotate every 15 minutes and warbands arrive every 20–35 minutes, so there is always a shared event to join.

## Code layout
```
shared/   rng.js (seeded noise)  data.js (all game data)  world.js (deterministic world generation, used by server and client)
server/   index.js (http/ws/auth)  world.js (entities, tick, snapshots)  combat.js  ai.js  hearths.js  economy.js  social.js
client/   index.html  style.css  js/{main, scene, models, entities, fx, ui, minimap}.js
tools/    smoke.js, flowtest.js (bot tests)
```
The world is generated from a seed on both sides, so the server only streams entities.
