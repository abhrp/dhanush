"""
A portrait of an archer, for the choose-your-archer cards and the duel
introductions (plan §6): head and shoulders, three-quarter view, warm key
light and a rim, on a transparent ground. Rendered from the archer's
built scene (.art/archer-<id>/archer-<id>.blend, made by `npm run art --
archer-<id>`) at his resting aim, bow held low.

  blender -b .art/archer-<id>/archer-<id>.blend -P tools/blender/portrait.py -- <out.png> [--samples 96]
"""
import math
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1 :]
OUT = argv[0]
SAMPLES = int(argv[argv.index("--samples") + 1]) if "--samples" in argv else 96
W, H = 320, 400

scene = bpy.context.scene
scene.frame_set(26)  # aim angle 5 (level), bow at rest: archer.py's idle frame
arm = next(o for o in scene.objects if o.type == "ARMATURE")
head = arm.matrix_world @ arm.pose.bones["head"].head
neck = arm.matrix_world @ arm.pose.bones["neck_01"].head

# The bow put away and the arms let down (the aim's IK released), so nothing crosses his face.
for o in scene.objects:
    if o.name.startswith("bow"):
        o.animation_data_clear()
        o.hide_render = True
    elif o.type in {"MESH", "CURVE"}:
        o.is_holdout = False
for pb in arm.pose.bones:
    for c in pb.constraints:
        c.mute = True
bpy.context.view_layer.update()
head = arm.matrix_world @ arm.pose.bones["head"].head
neck = arm.matrix_world @ arm.pose.bones["neck_01"].head

# Light: replace the neutral sprite rig with a portrait one.
for o in [o for o in scene.objects if o.type == "LIGHT"]:
    bpy.data.objects.remove(o)
world = bpy.data.worlds.new("portrait")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.16, 0.13, 0.15, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.3

# The camera: three-quarters between the game's view (-Y) and his face (+X), a little above.
look = Vector((0.75, -1.0, 0.12)).normalized()
centre = head.lerp(neck, 0.6)


def light(name, kind, energy, colour, at, size=0.6):
    d = bpy.data.lights.new(name, kind)
    d.energy = energy
    d.color = colour
    if kind == "AREA":
        d.size = size
    o = bpy.data.objects.new(name, d)
    o.location = at
    o.rotation_euler = (centre - at).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(o)


light("key", "AREA", 22, (1.0, 0.84, 0.68), centre + Vector((0.9, -0.5, 0.6)))
light("fill", "AREA", 7, (0.75, 0.8, 1.0), centre + Vector((-0.4, -1.0, 0.1)), 1.2)
light("rim", "AREA", 35, (1.0, 0.7, 0.4), centre + Vector((-0.3, 0.9, 0.5)))

cam_data = bpy.data.cameras.new("portrait")
cam_data.lens = 85
cam = bpy.data.objects.new("portrait", cam_data)
scene.collection.objects.link(cam)
cam.location = centre + look * 1.3
cam.rotation_euler = (centre - cam.location).to_track_quat("-Z", "Y").to_euler()
scene.camera = cam

r = scene.render
r.engine = "CYCLES"
r.film_transparent = True
r.resolution_x, r.resolution_y, r.resolution_percentage = W, H, 100
r.image_settings.file_format = "PNG"
r.image_settings.color_mode = "RGBA"
scene.cycles.samples = SAMPLES
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    scene.cycles.device = "GPU"
except Exception as e:  # noqa: BLE001
    print("Cycles on CPU:", e)
r.filepath = OUT
bpy.ops.render.render(write_still=True)
print("portrait:", OUT, "head at", tuple(round(c, 3) for c in head), "fov", round(math.degrees(cam_data.angle), 1))
