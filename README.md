# Diamond District

A cozy first-person jeweler game. You run a small shop: customers bring jewelry and raw materials (gems, gold, silver) to sell. Appraise them, buy or pass (some are fake, some are stolen), craft them into finished pieces at the bench, and sell them. A better shop brings better customers and suppliers.

## Layout

- `design/canvas/` – the design canvas mock-ups (game overview, counter screen, workbench minigame, art direction, customer component). Each `.dc.html` is one artboard; `canvas.json` lays them out.
- `prototype/web/` – the 3D counter prototype (three.js 0.170, loaded from jsDelivr). Serve the folder and open `index.html`:
  `cd prototype/web && python3 -m http.server 8000`
- `prototype/shot.cjs` – Playwright screenshot/click test for the prototype.

Coming next: `tools/blender/` (Blender prop pipeline, exports GLB) and `tools/illustrate/` (2D customer illustration tool).
