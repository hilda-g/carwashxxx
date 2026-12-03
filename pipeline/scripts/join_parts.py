"""Join reduced parts back into one mesh for the bake.
Usage: python3 -P join_parts.py -- <out.fbx> <part0.fbx> <part1.fbx> ...
"""
import bpy, sys
a = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
for p in a[1:]:
    bpy.ops.import_scene.fbx(filepath=p, use_image_search=False)
ms = [o for o in bpy.data.objects if o.type == 'MESH']
for o in ms: o.select_set(True)
bpy.context.view_layer.objects.active = ms[0]
bpy.ops.object.join()
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.remove_doubles(threshold=0.0005)
bpy.ops.object.mode_set(mode='OBJECT')
print('joined', len(ms[0].data.polygons), 'faces', flush=True)
bpy.ops.export_scene.fbx(filepath=a[0], use_selection=True, mesh_smooth_type='OFF', path_mode='STRIP', embed_textures=False)
