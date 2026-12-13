# Diamond District character illustrator

Turns a character spec (JSON) into a layered comic-caricature SVG: thick ink silhouette, thinner inner lines, one flat shadow tone per material lit from the upper left, a warm lamp rim on the right edge, small highlights, and optional paper grain. Characters are drawn in the same 260 x 320 frame as the customer plane in `site/main.js`. The window sill hides everything below y ≈ 265, so faces, items and hands are kept above that line.

```
illustrate/
  rig.js        the rig (plain JS, no deps). Classic script -> window/globalThis.DDRig
  rig.mjs       ES-module wrapper: import { render } from './rig.mjs'
  editor.html   trait editor with live preview and export
  render.cjs    batch CLI (Playwright) -> PNGs + contact sheets + manifest.json
  cast.json     the 12 customers
```

## Editor

Open `editor.html` straight from disk (double-click; no server needed), or serve the folder (`python3 -m http.server` in `illustrate/`). Over http it loads `cast.json` automatically. From file://, use **Load JSON…** (it takes a single spec or a whole cast).

- Left panel: every trait, built from `DDRig.SCHEMA`. For colour fields, **auto** unsets the value, so shades are derived automatically and optional items (tie, scarf…) are turned off.
- **Randomize** with a seed, or **Next seed** to step through.
- Expression buttons, or click a thumbnail in the strip (all 7 expressions are shown at once).
- Toggles for paper grain, the sill guide and a checker background. The game-size preview is about 300 px tall.
- **Export SVG**, or **Export PNG** at any height (transparent). **Save spec** downloads this character. **Save cast** downloads the loaded cast with this character replaced.

## Batch CLI

```
node render.cjs cast.json --out ../site/assets/customers --height 1024
  [--expressions neutral,happy]   subset of expressions (default: all 7)
  [--only okafor,jayden]          subset of characters
  [--no-grain]                    turn the paper-grain filter off
  [--svg]                         also write the SVGs
  [--sheet-height 300]            cell height of contact_small.png
```

Output:
- `<id>_<expression>.png`: transparent, `height` × `round(height*260/320)`.
- `manifest.json`: `characters[id].files[expression] -> file`, plus name, role and defaultExpression, and the frame/sill info.
- `contact_sheet.png`: every character × every expression.
- `contact_small.png`: each character's default expression at game size behind a mock sill.

In the 3D scene, draw a PNG onto the existing 520×640 customer canvas (same aspect) instead of `customerSVG(c)`.

## Spec format

Every field is optional; `DDRig.DEFAULT` holds the defaults and `normalize(spec)` deep-merges a spec into them. Colours are hex. Fields left out or null for `*Shade` are derived automatically.

```jsonc
{
  "id": "okafor", "name": "Mr. Okafor", "role": "…", "expression": "neutral",   // default expression
  "build": "slim|average|broad|heavy", "height": 0 /* +down / -up, px */, "scale": 1, "neck": 1,
  "skin": "#8E5C3E", "skinShade": "#6E4430", "blushColor": "#E46A66",
  "shadow": 0,            // 0..1 face half in shadow (hooded look) + eye glints
  "lookSide": 1,          // 1 / -1: which way 'shifty' looks
  "head":  { "shape": "oval|round|long|square|heart|pear", "width": 1, "jaw": "soft|square|pointed|round|double|strong|weak",
             "nose": "button|broad|hook|long|pointy|bulb|snub", "noseSize": 1, "ears": 1,
             "age": 0, /* 0..1: crow's feet, smile lines, forehead, jowls, neck */ "cheeks": 0, "freckles": false, "mole": false, "gaunt": false },
  "eyes":  { "shape": "round|almond|narrow|droopy|wide", "color": "#…", "size": 1, "spacing": 1, "lashes": false, "bags": false, "sleepy": 0 },
  "brows": { "thick": 1, "y": 0, "color": null, "bushy": false },
  "mouth": { "width": 1, "lips": "thin|full", "lipColor": null, "goldTooth": false, "braces": false },
  "hair":  { "style": "bald|sides|buzz|crop|messy|slick|quiff|long|curly|bob|bun|afro|ponytail|braid|locs",
             "color": "#…", "shade": null, "temples": null /* grey temples on slick */, "volume": 1, "length": 0, "hairline": 0 },
  "facialHair": { "beard": "none|stubble|goatee|short|full", "mustache": "none|mustache|pencil|walrus|handlebar", "color": null },
  "outfit": { "top": "coat|suit|jacket|track|hoodie|sweater|cardigan|tshirt|blouse|puffer|dress",
              "color": "#…", "shade": null, "shirt": "#…", "collar": "shirt|open|crew|turtleneck", "trim": null,
              "tie": null, "bowtie": null, "scarf": null, "pocketSquare": null, "brooch": null,
              "pattern": "none|stripes|pinstripe|plaid|dots|floral|tweed|knit", "patternColor": null },
  "acc":   { "hat": "none|cap|beanie|flatcap|fedora|bucket|beret|hood|headscarf", "hatColor": "#…", "hatShade": null, "hatTrim": null, "hatPom": false,
             "glasses": "none|round|square|cat|half|shades", "glassesColor": "#…", "glassesOnHead": false, "glassesCord": false,
             "earrings": "none|studs|stud1|pearls|hoops|drops", "necklace": "none|chain|thick|pearls|pendant|locket|cross|loupe",
             "metal": "#E8B83E", "gem": "#B83A48", "rings": 0 /* 0..3 on visible hands */, "strap": null, "headphones": null },
  "pose":  { "hands": "down|raise|clasped|hold|present",
             "item": "none|ring|chain|stone|bracelet|box|watch|coin|pouch|loupe|parcel", "itemMetal": "#…", "itemGem": "#…", "itemColor": "#…" },
  "expressions": { "happy": { "mouth": "smirk" } }   // optional per-character overrides of expression params
}
```

API: `DDRig.render(spec, { expression, height | width, grain, sill, background, uid })` returns an SVG string. `uid` keeps clip/filter IDs unique when several SVGs share one page. `DDRig.randomSpec(seed)` gives a deterministic random character.

### Layers (back to front)

Ids are in the SVG: `-silhouette` (thick outer ink pass), then `-head-back` (hair back, hood back), `-body` (torso, neck, collars, tie, necklace, lapels, scarf, strap), `-head` (ears, face, wrinkles, beard, eyes, mouth, moustache, nose, hair front, brows, glasses, earrings, hat, effects), and `-hands` (sleeves, hands, held item). The head groups are rotated and shifted per expression.

## Adding a hair style

In `rig.js`, add a function to `HAIR` and its name to `HAIR_STYLES` (the editor picks it up). It receives the head model `H` and returns shapes as point lists (Catmull-Rom smoothed; a point `[x, y, 1]` is a sharp corner) or `{ d }` paths:

```js
mystyle(H, hs) {             // hs = { volume, length }
  const R = H.contour(6, H.top, H.eyeY - 2);   // right side of the head offset 6px outward, top -> down
  const outer = both(H, R);                    // mirrored: left bottom -> top -> right bottom
  const inner = [P(H.cx + H.T * 0.6, H.hl + 6), P(H.cx, H.hl), P(H.cx - H.T * 0.6, H.hl + 6)]; // hairline, right -> left
  return { front: [[...outer, ...inner]], back: [], strands: [[[[x1, y1], [x2, y2]], 1.2]] };
}
```

Useful head fields: `cx, top, eyeY, chinY, T` (temple half-width), `C` (cheek), `hl` (hairline y), `tY` (temple y), `hw(y)` (head half-width at y), and `contour(offset, y0, y1, step, jitter)`. Optional return keys: `back` (drawn behind the body), `extraFront` (extra shapes in front, e.g. braid segments or locs), `backStrands`, `shine` (scalp highlight), `tie` ([x, y] hair tie), `wisps`, `part`, `temples`. Hair is automatically masked under hats, clipped to the hood opening, given highlights, and casts a shadow onto the forehead.

## Adding an expression

Add an entry to `EXPRESSIONS` in `rig.js` (it appears in the editor, CLI and manifest automatically):

```js
smug: { brow: { in: -1, out: -4, arch: 1.2 },   // or browL / browR for asymmetry (px offsets; + = lower)
        lid: { o: 0.5, l: 0.15, t: -1 },        // upper-lid openness 0..1.2, lower-lid raise 0..1, lid tilt (+ = angry)
        pupil: 1, look: [2, 0],                 // pupil scale, gaze offset in px
        mouth: 'smirk',                         // neutral | smile | grimace | frown | smirk | o | side
        tilt: -3, dy: -2,                       // head rotation (deg) and vertical shift
        blush: 1, sweat: 0, pop: 0,             // effects
        lines: ['smile1'] }                     // smile | smile1 | worry | furrow | forehead
```

A new mouth shape goes in `drawMouth()` as another `kind` branch.
