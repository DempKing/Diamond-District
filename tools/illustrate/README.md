# Diamond District character illustrator

> The game no longer uses these drawings. Its customers now come from [`../characters`](../characters/README.md).

Turns a character spec (JSON) into a layered comic-caricature SVG: thick ink silhouette, thinner inner lines, one flat shadow tone per material lit from the upper left, a warm lamp rim on the right edge, small highlights, and optional paper grain. Characters are drawn in the same 260 x 320 frame as the customer plane in `site/main.js`. The window sill hides everything below y ≈ 265, so faces, items and hands are kept above that line.

```
illustrate/
  rig.js        the rig (plain JS, no deps). Classic script -> window/globalThis.DDRig
  rig.mjs       ES-module wrapper: import { render } from './rig.mjs'
  editor.html   trait editor with live preview and export
  render.cjs    batch CLI (Playwright) -> PNGs + contact sheets + manifest.json
  cast.json     the 12 customers
  testgrid.cjs  test grids: every hair/hat/glasses/beard type at several turns, every hand pose x hand style
  tests/        the latest test grids (turn_grid.png, hands_grid.png)
```

## Editor

Open `editor.html` straight from disk (double-click; no server needed), or serve the folder (`python3 -m http.server` in `illustrate/`). Over http it loads `cast.json` automatically. From file://, use **Load JSON…** (it takes a single spec or a whole cast).

- Left panel: every trait, built from `DDRig.SCHEMA`. For colour fields, **auto** unsets the value, so shades are derived automatically and optional items (tie, scarf…) are turned off.
- **Randomize** with a seed, or **Next seed** to step through.
- Expression buttons, or click a thumbnail in the strip (all 7 expressions are shown at once). Below it, a turn strip shows the current expression at turn -0.6 … 0.6; click one to set `turn`.
- `turn` and `lean` are the first two sliders under **Body**; hand pose, hand style and hand size are under **Pose**.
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

## Test grids

```
node testgrid.cjs turn  --out tests/turn_grid.png --cell 150 --columns 4   # every hair, hat, glasses, beard/moustache type at turn -0.6 / 0 / 0.6
node testgrid.cjs hands --out tests/hands_grid.png --cell 200             # every hand pose x normal / chunky / slender / knobbly
node testgrid.cjs cast cast.json --turns -0.6,0.6 --expressions all --out cast_turns.png
  [--turns own]  use each character's own turn   [--zoom x,y,w,h]  close-up of part of the frame
  [--filter re]  only rows whose label matches  [--columns n]     wrap rows into columns
```

Run the turn grid after touching any hair style, hat, glasses or facial hair: every one has to hold together at turn ±0.6.

In the 3D scene, draw a PNG onto the existing 520×640 customer canvas (same aspect) instead of `customerSVG(c)`.

## Spec format

Every field is optional; `DDRig.DEFAULT` holds the defaults and `normalize(spec)` deep-merges a spec into them. Colours are hex. Fields left out or null for `*Shade` are derived automatically.

```jsonc
{
  "id": "okafor", "name": "Mr. Okafor", "role": "…", "expression": "neutral",   // default expression
  "build": "slim|average|broad|heavy", "height": 0 /* +down / -up, px */, "scale": 1, "neck": 1,
  "skin": "#8E5C3E", "skinShade": "#6E4430", "blushColor": "#E46A66",
  "turn": 0,              // -1..1 head turn (3/4 view). + = the face turns toward the viewer's right. ±0.6 is a solid 3/4
  "lean": 0,              // -1..1 torso tilt (+ = top of the body toward the viewer's right); the head counter-tilts
  "bodyTurn": null,       // optional; default turn * 0.5 (the body rotates less than the head)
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
  "facialHair": { "beard": "none|stubble|goatee|short|full", "mustache": "none|mustache|pencil|walrus|handlebar", "color": null },   // stubble = soft tint + fine short strokes
  "outfit": { "top": "coat|suit|jacket|track|hoodie|sweater|cardigan|tshirt|blouse|puffer|dress",
              "color": "#…", "shade": null, "shirt": "#…", "collar": "shirt|open|crew|turtleneck", "trim": null,
              "tie": null, "bowtie": null, "scarf": null, "pocketSquare": null, "brooch": null,
              "pattern": "none|stripes|pinstripe|plaid|dots|floral|tweed|knit", "patternColor": null },
  "acc":   { "hat": "none|cap|beanie|flatcap|fedora|bucket|beret|hood|headscarf", "hatColor": "#…", "hatShade": null, "hatTrim": null, "hatPom": false,
             "glasses": "none|round|square|cat|half|shades", "glassesColor": "#…", "glassesOnHead": false, "glassesCord": false,
             "earrings": "none|studs|stud1|pearls|hoops|drops", "necklace": "none|chain|thick|pearls|pendant|locket|cross|loupe",
             "metal": "#E8B83E", "gem": "#B83A48", "rings": 0 /* 0..3 on visible hands */, "strap": null, "headphones": null },
  "pose":  { "hands": "down|clasped|sill|raise|point|hold|present",   // raise = open wave ("wave" is accepted too)
             "handStyle": "auto|normal|chunky|slender|knobbly", "handSize": 1,   // auto: heavy -> chunky, age > 0.6 -> knobbly, slim + lashes -> slender
             "item": "none|ring|chain|stone|bracelet|box|watch|coin|pouch|loupe|parcel", "itemMetal": "#…", "itemGem": "#…", "itemColor": "#…" },
  "expressions": { "happy": { "mouth": "smirk" } }   // optional per-character overrides of expression params
}
```

API: `DDRig.render(spec, { expression, height | width, grain, sill, background, uid })` returns an SVG string. `uid` keeps clip/filter IDs unique when several SVGs share one page. `DDRig.randomSpec(seed)` gives a deterministic random character.

### 3/4 view (`turn`)

The head is built front-on and then bent through a surface map (`turnModel()` in `rig.js`):

- Near the outline it is an outline warp: the far side (the side the face turns to) narrows and gets a brow / eye-socket / cheekbone profile, the near side widens to show more skull, and the jaw and chin swing toward the turn.
- On the face it is a rotation on a flattened cylinder: features slide toward the turn side, and the far eye, brow, lens and nostril narrow. The nose has depth, so its tip sticks out past the face centre, and its bridge line becomes a profile line on the far side. The far cheek falls into shade.
- The far ear narrows and disappears from about turn 0.33. The near ear grows a little and slides onto the side of the head; it is drawn over short or pulled-back hair, tucked behind long hair (long, bob, curly, locs: a hair strand loops over it), and stays behind sideburns under a brimmed hat, a hood or a headscarf. Earrings and glasses arms follow the visible ears.
- The far glasses lens is squeezed toward its inner edge when it would cross the face outline, so it stays on the face at any turn.
- The mouth is wrapped round a cylinder: the far half shortens more than the near half, the far corner gets a small fold, and the lip/chin shadow stays on the right.
- Light stays in world space (upper left): the right flank of the nose and the right side of the face are the shaded ones whichever way the head turns, and the warm rim stays on the right.
- `hair.temples` draws silvering inside the hair: a thin tapered grey patch at each temple plus three swept-back grey strokes; the far one fades out past about turn 0.55.
- Hair, hats and beards are bent by the same map, so a new hair style or hat works in 3/4 with no extra code. Hair back layers get a parallax shift toward the near side.
- The body turns by `bodyTurn` (default half the head turn): the chest centre line (zip, tie, buttons, necklace) shifts and the far shoulder narrows. The neck blends the head offset into the body offset.

While `WARP` is set, every shape built from points (`crPath`, `taperD`, `ellD`) and every raw path passed through `wD()` or `line()` is bent. Code that draws in local coordinates (eyes, brows, mouth, hands, items) runs with `withWarp(null, …)`. A circle or rect placed by hand needs `X(x, y)` for its x.

### Hands

`handMetrics()` sizes hands from build and `pose.handSize`, and shapes them from `pose.handStyle`. Each finger is a tapered tube through joint points (`finger()`), with an open base, knuckle creases, an optional fingernail (`nail: 'top' | 'side'`) and an optional ring band (`acc.rings` puts rings on actual fingers: ring finger, then the other hand, then the little finger). The poses are:

| pose | what it shows |
|---|---|
| `clasped` | held up at chest height: both hand backs, the folded fingers as one block with two grooves, three fingertips curling over each side, thumbs side by side on top |
| `sill` | leaning on the counter: elbows tucked in at the torso sides, foreshortened forearms coming forward and inward, hands flat on the sill line near the centre (apart, fingers pointing in), shoulders slightly raised and rounded forward (good for a customer who has handed over their item) |
| `raise` / `wave` | open palm to the viewer, fingers spread, thumb out |
| `point` | fist with the index finger up and in |
| `hold` | fist around the item, item sticking out of the top |
| `present` | cupped palms: palms, then the item, then the fingertips and thumbs in front, so the item stays visible |
| `down` | hands below the sill |

Sleeves are drawn after the hand, so the cuff covers the wrist. Bare forearms (t-shirt, dress) go under the hand.

### Short hair and long hair under hats

With a brimmed hat (cap, beanie, flatcap, fedora, bucket), short styles (crop, messy, slick, quiff, buzz, bun, ponytail, braid, locs) swap their clipped sides for tapered sideburns in front of the ear and a little hair behind the ear (`underHat()`). Long hair puffs out slightly under the brim and ends in separate pointed locks.

### Layers (back to front)

Ids are in the SVG: `-silhouette` (thick outer ink pass), then `-head-back` (hair back, hood back), `-body` (torso, neck, collars, tie, necklace, lapels, scarf, strap), `-head` (ears, face, stubble, wrinkles, beard, eyes, mouth, moustache, nose, hair front, brows, glasses, earrings, hat, effects), and `-hands` (sleeves, hands, held item). The head groups are rotated and shifted per expression and counter-tilted against `lean`. The body group rotates by `lean`; the hands follow it (in the `sill` pose only a little, so the hands stay on the ledge).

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

Useful head fields: `cx, top, eyeY, chinY, T` (temple half-width), `C` (cheek), `hl` (hairline y), `tY` (temple y), `hw(y)` (head half-width at y), and `contour(offset, y0, y1, step, jitter)`. Optional return keys: `back` (drawn behind the body), `extraFront` (extra shapes in front, e.g. braid segments or locs), `backStrands`, `shine` (scalp highlight), `tie` ([x, y] hair tie), `wisps`, `part`, `temples`. Hair is automatically masked under hats, clipped to the hood opening, given highlights, and casts a shadow onto the forehead. It is also bent for `turn`, so build it front-on and symmetric. `hs.hat` and `hs.brimY` tell a style which hat sits on it.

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
