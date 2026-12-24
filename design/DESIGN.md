# Diamond District: core loop (revised)

The heart of the game is **making custom jewelry you design yourself**:
1. You buy loose stones and raw metal.
2. You design a piece.
3. You craft it at the bench.
4. You sell it or deliver it to the client who ordered it.

Buying used items from walk-in sellers is a **secondary** source of materials and an occasional surprise. It is no longer the main activity.

## Day structure

| Phase | Where | What you do |
|---|---|---|
| Morning: **Buy supplies** | Counter, on the old computer (supplier terminal) and from dealers who visit the window | Buy loose gems and diamonds, and metal by the gram, at the day's prices. Check what you buy with the bench tools, because dealers can misgrade a stone or pass off a synthetic or treated one. |
| **Design** | Sketch pad / design studio | Pick a piece type, metal, band or chain style, setting, and the stones from your stock. You see a live 3D preview, the material cost, the bench hours, the difficulty and an estimated value. Then save the design. |
| **Craft** | Workbench (3D minigame) | Make a saved design. The stages and how hard they are come from the design: more stones means more setting stages, and a harder setting means a narrower zone. Your skill decides the craftsmanship grade. |
| Afternoon: **Sell** | Counter | Customers come to buy from the display case or to place **commissions** (for example "engagement ring, budget $3,000, loves sapphires"). You quote, they accept or haggle, and you deliver later. Now and then a walk-in sells an old piece or scrap, which is the secondary mechanic and keeps the appraisal tools in use. |
| Evening | Ledger | Rent, profit, reputation. Unlock better suppliers and shop upgrades. |

## Materials

- **Metals** (priced per gram; the price moves a little each day): silver 925, gold in 14k, 18k and 24k (yellow, white or rose), and platinum. Each fineness affects the colour, the value and how hard the metal is to work.
- **Diamonds**: carat, cut, colour (D to K), and clarity (IF to I1). The price is roughly carat^1.8 × base × colour factor × clarity factor × cut factor.
- **Coloured gems**: sapphire, ruby, emerald, garnet, amethyst, topaz, pearl. Each has a carat weight and a quality grade (A, AA, AAA).
- **Risks when buying**:
  - Cubic zirconia or moissanite sold as diamond: the loupe or a diamond tester catches it.
  - Glass-filled ruby: the loupe catches it.
  - Plated metal: the acid test catches it.
  - Overstated carat: the scale catches it.
  - Stolen goods: the hot sheet catches them.
- **Reward for catching them**: +2 rep for a fake, +1 for a wrong grade or weight (when you call the lie out with a tool result to back it up), +2 for turning down stolen goods the hot sheet matched.

## Design (what the player chooses)

- **Piece type**: ring, pendant, earrings (a pair), bracelet, or necklace.
- **Metal and colour.**
- **Band, chain or frame**:
  - for rings, the profile (flat, comfort, knife-edge, twisted) and the width;
  - for chains, the link type and length.
- **Setting**: prong solitaire (4 or 6 prongs), bezel, halo, three-stone, pavé band, or channel.
- **Stone slots** filled from inventory: one centre stone plus accents, depending on the setting.
- **Finish**: high polish, brushed, or hammered. Engraving is optional.

The game computes from the design:
- **metal grams**, and so the cost;
- **bench hours**;
- the **stages** (shape/cast, solder, one set stage per stone group, polish);
- the **difficulty** (zone width and marker speed);
- the **style tags** that customers react to: classic, bold, vintage, minimal, and so on;
- a **base value**, which is the materials plus a design premium.

The **final value** is the base value × the craftsmanship grade (Masterwork ×1.6, Fine ×1.25, Standard ×1, Rough ×0.6). A chipped stone multiplies it by ×0.6.

## Shared state

All scenes share one save, held in `site/shared/state.js` in localStorage. That save holds:
- cash, the day, reputation and shop tier;
- the material inventory: metals in grams and stones as individual items;
- saved designs;
- pieces in progress and finished pieces;
- the display case;
- open commissions.

Scenes are separate pages (index.html is the counter, bench.html the workbench, design.html the design studio) and move between each other with links.

## How each part plays (December 2026 revamp)

- **Appraising**: tools only report what they see. The player compares that with the claim and presses *Call it out*. Right with proof: the price collapses and rep goes up. Wrong or unproven: it costs patience. Rules: `reading`, `callsFor`, `judge` in `counter-data.js`.
- **Haggling**: three offers (10, 20 or 35% off). Every seller has a hidden lowest price, and shady ones have more room. Out of patience plus one push means they walk (rep -1).
- **Selling**: a customer's tastes start mostly hidden. *Talk it up* finds them, raises what they'll pay (8% a hit) and writes them in the Shop book. Buyers can be shown other pieces, met in the middle, or offered a made-to-order piece.
- **Commissions**: ask for time, money or half up front, twice at most. Better work than asked for earns a tip; some clients want Fine work.
- **Display case**: feature, put away, or take apart for metal and stones.
- **Regulars**: trust 0 to 100 shown as five hearts (`shared/clients.js`).
- **Market**: morning paper, a fashion that pays 15% more, price history, stone sales (`shared/market.js`).
- **Progress**: ranks with perks, goals with rewards, bench skills (`shared/progress.js`), and one-off shop fittings (`shared/fittings.js`), all in the Shop book.
- **Bench**: most stages take several blows and the gold moves after each; three perfects in a row widen it. Patterns can be copied, thrown out, or refitted with new stones.
- **Sketch pad**: *Give me an idea*, who'd like the piece, and an order checklist.
- **Mine**: two-tap swing with a closing ring, and a crack that fills up to a two-stone crystal pocket.
- **Cutters**: cut for weight, balanced, or for sparkle.
- **Shop cat**: mood, treats and play; a happy cat charms the first buyer and sometimes leaves a rough stone.
- **Saves**: back up and restore as a file or code; go back to an earlier morning. New fields are filled in when an old save loads, so the version number stays 1.
