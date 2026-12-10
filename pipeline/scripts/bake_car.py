"""Meshy HD FBX -> low-poly + new UV + baked 2K textures -> GLB.
Usage: python3 -P bake_car.py -- <src_dir> <out_dir> <target_tris> <tex_size> [max_source_faces] [smooth_angle_deg]
smooth_angle_deg: shading normals are split only at edges sharper than this (default 180 = fully smooth;
the baked tangent-space normal map keeps hard edges looking hard, and unsplit normals keep foam and
other displacement from tearing the mesh)
src_dir must contain car.fbx, car.png, car_normal.png, car_roughness.png, car_metallic.png
"""
import bpy, sys, os, time, math

args = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT, TARGET, SIZE = args[0], args[1], int(args[2]), int(args[3])
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
def log(*a): print(f'[{time.time()-T0:6.1f}s]', *a, flush=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=os.path.join(SRC, 'car.fbx'), use_image_search=False, use_custom_normals=False)
hi = [o for o in bpy.data.objects if o.type == 'MESH'][0]
hi.name = 'HI'
bpy.context.view_layer.objects.active = hi
hi.select_set(True)
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
log('imported', len(hi.data.polygons), 'faces')

# optional 5th arg: cap the HD source (a 4K bake of a 2.8M-face source does not fit in 7 GB of RAM)
HI_MAX = int(args[4]) if len(args) > 4 else 0
if HI_MAX and len(hi.data.polygons) > HI_MAX:
    md = hi.modifiers.new('cap', 'DECIMATE'); md.ratio = HI_MAX / len(hi.data.polygons)
    bpy.ops.object.modifier_apply(modifier=md.name)
    log('source capped to', len(hi.data.polygons), 'faces')

# --- source material built from Meshy maps (ignore whatever the FBX made)
def img(name, color):
    im = bpy.data.images.load(os.path.join(SRC, name))
    im.colorspace_settings.name = 'sRGB' if color else 'Non-Color'
    return im
I_COL, I_NRM = img('car.png', True), img('car_normal.png', False)
I_RGH, I_MET = img('car_roughness.png', False), img('car_metallic.png', False)

def src_material():
    m = bpy.data.materials.new('SRC'); m.use_nodes = True
    nt = m.node_tree; n = nt.nodes; l = nt.links
    bsdf = n['Principled BSDF']
    def tex(im):
        t = n.new('ShaderNodeTexImage'); t.image = im; return t
    tc, tn, tr, tm = tex(I_COL), tex(I_NRM), tex(I_RGH), tex(I_MET)
    nm = n.new('ShaderNodeNormalMap')
    l.new(tc.outputs[0], bsdf.inputs['Base Color'])
    l.new(tr.outputs[0], bsdf.inputs['Roughness'])
    l.new(tm.outputs[0], bsdf.inputs['Metallic'])
    l.new(tn.outputs[0], nm.inputs['Color']); l.new(nm.outputs[0], bsdf.inputs['Normal'])
    emit = n.new('ShaderNodeEmission'); out = n['Material Output']
    return m, dict(bsdf=bsdf, emit=emit, out=out, col=tc, rgh=tr, met=tm)
SRCM, SN = src_material()
hi.data.materials.clear(); hi.data.materials.append(SRCM)

# --- low poly copy
lo = hi.copy(); lo.data = hi.data.copy(); lo.name = 'LO'
bpy.context.collection.objects.link(lo)
for o in bpy.context.selected_objects: o.select_set(False)
bpy.context.view_layer.objects.active = lo; lo.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.remove_doubles(threshold=0.0001)
bpy.ops.object.mode_set(mode='OBJECT')
ntri = sum(len(p.vertices) - 2 for p in lo.data.polygons)
mod = lo.modifiers.new('dec', 'DECIMATE'); mod.ratio = min(1.0, TARGET / ntri)
bpy.ops.object.modifier_apply(modifier='dec')
lo.data.calc_loop_triangles()
log('decimated to', len(lo.data.loop_triangles), 'tris')

# smooth shading: one normal per vertex (a decimated Meshy mesh is noisy; split normals there tear apart
# anything pushed along them). The normal map is baked against these normals, so hard edges still read.
ANG = float(args[5]) if len(args) > 5 else 180.0
if lo.data.has_custom_normals:  # the FBX's own normals ride along through the decimation as split normals
    bpy.ops.mesh.customdata_custom_splitnormals_clear()
for e in lo.data.edges: e.use_edge_sharp = False
if ANG >= 180: bpy.ops.object.shade_smooth()
else: bpy.ops.object.shade_smooth_by_angle(angle=math.radians(ANG))
log('shading: smooth' if ANG >= 180 else f'shading: split above {ANG} deg')

# --- new UV (xatlas, per-loop, no vertex split)
import numpy as np, xatlas
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.quads_convert_to_tris(); bpy.ops.object.mode_set(mode='OBJECT')
me = lo.data
V = np.array([v.co[:] for v in me.vertices], dtype=np.float32)
F = np.array([p.vertices[:] for p in me.polygons], dtype=np.uint32)
atlas = xatlas.Atlas(); atlas.add_mesh(V, F)
co = xatlas.ChartOptions(); co.max_iterations = 4  # fewer, larger charts: fewer seams
po = xatlas.PackOptions(); po.resolution = SIZE; po.padding = 6; po.bilinear = True; po.bruteForce = False
atlas.generate(co, po)
vmap, idx, uvs = atlas[0]
log('xatlas charts', atlas.chart_count, 'utilization', atlas.utilization)
while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
uvl = me.uv_layers.new(name='UVMap')
flat = uvs[idx.reshape(-1)]  # loops are in polygon order, 3 per triangle
uvl.data.foreach_set('uv', flat.astype(np.float32).ravel())
log('uv done')

# --- bake setup
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 1
sc.render.bake.use_selected_to_active = True
sc.render.bake.cage_extrusion = 0.01
sc.render.bake.max_ray_distance = 0.03
sc.render.bake.margin = 16

def target_image(name, color):
    # float buffers only up to 2K: four 4K float images plus the HD mesh do not fit in 7 GB
    im = bpy.data.images.new(name, SIZE, SIZE, alpha=False, float_buffer=(not color) and SIZE <= 2048)
    im.colorspace_settings.name = 'sRGB' if color else 'Non-Color'
    return im

LOM = bpy.data.materials.new('LO_BAKE'); LOM.use_nodes = True
lo.data.materials.clear(); lo.data.materials.append(LOM)
bake_node = LOM.node_tree.nodes.new('ShaderNodeTexImage')
LOM.node_tree.nodes.active = bake_node

for o in bpy.context.selected_objects: o.select_set(False)
hi.select_set(True); lo.select_set(True); bpy.context.view_layer.objects.active = lo

def bake(kind, image, src_socket=None):
    bake_node.image = image
    nt = SRCM.node_tree
    for lk in list(SN['out'].inputs['Surface'].links): nt.links.remove(lk)
    if kind == 'EMIT':
        nt.links.new(src_socket, SN['emit'].inputs['Color'])
        nt.links.new(SN['emit'].outputs[0], SN['out'].inputs['Surface'])
        bpy.ops.object.bake(type='EMIT')
    else:
        nt.links.new(SN['bsdf'].outputs[0], SN['out'].inputs['Surface'])
        bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT')
    log('baked', image.name)

def bake_one(name, color, fn, kind, socket=None):
    # one map at a time: bake, save, free, then reload the PNG for the final material
    im = target_image(name, color)
    bake(kind, im, socket)
    im.filepath_raw = os.path.join(OUT, fn); im.file_format = 'PNG'; im.save()
    bpy.data.images.remove(im)
    out = bpy.data.images.load(os.path.join(OUT, fn))
    out.colorspace_settings.name = 'sRGB' if color else 'Non-Color'
    return out

B_COL = bake_one('baked_color', True, 'color.png', 'EMIT', SN['col'].outputs[0])
B_NRM = bake_one('baked_normal', False, 'normal.png', 'NORMAL')
B_RGH = bake_one('baked_rough', False, 'rough.png', 'EMIT', SN['rgh'].outputs[0])
B_MET = bake_one('baked_metal', False, 'metal.png', 'EMIT', SN['met'].outputs[0])

# --- final glTF material on LO
m = bpy.data.materials.new('car'); m.use_nodes = True
nt = m.node_tree; n = nt.nodes; l = nt.links; bsdf = n['Principled BSDF']
def tx(im):
    t = n.new('ShaderNodeTexImage'); t.image = im; return t
l.new(tx(B_COL).outputs[0], bsdf.inputs['Base Color'])
l.new(tx(B_RGH).outputs[0], bsdf.inputs['Roughness'])
l.new(tx(B_MET).outputs[0], bsdf.inputs['Metallic'])
nm = n.new('ShaderNodeNormalMap'); l.new(tx(B_NRM).outputs[0], nm.inputs['Color']); l.new(nm.outputs[0], bsdf.inputs['Normal'])
lo.data.materials.clear(); lo.data.materials.append(m)

for o in bpy.context.selected_objects: o.select_set(False)
lo.select_set(True); bpy.context.view_layer.objects.active = lo
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'car.glb'), use_selection=True,
                          export_format='GLB', export_image_format='AUTO', export_yup=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'work.blend'))
log('done')
