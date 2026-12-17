"""
The ratha (war chariot), built as sprite parts for tools/blender/render_parts.py.

  blender -b --factory-startup -P tools/blender/ratha.py -- <out.blend>

Parts, laid out on the game's local frame (src/game/duel/layout.ts, LOCAL;
1 BU = 100 px, origin on the ground under the chariot's centre, facing +X):

  body   the platform and its carved side, rising to a swept prow
         (LOCAL.chariot: x -44..34, y -74..-30), with gold bands and a
         lotus medallion
  wheel  one spoked wheel (LOCAL.wheel: centre (-8, -28), r 28), pivot at
         its centre, turned live by the game; plus wheel_blur, spun
  pole   the draught pole from the platform to the yoke (canvas: from
         (30, -42) to (140, -66)), with the yoke seen end-on
  staff  the banner staff behind the archer (x -40, y -74..-222), with
         its gold finial; the pennant is a live mesh in the game
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import kit  # noqa: E402

out = sys.argv[sys.argv.index("--") + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
kit.actor_rig(scene)

WOOD = kit.wood("teak", (0.2, 0.09, 0.04))
DARK = kit.wood("dark_wood", (0.11, 0.05, 0.025), grain_scale=9)
GOLD = kit.gold()
BRONZE = kit.bronze()

NEAR = -0.36  # the side facing the viewer (Y)
P = kit.px


def quad_curve(a, c, b, n=16):
    """Points on a quadratic Bézier (as the canvas art draws the rail)."""
    pts = []
    for i in range(n + 1):
        t = i / n
        pts.append(tuple((1 - t) ** 2 * a[k] + 2 * (1 - t) * t * c[k] + t * t * b[k] for k in range(2)))
    return pts


# ── Body ────────────────────────────────────────────────────────────────────
body = kit.part("body", scene)
# The side panel follows the canvas outline: rear post, a rail sweeping up
# to the prow, and the floor line.
rail = quad_curve(P(-40, -66), P(28, -82), P(40, -74))
outline = [P(-44, -30), *rail, P(36, -30)]
kit.extrude_outline("side", outline, NEAR, NEAR + 0.05, WOOD, body, bevel_w=0.008)
kit.extrude_outline("side_far", outline, -NEAR - 0.05, -NEAR, WOOD, body, bevel_w=0.008)
kit.box("floor", -0.44, 0.28, 0.36, 0.34, NEAR, -NEAR, DARK, body, bevel_w=0.005)

# Raised moulding: gold bands along the rail and above the floor line, and a
# carved inner frame in darker wood.
def band(name, pts, y, mat, thickness=0.022, depth=0.016):
    bm = bmesh.new()
    prev = None
    for i, (x, z) in enumerate(pts):
        nxt = pts[min(i + 1, len(pts) - 1)]
        prv = pts[max(i - 1, 0)]
        tx, tz = nxt[0] - prv[0], nxt[1] - prv[1]
        ln = math.hypot(tx, tz) or 1
        nx, nz = -tz / ln * thickness / 2, tx / ln * thickness / 2
        ring = [bm.verts.new((x + nx, y, z + nz)), bm.verts.new((x - nx, y, z - nz)),
                bm.verts.new((x - nx, y - depth, z - nz)), bm.verts.new((x + nx, y - depth, z + nz))]
        if prev:
            for k in range(4):
                bm.faces.new((prev[k], prev[(k + 1) % 4], ring[(k + 1) % 4], ring[k]))
        prev = ring
    obj = kit.mesh_object(name, bm, mat, body)
    return kit.bevel(obj, 0.003)


inset = lambda pts, dz: [(x, z + dz) for x, z in pts]  # noqa: E731
band("rail_gold", inset(rail, -0.03), NEAR, GOLD)
band("floor_gold", [P(-43, -38), P(35, -38)], NEAR, GOLD)
band("inner_top", inset(rail, -0.075)[1:-2], NEAR, DARK, thickness=0.016, depth=0.01)
band("inner_bottom", [P(-38, -45), P(28, -45)], NEAR, DARK, thickness=0.016, depth=0.01)

# Carved balusters between the bands.
for i in range(9):
    x = -0.38 + i * 0.075
    top = max(z for px_, z in inset(rail, -0.075) if abs(px_ - x) < 0.06) if x < 0.3 else 0.62
    kit.rod(f"baluster{i}", (x, NEAR - 0.008, 0.46), (x, NEAR - 0.008, top - 0.01), 0.009, DARK, body, segments=8)

# Lotus medallion on the side: a gold boss ringed with petals.
mx, mz = P(0, -52)
kit.rod("medallion", (mx, NEAR - 0.005, mz), (mx, NEAR - 0.03, mz), 0.05, GOLD, body, segments=32, taper=0.85)
for k in range(8):
    a = k * math.pi / 4
    tip = (mx + math.cos(a) * 0.085, NEAR - 0.012, mz + math.sin(a) * 0.085)
    kit.rod(f"petal{k}", (mx + math.cos(a) * 0.04, NEAR - 0.012, mz + math.sin(a) * 0.04), tip, 0.016, GOLD, body, segments=8, taper=0.2)

# Bronze studs along the floor line.
for i in range(12):
    x = -0.4 + i * 0.066
    kit.rod(f"stud{i}", (x, NEAR, 0.335), (x, NEAR - 0.014, 0.335), 0.008, BRONZE, body, segments=10)

# The swept prow ends in a small gold finial.
fx, fz = rail[-1]
kit.rod("prow_finial", (fx, NEAR + 0.02, fz), (fx + 0.035, NEAR + 0.02, fz + 0.03), 0.014, GOLD, body, segments=10, taper=0.3)

# ── Wheel ───────────────────────────────────────────────────────────────────
wheel = kit.part("wheel", scene)
wheel["blur_deg"] = 50.0
wheel["blur_axis"] = "y"
wx, wz = P(-8, -28)
R = 0.28
# Built at the origin, then the hub (root) is moved to the wheel's centre.
hub = kit.rod("hub", (0, 0.08, 0), (0, -0.08, 0), 0.058, WOOD, wheel, segments=24)
parts = [
    kit.ring("felloe", (0, 0), R - 0.008, R - 0.05, -0.032, 0.032, WOOD, wheel),
    kit.ring("tyre", (0, 0), R, R - 0.012, -0.036, 0.036, BRONZE, wheel),
    kit.ring("felloe_band", (0, 0), R - 0.046, R - 0.056, -0.036, 0.036, GOLD, wheel),
    kit.rod("hub_cap", (0, -0.08, 0), (0, -0.1, 0), 0.042, GOLD, wheel, segments=24, taper=0.7),
    kit.rod("hub_boss", (0, -0.1, 0), (0, -0.118, 0), 0.016, GOLD, wheel, segments=12, taper=0.4),
]
for k in range(12):
    a = k * math.pi / 6
    c, s = math.cos(a), math.sin(a)
    parts.append(kit.rod(f"spoke{k}", (c * 0.05, 0, s * 0.05), (c * (R - 0.045), 0, s * (R - 0.045)), 0.013, WOOD, wheel, segments=10, taper=0.7))
for p in parts:
    p.parent = hub
hub.location = (wx, 0, wz)
kit.empty("pivot.wheel", (wx, 0, wz), wheel)

# ── Pole and yoke ───────────────────────────────────────────────────────────
pole = kit.part("pole", scene)
a = Vector((*[P(30, -42)[0]], 0, P(30, -42)[1]))
b = Vector((P(140, -66)[0], 0, P(140, -66)[1]))
ctrl = Vector(((a.x + b.x) / 2, 0, a.z + 0.02))  # a gentle upward sweep
pts = [(1 - t) ** 2 * a + 2 * (1 - t) * t * ctrl + t * t * b for t in [i / 10 for i in range(11)]]
for i in range(10):
    kit.rod(f"pole{i}", pts[i], pts[i + 1], 0.024 - i * 0.0007, WOOD, pole, segments=12)
for t in (0.2, 0.55, 0.9):
    i = int(t * 10)
    kit.rod(f"pole_band{i}", pts[i] + Vector((-0.012, 0, 0)), pts[i] + Vector((0.012, 0, 0)), 0.028, BRONZE, pole, segments=12)
# Yoke: a crossbar across the horses' withers, seen end-on, capped in gold.
kit.box("yoke", b.x - 0.03, b.z - 0.035, b.x + 0.05, b.z + 0.03, -0.55, 0.55, WOOD, pole, bevel_w=0.012)
kit.rod("yoke_cap", (b.x + 0.01, -0.56, b.z), (b.x + 0.01, -0.585, b.z), 0.026, GOLD, pole, segments=16, taper=0.8)

# ── Banner staff ────────────────────────────────────────────────────────────
staff = kit.part("staff", scene)
sx = P(-40, 0)[0]
kit.rod("staff", (sx, 0, 0.70), (sx, 0, 2.2), 0.02, DARK, staff, segments=12, taper=0.75)
for z in (0.9, 1.4, 1.86, 2.16):
    kit.rod(f"staff_band{z}", (sx, 0, z - 0.012), (sx, 0, z + 0.012), 0.024, BRONZE, staff, segments=12)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.034, location=(sx, 0, 2.235), segments=24, ring_count=12)
finial = bpy.context.object
for c in finial.users_collection:
    c.objects.unlink(finial)
staff.objects.link(finial)
finial.data.materials.append(GOLD)
kit.rod("finial_spike", (sx, 0, 2.26), (sx, 0, 2.33), 0.012, GOLD, staff, segments=10, taper=0.1)
kit.empty("anchor.staff.pennant", (sx, 0, 2.18), staff)

bpy.ops.wm.save_as_mainfile(filepath=out)
print("saved", out)
