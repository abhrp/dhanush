"""
Render a .blend's animation as sprite frames for tools/pack: a beauty pass
(Cycles, denoised, transparent background) and a normal pass (camera-space
normals, Y up, encoded as 0.5 + 0.5·n, no colour management), plus the
pack.json the packer reads (scale, pivot, anchors, animation).

  blender -b scene.blend -P tools/blender/render_sprites.py -- <out dir> [--anim roll] [--scale 2] [--fps 24] [--samples 48]

The scene provides `sprite_bounds` (x0, z0, x1, z1 in Blender units) and
`world_px_per_bu`; --scale is render px per world unit. The pivot is the
scene origin (the chariot's origin on the ground). Empties named
"anchor.<name>" become named anchors.
"""
import json
import math
import os
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1 :]
out = argv[0]


def opt(name, default):
    return type(default)(argv[argv.index(f"--{name}") + 1]) if f"--{name}" in argv else default


anim = opt("anim", "roll")
scale = opt("scale", 2.0)
fps = opt("fps", 24)
samples = opt("samples", 48)

scene = bpy.context.scene
x0, z0, x1, z1 = scene["sprite_bounds"]
px_per_bu = scene["world_px_per_bu"] * scale
width = round((x1 - x0) * px_per_bu)
height = round((z1 - z0) * px_per_bu)

# Orthographic side camera framing exactly the bounds.
cam_data = bpy.data.cameras.new("sprite_cam")
cam_data.type = "ORTHO"
cam_data.ortho_scale = max(x1 - x0, z1 - z0)
cam_data.sensor_fit = "AUTO"
cam = bpy.data.objects.new("sprite_cam", cam_data)
scene.collection.objects.link(cam)
cam.location = ((x0 + x1) / 2, -20.0, (z0 + z1) / 2)
cam.rotation_euler = (math.pi / 2, 0, 0)
cam_data.clip_end = 100
scene.camera = cam

r = scene.render
r.engine = "CYCLES"
r.resolution_x, r.resolution_y, r.resolution_percentage = width, height, 100
r.film_transparent = True
r.image_settings.file_format = "PNG"
r.image_settings.color_mode = "RGBA"
r.image_settings.color_depth = "8"
scene.cycles.device = "CPU"
os.makedirs(out, exist_ok=True)

# Normal pass material: camera-space normal → colour, unlit.
normal_mat = bpy.data.materials.new("sprite_normals")
normal_mat.use_nodes = True
nt = normal_mat.node_tree
nt.nodes.clear()
geo = nt.nodes.new("ShaderNodeNewGeometry")
xf = nt.nodes.new("ShaderNodeVectorTransform")
xf.vector_type, xf.convert_from, xf.convert_to = "NORMAL", "WORLD", "CAMERA"
ma = nt.nodes.new("ShaderNodeVectorMath")
ma.operation = "MULTIPLY_ADD"
# Shader camera space has +Z pointing into the view: flip it, so faces toward the viewer are +Z (blue).
ma.inputs[1].default_value = (0.5, 0.5, -0.5)
ma.inputs[2].default_value = (0.5, 0.5, 0.5)
em = nt.nodes.new("ShaderNodeEmission")
mo = nt.nodes.new("ShaderNodeOutputMaterial")
nt.links.new(geo.outputs["Normal"], xf.inputs["Vector"])
nt.links.new(xf.outputs["Vector"], ma.inputs[0])
nt.links.new(ma.outputs["Vector"], em.inputs["Color"])
nt.links.new(em.outputs["Emission"], mo.inputs["Surface"])

frames = range(scene.frame_start, scene.frame_end + 1)
layer = bpy.context.view_layer
for f in frames:
    scene.frame_set(f)
    name = f"{anim}_{f:04d}"
    # Beauty.
    layer.material_override = None
    scene.view_settings.view_transform = "Standard"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    r.filepath = os.path.join(out, f"{name}.png")
    bpy.ops.render.render(write_still=True)
    # Normals: data, so Raw (no view transform) and no denoising.
    layer.material_override = normal_mat
    scene.view_settings.view_transform = "Raw"
    scene.cycles.samples = 8
    scene.cycles.use_denoising = False
    r.filepath = os.path.join(out, f"{name}.normal.png")
    bpy.ops.render.render(write_still=True)
layer.material_override = None


def to_px(v):
    """Blender point → untrimmed render px (y down)."""
    return [round((v.x - x0) * px_per_bu, 1), round((z1 - v.z) * px_per_bu, 1)]


anchors = {o.name.split(".", 1)[1]: to_px(o.matrix_world.translation) for o in scene.objects if o.name.startswith("anchor.")}
meta = {
    "scale": scale,
    "pivots": {"*": to_px(Vector((0, 0, 0)))},
    "anchors": {"*": anchors},
    "animations": {anim: {"frames": f"{anim}_*", "fps": fps, "loop": True}},
}
with open(os.path.join(out, "pack.json"), "w") as fh:
    json.dump(meta, fh, indent=1)
print(f"rendered {len(frames)} frames × 2 passes, {width}×{height} px → {out}")
