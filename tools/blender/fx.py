"""
Sprites for arrows and impacts, for tools/blender/render_parts.py.

  blender -b --factory-startup -P tools/blender/fx.py -- <out.blend>

Lit plainly (white light), and mostly white, so the game can tint them:
blood by the blood setting, dust by the ground, fletching by the archer.

  arrow        reed shaft, iron head, nock; tip at the pivot, pointing +X
               (38 px, as the game's arrows), without its fletching
  arrow_stuck  the same with the head and first 8 px buried: placed like
               an arrow whose tip is 8 px inside what it hit
  fletch       the three feather vanes, white (tinted), same pivot
  drop         a drop of liquid, white and glossy, elongated along +X
  chip         a wood splinter, pale
  puff_0/1     soft clouds of dust, white
  splat_0..2   splashes for ground stains, white, seen from above
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector

sys.path.append(os.path.dirname(__file__))
import kit  # noqa: E402

OUT = sys.argv[sys.argv.index("--") + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
rng = random.Random(7)

world = bpy.data.worlds.new("plain")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (1, 1, 1, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.55
key = bpy.data.objects.new("key", bpy.data.lights.new("key", "SUN"))
key.data.energy = 2.2
key.rotation_euler = (math.radians(50), 0, math.radians(-20))  # from above, the camera side
scene.collection.objects.link(key)

L = 0.38  # arrow length, BU (38 px)
reed = kit.plain("reed", (0.5, 0.36, 0.2), roughness=0.55)
iron = kit.plain("iron", (0.22, 0.22, 0.24), metallic=1.0, roughness=0.35)
feather = kit.plain("feather", (0.9, 0.9, 0.9), roughness=0.6, sheen=0.5)
white_gloss = kit.plain("gloss", (0.92, 0.92, 0.92), roughness=0.08)
pale = kit.plain("pale", (0.8, 0.8, 0.8), roughness=0.7)


def shaft(name, x0, collection):
    kit.rod(name, Vector((x0, 0, 0)), Vector((-L + 0.004, 0, 0)), 0.0085, reed, collection, segments=10)
    kit.rod(name + "_nock", Vector((-L + 0.01, 0, 0)), Vector((-L, 0, 0)), 0.011, iron, collection, segments=10)


def head(collection):
    """A leaf-shaped iron head, flat to the camera, socket on the shaft."""
    pts = [(0.0, 0.0), (-0.025, 0.018), (-0.06, 0.012), (-0.07, 0.006), (-0.07, -0.006), (-0.06, -0.012), (-0.025, -0.018)]
    kit.extrude_outline("head", pts, -0.004, 0.004, iron, collection, bevel_w=0.0015)
    kit.rod("socket", Vector((-0.065, 0, 0)), Vector((-0.085, 0, 0)), 0.011, iron, collection, segments=10)


def vanes(collection):
    for k, ang in enumerate((0, 180, 90)):  # two flat to the camera, one edge-on
        a = math.radians(ang)
        pts = [(-L + 0.02, 0.0), (-L + 0.075, 0.0), (-L + 0.06, 0.03), (-L + 0.022, 0.032)]
        v = kit.extrude_outline(f"vane_{k}", pts, -0.0012, 0.0012, feather, collection)
        v.rotation_euler = (a, 0, 0)


c = kit.part("arrow", scene)
shaft("shaft", -0.07, c)
head(c)
kit.empty("pivot.arrow", (0, 0, 0), c)

c = kit.part("arrow_stuck", scene)
shaft("stuck_shaft", -0.08, c)
kit.empty("pivot.arrow_stuck", (0, 0, 0), c)

c = kit.part("fletch", scene)
vanes(c)
kit.empty("pivot.fletch", (0, 0, 0), c)
c["pad"] = 2

# A drop: a sphere stretched along its flight.
c = kit.part("drop", scene)
bm = bmesh.new()
bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=12, radius=0.02)
for v in bm.verts:
    v.co.x *= 1.6 if v.co.x > 0 else 2.4  # a tail behind
o = kit.mesh_object("drop", bm, white_gloss, c)
kit.empty("pivot.drop", (0, 0, 0), c)
c["pad"] = 2

# A splinter: a thin, jagged sliver.
c = kit.part("chip", scene)
pts = [(-0.03, 0.0), (-0.01, 0.006), (0.012, 0.004), (0.03, 0.0), (0.008, -0.005), (-0.012, -0.004)]
kit.extrude_outline("chip", pts, -0.003, 0.003, pale, c, bevel_w=0.001)
kit.empty("pivot.chip", (0, 0, 0), c)
c["pad"] = 2

# Dust: a cube of noise-shaped volume, fading out to a soft ball.
for k in range(2):
    c = kit.part(f"puff_{k}", scene)
    m = bpy.data.materials.new(f"dust_{k}")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.remove(nt.nodes["Principled BSDF"])
    vol = nt.nodes.new("ShaderNodeVolumePrincipled")
    vol.inputs["Color"].default_value = (1, 1, 1, 1)
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 5.0 + 1.5 * k
    noise.inputs["Detail"].default_value = 8
    noise.inputs["Roughness"].default_value = 0.62
    lift = nt.nodes.new("ShaderNodeMath")  # thin out the low noise: billows, not a ball
    lift.operation = "SUBTRACT"
    lift.inputs[1].default_value = 0.38
    lift.use_clamp = True
    tc = nt.nodes.new("ShaderNodeTexCoord")
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
    grad = nt.nodes.new("ShaderNodeTexGradient")
    grad.gradient_type = "SPHERICAL"
    nt.links.new(tc.outputs["Object"], grad.inputs["Vector"])
    mul = nt.nodes.new("ShaderNodeMath")
    mul.operation = "MULTIPLY"
    nt.links.new(noise.outputs["Fac"], lift.inputs[0])
    nt.links.new(lift.outputs[0], mul.inputs[0])
    nt.links.new(grad.outputs["Fac"], mul.inputs[1])
    ramp = nt.nodes.new("ShaderNodeMath")
    ramp.operation = "MULTIPLY"
    ramp.inputs[1].default_value = 160.0
    nt.links.new(mul.outputs[0], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], vol.inputs["Density"])
    nt.links.new(vol.outputs[0], nt.nodes["Material Output"].inputs["Volume"])
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    cube = kit.mesh_object(f"puff_{k}", bm, m, c, smooth=False)
    cube.scale = (0.16, 0.16, 0.16)
    cube.location = (k * 3.0, 0, 0)
    kit.empty(f"pivot.puff_{k}", (k * 3.0, 0, 0), c)

# Splashes: a blob with a ragged edge and droplets thrown around it, in the camera's plane.
for k in range(3):
    c = kit.part(f"splat_{k}", scene)
    cx = 10.0 + k * 3
    n = 40
    phase = [rng.uniform(0, 2 * math.pi) for _ in range(4)]
    pts = []
    for i in range(n):
        a = 2 * math.pi * i / n
        r = 0.1 * (1 + 0.16 * math.sin(3 * a + phase[0]) + 0.1 * math.sin(5 * a + phase[1]) + 0.06 * math.sin(9 * a + phase[2]))
        if rng.random() < 0.12:
            r *= 1.25
        pts.append((cx + r * math.cos(a), r * math.sin(a)))
    kit.extrude_outline(f"splat_{k}", pts, -0.003, 0.003, pale, c, bevel_w=0.002)
    for j in range(9):
        a = rng.uniform(0, 2 * math.pi)
        d = rng.uniform(0.13, 0.2)
        r = rng.uniform(0.008, 0.02)
        ring = [(cx + d * math.cos(a) + r * math.cos(t * math.pi / 6), d * math.sin(a) + r * math.sin(t * math.pi / 6)) for t in range(12)]
        kit.extrude_outline(f"splat_{k}_drop_{j}", ring, -0.003, 0.003, pale, c, bevel_w=0.002)
    kit.empty(f"pivot.splat_{k}", (cx, 0, 0), c)

bpy.ops.wm.save_as_mainfile(filepath=OUT)
print("saved", OUT)
