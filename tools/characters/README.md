# Characters

Every customer is a small 3D sculpture, built in code and rendered with Blender's Cycles into a transparent cut-out, one per mood.
The game shows them on the plane behind the counter (`customer` in `prototype/web/main.js`).

## Setup

```sh
uv venv -p 3.13 .venv
uv pip install --python .venv/bin/python bpy==5.3.1 scikit-image scipy pillow
```

## Run

```sh
.venv/bin/python render.py --out out --only rosa --moods neutral happy --scale 0.4 --samples 12   # quick look, ~15 s each
.venv/bin/python render.py --out out --scale 0.8 --samples 20                                     # everything, ~40 min on 4 cores
.venv/bin/python pack.py out                                                                      # -> prototype/web/assets/customers_game/*.webp
```

To use all cores, run one process per character with `--threads 1`.

## Files

| file | what it does |
|---|---|
| `cast.py` | the 18 people: face, hair, clothes, pose, jewelry. **Start here to change someone.** |
| `face.py` | sculpts the head, colours the skin, and holds the 7 moods (`MOODS`) |
| `hair.py` | hair styles, beards and fur, as real strands grown over the head |
| `body.py` | shoulders, arms, poses and hands (`GRIPS`) |
| `person.py` | puts one person together; clothes (`build_clothes`), hats and everything worn or held (`acc_*`) |
| `sdf.py` | the clay: shapes that blend into each other, and the mesher |
| `stage.py` | Blender materials, lights and camera |

## Adding a person

Copy an entry in `cast.py`, give it a new `id`, render it, pack it, then add the same `id` to `CHARS` in `prototype/web/counter-data.js`.
Keep everything on the figure above z = -2.9 if it should be seen over the display case.

Useful keys: `turn` (degrees, + faces the viewer's right), `pose` (`down`, `rest`, `hold`, `holdR`, `present`, `wave`, `camera`, `chin`),
`hair.style` (`bald`, `fringe`, `crop`, `slick`, `sidepart`, `quiff`, `messy`, `bob`, `waves`, `curly`, `afro`, `updo`, `braid`),
`outfit.type` (`suit`, `coat`, `cardigan`, `jacket`, `puffer`, `hoodie`, `shirt`, `blouse`, `dress`).
`moods={'happy': dict(...)}` on a person overrides that mood for them alone.
