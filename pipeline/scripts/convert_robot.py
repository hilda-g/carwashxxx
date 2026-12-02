"""Low-poly Meshy FBX + its texture -> GLB (keeps the model's own UV). -- <fbx> <png> <out.glb>"""
import bpy, sys
a = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=a[0])
o = [x for x in bpy.data.objects if x.type == 'MESH'][0]
bpy.context.view_layer.objects.active = o; o.select_set(True)
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
bpy.ops.object.shade_smooth_by_angle(angle=0.7)
m = bpy.data.materials.new('robot'); m.use_nodes = True
b = m.node_tree.nodes['Principled BSDF']
t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(a[1])
m.node_tree.links.new(t.outputs[0], b.inputs['Base Color'])
b.inputs['Roughness'].default_value = 0.4; b.inputs['Metallic'].default_value = 0.3
o.data.materials.clear(); o.data.materials.append(m)
bpy.ops.export_scene.gltf(filepath=a[2], use_selection=True, export_format='GLB', export_yup=True)
