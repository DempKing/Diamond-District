# Diamond District

A cozy first-person jeweler game. Buy loose diamonds, gems and metal (watch out for dealers passing off fakes), design your own custom jewelry, craft it at the bench in a skill minigame that sets the craftsmanship grade, then sell it from your display case or deliver it on commission. Walk-ins selling old pieces are a side source of materials. See `design/DESIGN.md`.

## ▶ Play

**https://dempking.github.io/Diamond-District/**: opens the main menu (3 save slots). Runs in desktop Chrome, Edge, Firefox or Safari.

Scenes: `menu.html` (main menu), `index.html` (the counter: buy supplies, sell, ledger), `bench.html` (3D workbench: design a piece on the sketch pad, then craft it), `design.html` (the sketch pad; the workbench opens it as an overlay). Press ☰ or Esc in any scene for the in-game menu.

Hosting: GitHub Pages, Settings → Pages → Deploy from a branch → `claude/gallant-meitner-wi65zo`, folder `/ (root)`. Every push to that branch redeploys.

## Layout

- `design/canvas/` – the design canvas mock-ups (game overview, counter screen, workbench minigame, art direction, customer component). Each `.dc.html` is one artboard; `canvas.json` lays them out.
- `prototype/web/` – the playable prototype (three.js 0.170, loaded from jsDelivr). `shared/state.js` holds the save data and item tables; `shared/menu.js` is the in-game menu; `shared/orders.js` tracks commissions (what each still needs, time left, delivery) behind the Orders button; `shared/look.js` is the shared 3D look (textures, time-of-day light, bloom and colour grade); `shared/theme.css` styles all the UI and `shared/icons.js` holds its icons (fonts are self-hosted in `shared/fonts/`); `shared/cat.js` + `cat-scene.js` are the shop cat (visits from day 13, adoption, its bed by the window). Serve the folder and open `menu.html`:
  `cd prototype/web && python3 -m http.server 8000`
  Game rules without any 3D: `counter-data.js` (sellers, buyers, haggling), `bench-logic.js`, `design-logic.js`, and in `shared/`: `progress.js`, `clients.js`, `market.js`, `fittings.js`, `lapidary.js`, `cat.js`. `shared/shopbook.js` is the Shop book.
- `prototype/shot.cjs` – Playwright screenshot/click test for the prototype.
- `prototype/tests/` – Playwright runs: `play.cjs` (scripted days at the counter), `bench_shot.cjs` (workbench crafts), `e2e.cjs` (all scenes load, menu works). They expect a local three.js copy, since they serve a local build.

- `tools/blender/` – Blender prop pipeline (bpy 5.0.1): builds every prop as GLB (`build_props.py` for the counter, `build_bench.py` for the workbench); `glb2json.cjs` converts them for the web prototype.
- `tools/characters/` – the customers: sculpted in code and rendered with Blender (bpy 5.3.1) into transparent cut-outs, 18 people × 7 moods. `cast.py` describes each person; `render.py` then `pack.py` write `prototype/web/assets/customers_game/`.
- `tools/illustrate/` – the earlier 2D customer illustrator, no longer used by the game.
