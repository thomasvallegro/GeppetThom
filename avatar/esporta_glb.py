# Uso: Blender -b --factory-startup COPIA_di_Dummy.blend --python esporta_glb.py -- uscita.glb
import bpy, sys
from mathutils import Matrix
from mathutils.bvhtree import BVHTree
out = sys.argv[-1]
NOMI = {'Testa':('Testa',30000),'Mascella':('Mascella',8000),'Capelli':('Capelli',15000),
        'OCCHIO DX':('Occhio_DX',3000),'OCCHIO SX':('Occhio_SX',3000),'Sopracciglia':('Sopracciglia',2176)}
def bvh(o, dz=0):
    me=o.data; M=Matrix.Translation((0,0,-dz))@o.matrix_world
    return BVHTree.FromPolygons([M@v.co for v in me.vertices],[tuple(p.vertices) for p in me.polygons])
T,J=bpy.data.objects['Testa'],bpy.data.objects['Mascella']
bt=bvh(T)
for dz in (0,.01,.02,.03,.04,.05,.06,.08,.10,.12):
    print('INTERSEZIONI corsa %.2f: %d coppie di facce'%(dz,len(bt.overlap(bvh(J,dz)))))
for nome,(nuovo,target) in NOMI.items():
    o=bpy.data.objects[nome]; me=o.data
    tri=sum(len(p.vertices)-2 for p in me.polygons)
    if target<tri:
        m=o.modifiers.new('Decima','DECIMATE'); m.ratio=target/tri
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
