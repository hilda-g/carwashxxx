"""Render HI vs LO from work.blend side by side. Usage: -- <work.blend> <out.png>"""
import bpy, sys, math, mathutils
a = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.open_mainfile(filepath=a[0])
sc = bpy.context.scene
hi, lo = bpy.data.objects['HI'], bpy.data.objects['LO']
# HI shows its source shading
nt = bpy.data.materials['SRC'].node_tree
out = nt.nodes['Material Output']
for lk in list(out.inputs['Surface'].links): nt.links.remove(lk)
nt.links.new(nt.nodes['Principled BSDF'].outputs[0], out.inputs['Surface'])
w = hi.dimensions.x * 1.15
# lights / world
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True
sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.6
for rot, en in [((50, 0, 30), 4), ((60, 0, 200), 1.5)]:
    l = bpy.data.lights.new('s', 'SUN'); l.energy = en
    o = bpy.data.objects.new('s', l); sc.collection.objects.link(o)
    o.rotation_euler = [math.radians(v) for v in rot]
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam)
sc.camera = cam
centre = mathutils.Vector((0, 0, hi.dimensions.z * 0.45))
sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.device = 'CPU'
sc.render.resolution_x, sc.render.resolution_y = 900, 560
views = [(2.2, -2.6, 1.1), (-2.4, 2.2, 1.4), (0.75, -0.9, 0.25)]
for i, (dx, dy, dz) in enumerate(views):
    cam.location = centre + mathutils.Vector((dx, dy, dz))
    cam.rotation_euler = (centre - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = 38
    cam.data.lens = 38 if i < 2 else 30
    for name, show in (('hi', hi), ('lo', lo)):
        hi.hide_render = show is not hi; lo.hide_render = show is not lo
        sc.render.filepath = a[1].replace('.png', f'_{i}_{name}.png')
        bpy.ops.render.render(write_still=True)
