# Sezione a x=0 colorata e annotata:  python section_figure.py cartella_stl uscita.jpg [corsa_mandibola]
import sys, trimesh, numpy as np, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
src, out = sys.argv[1], sys.argv[2]; stroke = float(sys.argv[3]) if len(sys.argv) > 3 else 0
col = {'testa': '#c89b6a', 'calotta': '#b88a58', 'mandibola': '#e0b98f', 'manico': '#6f8f6a', 'anello': '#c0392b', 'puleggia': '#222', 'capocorda': '#222', 'asta': '#888'}
fig, ax = plt.subplots(figsize=(6, 10), dpi=150); fig.patch.set_facecolor('#f4f1ec')
for n, c in col.items():
    m = trimesh.load(f'{src}/{n}.stl'); sh = -stroke if n in ('mandibola', 'capocorda', 'asta') else 0
    s = m.section(plane_origin=[0.01, 0, 0], plane_normal=[1, 0, 0])
    if s is None: continue
    for e in s.entities:
        p = s.vertices[e.points]; ax.plot(p[:, 2], p[:, 1] + sh, color=c, lw=1.1)
    # riempimento delle sezioni chiuse
    try:
        p2, _ = s.to_2D(to_2D=np.array([[0, 0, 1, 0], [0, 1, 0, 0], [1, 0, 0, 0], [0, 0, 0, 1]], float))
        for poly in p2.polygons_full: x, y = poly.exterior.xy; ax.fill(x, np.array(y) + sh, color=c, alpha=.25, lw=0)
    except Exception: pass
ax.set_aspect('equal'); ax.set_xlabel('z (il volto è a destra)'); ax.set_ylabel('y (alto)'); ax.set_title('Sezione a x = 0', fontsize=11)
ax.grid(alpha=.25); fig.tight_layout(); fig.savefig(out, format='jpeg', pil_kwargs={'quality': 90}, facecolor=fig.get_facecolor())
