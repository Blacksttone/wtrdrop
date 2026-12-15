"""Waterdrop QR sticker holder: wall/door plate with a pocket for the 75 x 99 mm QR sticker.
Units: mm. Prints flat, no supports. Back is flat (double-sided tape) with 2 screw holes."""
import sys, numpy as np, trimesh
from shapely.geometry import Polygon, Point, box
from shapely.ops import unary_union
from shapely import affinity
from matplotlib.textpath import TextPath
from matplotlib.font_manager import FontProperties

OUT = sys.argv[1]
W, H, T = 92.0, 162.0, 4.0          # plate
R = 9.0                              # corner radius
STK_W, STK_H = 75.0, 99.5            # sticker (prints at 800x1060 px ratio)
POCKET_D = 1.0                       # pocket depth (sticker + clear tape/laminate)
EMB = 1.0                            # raised logo/text height
pocket_cy = -6.0                     # pocket centre (a little below middle)

def rrect(w, h, r):
    return box(-w/2 + r, -h/2 + r, w/2 - r, h/2 - r).buffer(r, resolution=32)

def ext(poly, h, z0=0.0):
    polys = list(poly.geoms) if hasattr(poly, "geoms") else [poly]
    ms = [trimesh.creation.extrude_polygon(p, h) for p in polys if p.area > 0.01]
    m = trimesh.util.concatenate(ms); m.apply_translation([0, 0, z0]); return m

def text_poly(s, size, weight="bold"):
    tp = TextPath((0, 0), s, size=size, prop=FontProperties(family="DejaVu Sans", weight=weight))
    polys = [Polygon(v) for v in tp.to_polygons() if len(v) > 2]
    # even-odd: letters with holes (o, a, e…)
    polys.sort(key=lambda p: -p.area); out = []
    for p in polys:
        p = p.buffer(0)
        hit = [i for i, q in enumerate(out) if q.contains(p)]
        if hit: out[hit[0]] = out[hit[0]].difference(p)
        else: out.append(p)
    g = unary_union(out); minx, miny, maxx, maxy = g.bounds
    return affinity.translate(g, -(minx + maxx) / 2, -(miny + maxy) / 2)

def drop(h):
    # Water drop: circle bottom + pointed top (like the app logo).
    r = h * 0.36
    tip = (0, h * 0.5)
    c = Point(0, -h * 0.5 + r).buffer(r, resolution=48)
    tri = Polygon([tip, (-r * 0.98, -h * 0.5 + r * 1.15), (r * 0.98, -h * 0.5 + r * 1.15)])
    return unary_union([c, tri]).buffer(0.6).buffer(-0.6)

plate = ext(rrect(W, H, R), T)
# softened top edge: a slightly smaller 0.6 mm cap band
pocket = ext(box(-STK_W/2, -STK_H/2, STK_W/2, STK_H/2).buffer(1.2, join_style=2).buffer(-1.0), POCKET_D + 0.5, T - POCKET_D)
pocket.apply_translation([0, pocket_cy, 0])
# thumb notch at the pocket bottom edge to peel/replace the sticker
notch = ext(Point(STK_W/2 + 0.5, pocket_cy).buffer(6), POCKET_D + 0.5, T - POCKET_D)
# screw holes (3.5 mm) with countersink, top and bottom bands
holes = []
for y in (H/2 - 7.5, -H/2 + 6.5):
    holes.append(trimesh.creation.cylinder(radius=1.9, height=T * 3, sections=40).apply_translation([0, y, T/2]))
    cs = trimesh.creation.cone(radius=3.9, height=2.2, sections=40); cs.apply_transform(trimesh.transformations.rotation_matrix(np.pi, [1, 0, 0]))
    cs.apply_translation([0, y, T + 0.01]); holes.append(cs)
body = trimesh.boolean.difference([plate, pocket, notch] + holes, engine="manifold")

# raised header: drop + WATERDROP, and footer line
head_y = pocket_cy + STK_H/2 + 3.0 + 9.0
logo = affinity.translate(drop(13.0), -30.0, head_y)
word = text_poly("WATERDROP", 7.6)
word = affinity.translate(word, 7.0, head_y)
foot = text_poly("Scan after every delivery", 3.9, weight="bold")
foot = affinity.translate(foot, 0, pocket_cy - STK_H/2 - 3.0 - 5.0)
raised = ext(unary_union([logo, word]), EMB, T)
raised_f = ext(foot, 0.6, T)
# raised rim around the pocket (frames the sticker)
rim = box(-STK_W/2, -STK_H/2, STK_W/2, STK_H/2).buffer(3.0, join_style=1).difference(box(-STK_W/2, -STK_H/2, STK_W/2, STK_H/2).buffer(1.2, join_style=2))
rim = affinity.translate(rim, 0, pocket_cy).difference(Point(STK_W/2 + 0.5, pocket_cy).buffer(6))
rim_m = ext(rim, 0.8, T)

base = body
accent = trimesh.util.concatenate([raised, raised_f, rim_m])
full = trimesh.boolean.union([base, raised, raised_f, rim_m], engine="manifold")
full.export(f"{OUT}/waterdrop-qr-holder.stl")
base.export(f"{OUT}/waterdrop-qr-holder-plate-only.stl")
accent.export(f"{OUT}/waterdrop-qr-holder-raised-parts.stl")
# 3MF with two bodies so multi-colour slicers can paint them (white plate, blue logo).
scene = trimesh.Scene(); scene.add_geometry(base, node_name="plate_white"); scene.add_geometry(accent, node_name="logo_blue")
scene.export(f"{OUT}/waterdrop-qr-holder-2colour.3mf")
print("watertight:", full.is_watertight, "volume cm3:", round(full.volume / 1000, 1), "bounds:", np.round(full.bounds, 1).tolist())
