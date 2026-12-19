# Figure per la guida di esempio, con Blender headless (bpy):  python render_figures.py cartella_stl cartella_uscita
# Le figure nel browser vengono invece catturate dal viewer three.js.
import bpy, sys, math, os
from mathutils import Vector
src, dst = sys.argv[1], sys.argv[2]; os.makedirs(dst, exist_ok=True)
STROKE, RING = float(sys.argv[3]) if len(sys.argv) > 3 else 20.78, float(sys.argv[4]) if len(sys.argv) > 4 else 26.6
bpy.ops.wm.read_factory_settings(use_empty=True)
def mat(name, col, rough=0.55):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough; return m
M = {'testa': mat('t', (0.62, 0.40, 0.20)), 'calotta': mat('c', (0.55, 0.35, 0.17)), 'mandibola': mat('m', (0.72, 0.50, 0.28)),
     'manico': mat('h', (0.35, 0.42, 0.33)), 'anello': mat('r', (0.70, 0.18, 0.14)), 'puleggia': mat('p', (0.1, 0.1, 0.1)),
     'capocorda': mat('k', (0.2, 0.2, 0.2)), 'asta': mat('a', (0.8, 0.8, 0.8))}
O = {}
for n in M:
    bpy.ops.wm.stl_import(filepath=f'{src}/{n}.stl'); o = bpy.context.selected_objects[0]; o.name = n; o.data.materials.append(M[n]); O[n] = o
    bpy.context.view_layer.objects.active = o; bpy.ops.object.shade_smooth(); o.select_set(False)
# frame del modello: Y su, volto +Z. Blender e' Z-su: ruoto di +90 gradi attorno a X (y->z, z->-y): volto verso -Y
root = bpy.data.objects.new('root', None); bpy.context.scene.collection.objects.link(root); root.rotation_euler = (math.radians(90), 0, 0)
for o in O.values(): o.parent = root
for loc, en in (((400, -500, 400), 3.5), ((-500, -300, 100), 1.5), ((0, 400, 300), 1.0)):
    bpy.ops.object.light_add(type='SUN', location=loc); l = bpy.context.object; l.data.energy = en
    l.rotation_euler = (Vector((0, 0, -100)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.20, 0.22, 0.26, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1.0; bpy.context.scene.world = w
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); bpy.context.scene.collection.objects.link(cam); bpy.context.scene.camera = cam
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 40; sc.cycles.use_denoising = False; sc.render.resolution_x = 900; sc.render.resolution_y = 1000
sc.view_settings.view_transform = 'AgX'
def set_state(s_ring):
    jaw = min(STROKE, max(0.0, 1.117 * s_ring - 8.94))
    for n in ('mandibola', 'capocorda', 'asta'): O[n].location = (0, -jaw, 0)      # locale al root: Y modello = -Z blender locale... il root ruota, quindi y locale resta y modello
    O['anello'].location = (0, -s_ring, 0)
def shot(name, target, dist, az, el, s_ring):
    set_state(s_ring)
    t = Vector(target); a, e = math.radians(az), math.radians(el)
    # posizione in coordinate modello (x, y su, z volto) poi nel mondo Blender (x, -z, y)
    mx, my, mz = dist * math.cos(e) * math.sin(a), dist * math.sin(e), dist * math.cos(e) * math.cos(a)
    cam.location = (t.x + mx, t.y - mz, t.z + my); cam.data.lens = 70
    d = t - cam.location; cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = f'{dst}/{name}.jpg'; sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 88; bpy.ops.render.render(write_still=True)
# target in coordinate blender (x, -z_modello, y_modello): centro testa e centro pupazzo
shot('fig1_pupazzo', (0, -15, -117), 720, 35, 10, 0)
shot('fig2_testa_chiusa', (0, -15, -50), 330, 40, 8, 0)
shot('fig3_testa_aperta', (0, -15, -50), 330, 40, 8, RING)
