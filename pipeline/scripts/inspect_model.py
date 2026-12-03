import bpy,sys,time
t=time.time()
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=sys.argv[-1])
for o in bpy.data.objects:
    print(o.name,o.type,o.dimensions[:] if o.type=='MESH' else '')
    if o.type=='MESH':
        m=o.data; m.calc_loop_triangles()
        print(' verts',len(m.vertices),'tris',len(m.loop_triangles),'uv',[u.name for u in m.uv_layers],'mats',[s.material.name for s in o.material_slots if s.material])
print('t',time.time()-t)
