# Diamond District

A cozy first-person jeweler game. Buy loose diamonds, gems and metal (watch out for dealers passing off fakes), design your own custom jewelry, craft it at the bench in a skill minigame that sets the craftsmanship grade, then sell it from your display case or deliver it on commission. Walk-ins selling old pieces are a side source of materials. See `design/DESIGN.md`.

## ▶ Play

**https://dempking.github.io/Diamond-District/**: the 3D counter prototype runs in the browser (desktop Chrome, Edge, Firefox or Safari).

Hosting: GitHub Pages, Settings → Pages → Deploy from a branch → `claude/gallant-meitner-wi65zo`, folder `/ (root)`. Every push to that branch redeploys.

## Layout

- `design/canvas/` – the design canvas mock-ups (game overview, counter screen, workbench minigame, art direction, customer component). Each `.dc.html` is one artboard; `canvas.json` lays them out.
- `prototype/web/` – the 3D counter prototype (three.js 0.170, loaded from jsDelivr). Serve the folder and open `index.html`:
  `cd prototype/web && python3 -m http.server 8000`
- `prototype/shot.cjs` – Playwright screenshot/click test for the prototype.

- `tools/blender/` – Blender prop pipeline (bpy 5.0.1): builds every prop as GLB; `glb2json.cjs` converts them for the web prototype.
- `tools/illustrate/` – 2D customer illustration rig: `editor.html` (character editor) and `render.cjs` (batch renders a cast × 7 expressions to PNG). The game uses 520×640 WebP copies in `prototype/web/assets/customers_game/`.
