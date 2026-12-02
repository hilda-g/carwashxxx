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
| `src/platform/Platform.ts` | Web vs Steam differences (saves, achievements); only Web for now |
| `public/assets/` | game assets produced by the pipeline |
| `pipeline/scripts/` | Blender headless pipeline: Meshy HD FBX → 60k tris + xatlas UV + baked 2K textures → GLB |

## Status

Stage 0 (scaffold) of the build plan: the Impala car (60k tris, 1.45 MB GLB) on a turntable in the wash bay.
Next: Wendora through the pipeline, then stage 2 — foam / rinse / polish painted on the model's UV.
