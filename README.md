# АвтоМойка XXX+ (Robo Wash 3D)

Casual arcade: wash a 3D car, watch it transform into a robot girl, rinse and polish her to a shine.
Targets: Steam (Electron) and Web (free demo: Impala + Wendora). Design doc and build plan live in the Claude doc "Робомойка 3D — ГДД".

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static build in dist/ (relative paths: works on itch.io and in Electron)
```

The top-left overlay shows FPS, triangles and draw calls.

## Layout

| Path | What |
| --- | --- |
| `src/main.ts` | entry: stage, camera, loads the first car |
| `src/scene/Stage.ts` | renderer, environment, camera key light, bloom (only HDR neon glows) |
| `src/scene/WashBay.ts` | 3D wash tunnel: mirror wet floor, tiled walls, neon arches, signs, spinning brushes, doors at both ends |
| `src/scene/OrbitCamera.ts` | orbit with inertia and the prototype's limits; mouse / touch / wheel input |
| `src/assets/loadModel.ts` | GLB loader (meshopt), normalises size and puts the model on the floor |
| `src/data/cars.ts` | all cars as data: GLB paths, camera start, lines, demo flag |
| `src/wash/PaintMask.ts` | wash state in UV space (foam / wet / shine / clean); bakes texel positions, normals and camera reachability once per model; every stroke is one full-screen pass |
| `src/wash/surfaceShader.ts` | patches the car material: dirt, puffy displaced foam, wet gloss, polish, hint pulse, final sweep |
| `src/wash/HoseFX.ts` | pressure-washer lance on screen aiming at the pointer, GPU-bent water jet, splashes, mist |
| `src/wash/SpongeFX.ts` | yellow porous sponge with a foam cap on the surface under the pointer, squashes while scrubbing, soap bubbles |
| `src/wash/ClothFX.ts` | microfibre cloth draped onto the body under the pointer (BVH-projected grid), sparkles while rubbing and on the finale |
| `src/wash/exterior.ts` | per-vertex cabin detection (roof above / enclosed along the normal) so the cabin is never washed |
| `src/wash/WashGame.ts` | steps foam → transform (placeholder) → rinse → polish → final, tools, brush cursor, progress, auto-finish |
| `src/ui/Comic.ts` | comic pages from the 2D prototype with the dissolving-tiles reveal |
| `src/ui/Packshot.ts` | hero card after a wash (red rays, 2D art, sparkles, hearts), from the 3D experiment |
| `public/assets/comics/` | comic1 (intro), comic2 (after Impala's transformation), comic3 + final (after the last car). Placeholders: they still show real car brands |
| `src/platform/Platform.ts` | Web vs Steam differences (saves, achievements); only Web for now |
| `public/assets/` | game assets produced by the pipeline |
| `pipeline/scripts/` | Blender headless pipeline: Meshy HD FBX → 60k tris + xatlas UV + baked 2K textures → GLB |

## Status

Stage 0–1 of the build plan: both demo cars (Impala, Wendora: 60k tris, ~1.5 MB GLB each) in the 3D wash bay. Dev: run with `?dev` (always on in `npm run dev`) and press N to switch cars.
Stage 2 (wash mechanics) works on both cars: keys 1/2/3 pick sponge / hose / cloth, drag on the car to paint, drag the background to orbit. Stage 3 started: Impala transforms into her robot form (robot.glb, 16k tris, 0.55 MB); Wendora still keeps the car. Next: Wendora's robot, comic inserts — foam / rinse / polish painted on the model's UV.

## Sound

Effects are synthesised in `src/audio/Audio.ts` (no files). Music and voices are files, picked up when present:

- `public/assets/music/theme.mp3` — looped background track
- `public/assets/voice/<ru|en>/<car>_<start|rinse|polish|finish>.mp3` — character lines; the script with delivery notes is `docs/voice_lines.csv`, generated from the car data by `node scripts/gen-voice.mjs`

## Controls

| Input | Action |
|---|---|
| 1 / 2 / 3 | sponge / hose / cloth |
| left drag | wash with the tool in hand |
| right drag, two fingers | look around · wheel / pinch: step closer or back |
| A / D (← / →), hold | walk (or drive the lift) round her |
| W / S (↑ / ↓), hold | raise / lower the scissor lift (stops where released); ▲/▼ buttons and PgUp/PgDn ride to the next stop |
| Q / E | hose pressure: soft · medium · strong |

Keys go by physical position, so WASD also works on a Russian layout.

## Hose pressure and wishes

Soft is a wide gentle fan (slower rinse, shorter throw), strong a tight hard jet (faster, reaches farther), medium the old hose. Each robot has `wishes` in `src/data/cars.ts`: a line shown on a card during the rinse, and `want: 1|2|3` on two of her zones. The right pressure there counts as a normal touch and the first time as a wish granted (+1 ♥); too weak gets a grumble (no heart), too strong a telling-off (−1 ♥). Wishes granted show on the hero card. Voice files: `<car>_wish`, `<car>_react_wish_soft_N`, `<car>_react_wish_hard_N` (in `docs/voice_lines.csv`).
