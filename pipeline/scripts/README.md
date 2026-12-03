# Asset pipeline (Blender headless)

Requirements: Python 3.13, `pip install bpy==5.3.0 xatlas`, Node 22 + `npm i @gltf-transform/cli`.

1. Unzip the Meshy FBX into a folder and rename the files to car.fbx, car.png, car_normal.png, car_roughness.png, car_metallic.png.
2. `python3 -P bake_car.py -- <src_dir> <out_dir> 60000 2048 [max_source_faces]` (`-P`: keeps the scripts folder off `sys.path`; 4K needs more than 7 GB of RAM): decimates to 60k tris, builds a new xatlas UV, bakes color/normal/roughness/metallic from the HD model, writes car.glb + PNGs + work.blend.
3. `npx gltf-transform optimize out/car.glb out/<name>.glb --compress meshopt --texture-compress webp --texture-size 2048 --simplify false`
4. Optional check: `python3 render_cmp.py -- out/work.blend out/cmp.png` renders the original and the low-poly version from the same cameras.

Impala car (2 Dec 2026): 1.75M → 60k tris, 993 UV charts (79% atlas use), 29 MB → 1.45 MB GLB, ~75 s per model on 2 CPU cores.
