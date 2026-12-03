"""Shrink a huge Meshy HD FBX in its own process so the bake that follows has the memory to itself.
Usage: python3 -P reduce_source.py -- <in.fbx|in.obj> <out.fbx> <max_faces>
(very large FBX: convert with fbx2obj.py first; Blender's FBX importer runs out of memory)
"""
import bpy, sys
a = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
if a[0].lower().endswith('.obj'):
    # from fbx2obj.py: Meshy data are metres, Z up
    bpy.ops.wm.obj_import(filepath=a[0], forward_axis='Y', up_axis='Z')
else:
    bpy.ops.import_scene.fbx(filepath=a[0], use_image_search=False, use_custom_normals=False, use_anim=False)  # the textures are renamed; a search for them can crash
hi = [o for o in bpy.data.objects if o.type == 'MESH'][0]
bpy.context.view_layer.objects.active = hi; hi.select_set(True)
n = len(hi.data.polygons)
if n > int(a[2]):
    md = hi.modifiers.new('cap', 'DECIMATE'); md.ratio = int(a[2]) / n
    bpy.ops.object.modifier_apply(modifier=md.name)
print('faces', n, '->', len(hi.data.polygons), flush=True)
bpy.ops.export_scene.fbx(filepath=a[1], use_selection=True, mesh_smooth_type='OFF', path_mode='STRIP', embed_textures=False)
