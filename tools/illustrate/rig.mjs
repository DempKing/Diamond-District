// ES module entry: loads the classic rig.js (which attaches globalThis.DDRig) and re-exports it.
import './rig.js';
const R = globalThis.DDRig;
export const { render, normalize, randomSpec, rng, mix, shadeOf, EXPRESSIONS, EXPRESSION_NAMES, HAIR_STYLES, HAIR, TOPS, HATS, GLASSES, POSES, HAND_STYLES, ITEMS, BEARDS, MUSTACHES, HEADS, JAWS, NOSES, BUILDS, EYE_SHAPES, SCHEMA, DEFAULT, VB_W, VB_H, SILL_Y } = R;
export default R;
