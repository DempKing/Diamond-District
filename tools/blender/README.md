# Diamond District – Blender prop pipeline

Builds every 3D prop of the shop with Blender's Python API (`bpy` 5.0.1 as a pip module, no Blender GUI)
and exports one `.glb` per prop for the three.js prototype in `../../prototype/web`.

## Setup

```sh
pip install uv && uv python install 3.11
uv venv -p 3.11 .venv
uv pip install --python .venv/bin/python bpy==5.0.1
```

## Run

```sh
.venv/bin/python build_props.py --list                                   # what exists
.venv/bin/python build_props.py --out out             # build everything (~3 s)
.venv/bin/python build_props.py --out out --only scale lamp
.venv/bin/python build_props.py --out out --preview                      # + out/preview/<name>.png (Cycles CPU, 24 spp)
```

Each run writes `<name>.glb` and updates `manifest.json` in `--out` (name, file, `size_m` as
[width, height, depth] in three.js axes, triangle count, bytes, named nodes, notes).
Textures generated with numpy are cached in `.texcache/` (delete it to regenerate) and embedded as JPEG.

## Layout

```
build_props.py        CLI: discovers props/*.py, builds each in a clean scene, exports, previews, manifest
props/_lib.py         helpers: materials (Principled -> glTF), numpy textures, lathe/box/cyl/torus/plane,
                      bevel/subsurf/solidify modifiers, instancing, brilliant-cut gem, tri counts
props/tools.py        scale, acid_kit, loupe, clipboard, notepad      (clickable bench tools)
props/furniture.py    lamp, crt, clock, safe, radio
props/decor.py        ringbox_red, ringbox_blue, plant, bust          (+ ring_band / chain helpers)
props/jewelry.py      ring_gold, chain, sapphire_rough, tennis_bracelet, solitaire  (real-world size)
```

## Adding a prop

1. In any `props/*.py` (or a new file) write `def my_prop():` that builds into the current (already reset)
   scene and returns the root empty: `top = L.root("my_prop")`, then create meshes with `parent=top`.
2. Register it: `PROPS = {"my_prop": dict(build=my_prop, order=30, nodes=["screen"], notes="...")}`.
3. `.venv/bin/python build_props.py --out out --only my_prop --preview` and look at `out/preview/my_prop.png`.
4. Add the name to `PROP_NAMES` in `site/main.js` and place it with `prop('my_prop', x, y, z, parent, rotY)`.

## Conventions

* Units are meters. Model in Blender Z-up with the **front facing -Y**; the exporter's +Y-up conversion
  makes that face +Z in three.js (toward the player's seat).
* **Origin = base centre** (z = 0 is the surface the prop stands on). Exceptions are documented in the
  manifest notes (e.g. the clipboard hangs from a group whose origin is the board centre: main.js offsets it).
* One root empty per file, named exactly like the prop/file. Mesh object names are lowercase snake_case and
  are kept by GLTFLoader, so main.js finds parts with `root.getObjectByName(name)`.
* Jewelry is modelled at true size (18 mm ring ID, 3.6 mm bracelet stones, ...). main.js scales it up on the
  mat (`PIECE_SCALE`).
* Budget: < 15k triangles per prop (the chain and tennis bracelet are the heaviest at ~14.5k).

### Nodes main.js relies on

| prop        | node        | used for |
|-------------|-------------|----------|
| scale       | `screen`    | LCD readout CanvasTexture (200x64), plane on the sloped front panel |
| scale       | `pan`       | weighing pan (steel) |
| crt         | `screen`    | supplier-orders CanvasTexture (320x240), slightly bulged plane |
| crt         | `keyboard`  | keyboard sub-tree |
| clock       | `display`   | LED time CanvasTexture (256x96) |
| clipboard   | `paper`     | hot-sheet CanvasTexture (256x320) |
| notepad     | `paper`     | appraisal notes CanvasTexture (512x640) |
| lamp        | `bulb`      | gets a MeshBasicMaterial; the SpotLight is placed at its world position |
| ring_gold / solitaire / sapphire_rough | `stone` | gem; main.js tints it from customer data (garnet, CZ...) |
| ringbox_*   | `lid_hinge` | lid pivot (rotate X to open/close) |

Screen/paper planes have UVs 0..1 with the image's top at the plane's top. glTF UVs are top-down, so a
`CanvasTexture` assigned to them needs `texture.flipY = false` (main.js `screenOn()` does this).

## Materials

Plain Principled BSDF values chosen so they map 1:1 onto glTF PBR + extensions:
metals (gold, white gold, brass, steel, chrome: metallic 1, roughness 0.06-0.4), clear-coated lacquered
wood/bakelite/enamel (`KHR_materials_clearcoat`), velvet/felt (`KHR_materials_sheen`), emissive bulbs and
dials (`KHR_materials_emissive_strength`), and gems/glass with Transmission + IOR + Volume Absorption
(`KHR_materials_transmission`, `_ior`, `_volume`; the volume extension needs the "glTF Material Output"
node group with a Thickness input, which `L.mat(..., volume_color=...)` adds).
Only image textures export, so wood grain, terracotta, grille cloth, hardboard and the snake-plant leaf are
small numpy-generated images (128-512 px); everything else is flat PBR. Vertex colours are not exported.

## Shipping to the web prototype

The artifact host does not serve binary `.glb`, so the prototype loads self-contained glTF JSON instead (same model, buffer embedded as base64):

```sh
.venv/bin/python build_props.py --out out
node glb2json.cjs out ../../prototype/web/assets/props   # writes <name>.gltf.json
```
