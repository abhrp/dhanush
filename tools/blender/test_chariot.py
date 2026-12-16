"""
Build a simple test chariot (wheel, box, pole, banner) for the art pipeline
and save it as a .blend. Not game art: it proves .blend → atlas → screen.

  blender -b --factory-startup -P tools/blender/test_chariot.py -- <out.blend>

Scene units: 1 BU = 100 world px. The origin is on the ground under the
chariot's centre (the game's chariot origin); +X is the facing direction,
+Z is up, and the camera looks along +Y. The wheel turns through one spoke
period (45°) over frames 1–8, so the loop is seamless.
"""
import math
import sys

import bpy

out = sys.argv[sys.argv.index("--") + 1]

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.frame_start, scene.frame_end = 1, 8


def material(name, color, metallic=0.0, roughness=0.6):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Metallic"].default_value = metallic
    p.inputs["Roughness"].default_value = roughness
    return m


WOOD = material("wood", (0.28, 0.14, 0.06))
GOLD = material("gold", (1.0, 0.7, 0.25), metallic=1.0, roughness=0.3)
CLOTH = material("cloth", (0.9, 0.35, 0.05), roughness=0.9)


def finish(obj, mat, parent=None, bevel=0.0):
    obj.data.materials.append(mat)
    if bevel:
        mod = obj.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
    bpy.ops.object.shade_smooth()
    if parent:
        obj.parent = parent
    return obj


def box(name, x0, z0, x1, z1, depth, y, mat, bevel=0.01):
    bpy.ops.mesh.primitive_cube_add(location=((x0 + x1) / 2, y, (z0 + z1) / 2))
    o = bpy.context.object
    o.name = name
    o.scale = ((x1 - x0) / 2, depth / 2, (z1 - z0) / 2)
    bpy.ops.object.transform_apply(scale=True)
    return finish(o, mat, bevel=bevel)


def rod(name, a, b, r, mat, parent=None):
    (ax, ay, az), (bx, by, bz) = a, b
    dx, dy, dz = bx - ax, by - ay, bz - az
    length = math.sqrt(dx * dx + dy * dy + dz * dz)
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=length, location=((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2))
    o = bpy.context.object
    o.name = name
    o.rotation_mode = "XYZ"
    o.rotation_euler = (0, math.atan2(dx, dz), 0)  # rods lie (nearly) in the XZ plane
    return finish(o, mat, parent)


# Body (LOCAL.chariot: x -44..34, y -74..-30 → BU), with gold rails.
box("body", -0.44, 0.30, 0.34, 0.74, 0.40, 0.0, WOOD, bevel=0.02)
box("rail_top", -0.46, 0.72, 0.36, 0.77, 0.42, 0.0, GOLD)
box("rail_low", -0.46, 0.30, 0.36, 0.34, 0.42, 0.0, GOLD)

# Wheel (LOCAL.wheel: x -8, y -28, r 28), near side, on an empty that turns.
bpy.ops.object.empty_add(location=(-0.08, -0.24, 0.28))
wheel = bpy.context.object
wheel.name = "wheel"
bpy.ops.mesh.primitive_torus_add(major_radius=0.255, minor_radius=0.025, location=(-0.08, -0.24, 0.28), rotation=(math.pi / 2, 0, 0))
finish(bpy.context.object, WOOD, wheel)
bpy.ops.mesh.primitive_cylinder_add(radius=0.05, depth=0.08, location=(-0.08, -0.24, 0.28), rotation=(math.pi / 2, 0, 0))
finish(bpy.context.object, GOLD, wheel)
for i in range(8):
    a = i * math.pi / 4
    bpy.ops.mesh.primitive_cylinder_add(radius=0.012, depth=0.24, location=(-0.08 + 0.12 * math.sin(a), -0.24, 0.28 + 0.12 * math.cos(a)), rotation=(0, a, 0))
    finish(bpy.context.object, WOOD, wheel)
# Keep children in place relative to the empty.
bpy.context.view_layer.update()
for c in wheel.children:
    c.matrix_parent_inverse = wheel.matrix_world.inverted()
wheel.rotation_mode = "XYZ"
bpy.context.preferences.edit.keyframe_new_interpolation_type = "LINEAR"
for f, angle in ((1, 0.0), (9, math.pi / 4)):
    wheel.rotation_euler = (0, angle, 0)
    wheel.keyframe_insert("rotation_euler", frame=f)

# Pole to the horses, and the banner staff with a flag.
rod("pole", (0.30, 0, 0.46), (1.60, 0, 0.52), 0.025, WOOD)
rod("staff", (-0.40, 0.05, 0.74), (-0.40, 0.05, 2.55), 0.015, WOOD)
bpy.ops.mesh.primitive_plane_add(size=1, location=(-0.10, 0.05, 2.32), rotation=(math.pi / 2, 0, 0))
flag = bpy.context.object
flag.scale = (0.30, 0.20, 1)
finish(flag, CLOTH)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.03, location=(-0.40, 0.05, 2.58))
finish(bpy.context.object, GOLD)

# Named anchors (projected into the manifest by render_sprites.py).
for name, loc in (("banner", (-0.40, 0.05, 2.58)), ("axle", (-0.08, -0.24, 0.28)), ("pole_tip", (1.60, 0, 0.52))):
    bpy.ops.object.empty_add(location=loc)
    bpy.context.object.name = f"anchor.{name}"

# Light: low warm sun from the front left (dusk), soft purple sky.
bpy.ops.object.light_add(type="SUN", rotation=(math.radians(60), 0, math.radians(-35)))
sun = bpy.context.object.data
sun.energy = 4.0
sun.color = (1.0, 0.78, 0.55)
sun.angle = math.radians(8)
world = bpy.data.worlds.new("sky")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.25, 0.16, 0.32, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6
scene.world = world

# Render setup used by render_sprites.py: bounds of the sprite in BU.
scene["sprite_bounds"] = (-0.62, -0.06, 1.70, 2.70)
scene["world_px_per_bu"] = 100.0
bpy.ops.wm.save_as_mainfile(filepath=out)
print(f"saved {out}")
