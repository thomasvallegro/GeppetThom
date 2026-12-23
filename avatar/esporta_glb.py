# Uso: Blender -b --factory-startup COPIA_di_Dummy.blend --python esporta_glb.py -- uscita.glb
#  o:  Blender -b --factory-startup --python esporta_glb.py -- Dummy.obj uscita.glb
import bpy, sys
import numpy as np
from mathutils import Matrix
from mathutils.bvhtree import BVHTree
arg = sys.argv[sys.argv.index('--')+1:]; out = arg[-1]
if len(arg) > 1:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.wm.obj_import(filepath=arg[0], forward_axis='NEGATIVE_Z', up_axis='Y')
    for o in bpy.data.objects: o.name = o.name.replace('OCCHIO_', 'OCCHIO ')
NOMI = {'Testa':('Testa',44000),'Mascella':('Mascella',12000),'Capelli':('Capelli',15000),
        'OCCHIO DX':('Occhio_DX',14000),'OCCHIO SX':('Occhio_SX',14000),'Sopracciglia':('Sopracciglia',2176)}
def bvh(o, dz=0):
    me=o.data; M=Matrix.Translation((0,0,-dz))@o.matrix_world
    return BVHTree.FromPolygons([M@v.co for v in me.vertices],[tuple(p.vertices) for p in me.polygons])
T,J=bpy.data.objects['Testa'],bpy.data.objects['Mascella']
bt=bvh(T)
for dz in (0,.01,.02,.03,.04,.05,.06,.08,.10,.12):
    print('INTERSEZIONI corsa %.2f: %d coppie di facce'%(dz,len(bt.overlap(bvh(J,dz)))))
def proteggi(o):
    # Peso 1 = riducibile, 0 = da conservare: i vertici dove il colore cambia in fretta (iridi, labbra, narici).
    me=o.data
    if not me.color_attributes: return None
    c=np.empty(len(me.vertices)*4,'f'); me.color_attributes[0].data.foreach_get('color_srgb',c); c=c.reshape(-1,4)[:,:3]
    e=np.empty(len(me.edges)*2,'i'); me.edges.foreach_get('vertices',e); e=e.reshape(-1,2)
    k=np.zeros(len(c),bool); k[e[np.abs(c[e[:,0]]-c[e[:,1]]).max(1)>.03]]=True
    for _ in range(2):
        t=k[e].any(1); k[e[t]]=True
    g=o.vertex_groups.new(name='riducibile'); g.add(np.flatnonzero(~k).tolist(),1.0,'REPLACE'); g.add(np.flatnonzero(k).tolist(),0.0,'REPLACE')
    print('PROTETTI',o.name,int(k.sum()),'di',len(k)); return g.name
for nome,(nuovo,target) in NOMI.items():
    o=bpy.data.objects[nome]; me=o.data
    tri=sum(len(p.vertices)-2 for p in me.polygons)
    if target<tri:
        m=o.modifiers.new('Decima','DECIMATE'); m.ratio=target/tri
        g=proteggi(o)
        if g: m.vertex_group=g; m.vertex_group_factor=10
    dg=bpy.context.evaluated_depsgraph_get()
    n=bpy.data.meshes.new_from_object(o.evaluated_get(dg),depsgraph=dg)
    o.modifiers.clear(); o.data=n
    n.polygons.foreach_set('use_smooth',[True]*len(n.polygons))
    if n.color_attributes: n.color_attributes.active_color_index=0; n.color_attributes.render_color_index=0
    o.name=n.name=nuovo
    print('EXPORT',nuovo,tri,'->',sum(len(p.vertices)-2 for p in n.polygons),'triangoli')
for o in bpy.context.view_layer.objects: o.select_set(False)
for nuovo,_ in NOMI.values(): bpy.data.objects[nuovo].select_set(True)
bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',use_selection=True,export_yup=True,
    export_vertex_color='ACTIVE',export_all_vertex_colors=False,export_animations=False,export_texcoords=False)
