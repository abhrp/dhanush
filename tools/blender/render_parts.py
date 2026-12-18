"""
Render each sprite part of a .blend on its own, for tools/pack.

  blender -b scene.blend -P tools/blender/render_parts.py -- <out dir> [--scale 2] [--samples 64] [--only name,name]

A part is a collection named "part.<name>". Each is rendered alone (the
others hidden) by an orthographic side camera fitted to it, as a beauty
pass (Cycles, denoised, transparent, Standard view) and a normal pass
(camera-space, Y up, 0.5 + 0.5·n; see render_sprites.py). Custom
properties on the collection:

  frames  [start, end]  render an animation: frames <name>_0001… (else one frame <name>)
  fps     playback rate for the animation (default 24)
  loop    whether it loops (default true)
  blur_deg, blur_axis ("x"|"y"|"z"): also render <name>_blur with
          rotational motion blur of the part's root object about its origin
  pad     extra px around the part's bounds (default 4)
  holdout comma-separated names of objects in the part that only hide
          what is behind them (e.g. the torso, behind which the far arm
          passes): rendered as holes, left out of the bounds

A part whose objects carry a "mask" custom property (an RGB triple) also
gets a mask pass, <name>.mask.png: each object flat in its mask colour, raw,
with the beauty pass's coverage (e.g. the horses: which team sizes keep
each horse). --passes beauty,normal,mask renders only those passes (default
all), e.g. to add a mask to renders made before it existed.

Anchors of an animated part are written for every frame (they may move).

An empty "pivot.<name>" in the collection sets the pivot (else the scene
origin); empties "anchor.<name>.<anchor>" become anchors. Lights and the
world come from the .blend (tools/blender/kit.py: actor_rig). Writes
pack.json with every frame's pivot and anchors.
"""
import json
import math
import os
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1 :]
OUT = argv[0]


def opt(name, default):
    return type(default)(argv[argv.index(f"--{name}") + 1]) if f"--{name}" in argv else default


SCALE = opt("scale", 2.0)
SAMPLES = opt("samples", 64)
ONLY = set(filter(None, opt("only", "").split(",")))
PASSES = set(filter(None, opt("passes", "beauty,normal,mask").split(",")))
scene = bpy.context.scene
# A figure drawn bigger than life (scene["size"], e.g. a giant): rendered at more px per unit while the
# manifest keeps SCALE, so the game (px / scale) shows him `size` times as big, anchors and all.
SIZE = float(scene.get("size", 1.0))
PX_PER_BU = 100 * SCALE * SIZE

layer = bpy.context.view_layer
parts = [c for c in bpy.data.collections if c.name.startswith("part.")]
if ONLY:
    parts = [c for c in parts if c.name[5:] in ONLY]

r = scene.render
r.engine = "CYCLES"
r.film_transparent = True
r.image_settings.file_format = "PNG"
r.image_settings.color_mode = "RGBA"
r.image_settings.color_depth = "8"
r.resolution_percentage = 100
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    scene.cycles.device = "GPU"
except Exception as e:
    print("Cycles on CPU:", e)

cam_data = bpy.data.cameras.new("sprite_cam")
cam_data.type = "ORTHO"
cam = bpy.data.objects.new("sprite_cam", cam_data)
scene.collection.objects.link(cam)
cam.rotation_euler = (math.pi / 2, 0, 0)
cam_data.clip_start = 0.01
cam_data.clip_end = 100
scene.camera = cam

normal_mat = bpy.data.materials.new("sprite_normals")
normal_mat.use_nodes = True
nt = normal_mat.node_tree
nt.nodes.clear()
geo = nt.nodes.new("ShaderNodeNewGeometry")
xf = nt.nodes.new("ShaderNodeVectorTransform")
xf.vector_type, xf.convert_from, xf.convert_to = "NORMAL", "WORLD", "CAMERA"
ma = nt.nodes.new("ShaderNodeVectorMath")
ma.operation = "MULTIPLY_ADD"
ma.inputs[1].default_value = (0.5, 0.5, -0.5)
ma.inputs[2].default_value = (0.5, 0.5, 0.5)
em = nt.nodes.new("ShaderNodeEmission")
mo = nt.nodes.new("ShaderNodeOutputMaterial")
nt.links.new(geo.outputs["Normal"], xf.inputs["Vector"])
nt.links.new(xf.outputs["Vector"], ma.inputs[0])
nt.links.new(ma.outputs["Vector"], em.inputs["Color"])
nt.links.new(em.outputs["Emission"], mo.inputs["Surface"])

# The mask pass: each object's "mask" property as a flat colour (black where it has none).
mask_mat = bpy.data.materials.new("sprite_mask")
mask_mat.use_nodes = True
mt = mask_mat.node_tree
mt.nodes.clear()
attr = mt.nodes.new("ShaderNodeAttribute")
attr.attribute_type, attr.attribute_name = "OBJECT", "mask"
mem = mt.nodes.new("ShaderNodeEmission")
mmo = mt.nodes.new("ShaderNodeOutputMaterial")
mt.links.new(attr.outputs["Color"], mem.inputs["Color"])
mt.links.new(mem.outputs["Emission"], mmo.inputs["Surface"])


def has_mask(c):
    return any("mask" in o for o in c.all_objects)


def show_only(target):
    for child in layer.layer_collection.children:
        if child.name.startswith("part."):
            child.exclude = child.name != target.name


def holdouts(c):
    return set(filter(None, c.get("holdout", "").split(",")))


def objects_of(c):
    held = holdouts(c)
    return [o for o in c.all_objects if o.type in {"MESH", "CURVE"} and o.name not in held]


def bounds(c, frames):
    """World-space XZ bounds of a part over its frames."""
    x0 = z0 = math.inf
    x1 = z1 = -math.inf
    for f in frames:
        scene.frame_set(f)
        deps = bpy.context.evaluated_depsgraph_get()
        for o in objects_of(c):
            ev = o.evaluated_get(deps)
            if o.type == "MESH" and not len(ev.data.vertices):
                continue  # wholly cut away (e.g. below a chariot rail)
            for corner in ev.bound_box:
                w = ev.matrix_world @ Vector(corner)
                x0, x1 = min(x0, w.x), max(x1, w.x)
                z0, z1 = min(z0, w.z), max(z1, w.z)
    return x0, z0, x1, z1


def render(path, normals=True, mask=False):
    if "beauty" in PASSES:
        layer.material_override = None
        scene.view_settings.view_transform = "Standard"
        scene.cycles.samples = SAMPLES
        scene.cycles.use_denoising = True
        r.filepath = path + ".png"
        bpy.ops.render.render(write_still=True)
    for name, mat, wanted in (("normal", normal_mat, normals), ("mask", mask_mat, mask)):
        if not wanted or name not in PASSES:
            continue
        layer.material_override = mat
        scene.view_settings.view_transform = "Raw"
        scene.cycles.samples = 16 if name == "mask" else 8  # the mask's edges follow the beauty's coverage
        scene.cycles.use_denoising = False
        r.filepath = path + f".{name}.png"
        bpy.ops.render.render(write_still=True)
    layer.material_override = None


os.makedirs(OUT, exist_ok=True)
meta = {"scale": SCALE, "pivots": {}, "anchors": {}, "animations": {}}
for c in parts:
    name = c.name[5:]
    show_only(c)
    span = c.get("frames")
    frames = list(range(span[0], span[1] + 1)) if span else [scene.frame_current]
    pad = c.get("pad", 4) / PX_PER_BU * SCALE * SIZE  # the same margin in px at any size
    x0, z0, x1, z1 = bounds(c, frames)
    x0, z0, x1, z1 = x0 - pad, z0 - pad, x1 + pad, z1 + pad
    # Snap the frame to whole render px, so the pivot lands on exact px.
    w = math.ceil((x1 - x0) * PX_PER_BU)
    h = math.ceil((z1 - z0) * PX_PER_BU)
    x1, z1 = x0 + w / PX_PER_BU, z0 + h / PX_PER_BU
    r.resolution_x, r.resolution_y = w, h
    cam_data.ortho_scale = max(x1 - x0, z1 - z0)
    cam.location = ((x0 + x1) / 2, -20.0, (z0 + z1) / 2)

    def to_px(v, x0=x0, z1=z1):
        return [round((v.x - x0) * PX_PER_BU, 1), round((z1 - v.z) * PX_PER_BU, 1)]

    def anchors_now(c=c, name=name, to_px=to_px):
        return {
            o.name.split(".", 2)[2]: to_px(o.matrix_world.translation)
            for o in c.all_objects
            if o.name.startswith(f"anchor.{name}.")
        }

    held = [o for o in c.all_objects if o.name in holdouts(c)]
    for o in held:
        o.is_holdout = True
    scene.frame_set(frames[0])
    pivot_obj = c.all_objects.get(f"pivot.{name}")
    pivot = pivot_obj.matrix_world.translation.copy() if pivot_obj else Vector((0, 0, 0))
    pattern = f"{name}_*" if span else name
    meta["pivots"][pattern] = to_px(pivot)
    anchors = anchors_now()
    if anchors and not span:
        meta["anchors"][pattern] = anchors
    if span:
        for i, f in enumerate(frames):
            scene.frame_set(f)
            if anchors:
                meta["anchors"][f"{name}_{i + 1:04d}"] = anchors_now()
            render(os.path.join(OUT, f"{name}_{i + 1:04d}"), mask=has_mask(c))
        meta["animations"][name] = {"frames": f"{name}_*", "fps": c.get("fps", 24), "loop": bool(c.get("loop", True))}
    else:
        render(os.path.join(OUT, name), mask=has_mask(c))

    if c.get("blur_deg"):
        # Rotational motion blur of the part's root (e.g. a spinning wheel) about its own origin.
        root = next(o for o in c.all_objects if o.parent is None and o.type != "EMPTY")
        deg, axis = float(c["blur_deg"]), "xyz".index(c.get("blur_axis", "y"))
        root.rotation_mode = "XYZ"
        base = root.rotation_euler.copy()
        scene.frame_set(1)
        root.keyframe_insert("rotation_euler", index=axis, frame=1)
        root.rotation_euler[axis] = base[axis] + math.radians(deg)
        root.keyframe_insert("rotation_euler", index=axis, frame=2)
        scene.render.use_motion_blur = True
        scene.render.motion_blur_shutter = 1.0
        for holder in (scene.render, scene.cycles):  # moved between Blender versions
            if hasattr(holder, "motion_blur_position"):
                holder.motion_blur_position = "START"
        scene.frame_set(1)
        render(os.path.join(OUT, f"{name}_blur"), normals=True)
        scene.render.use_motion_blur = False
        root.animation_data_clear()
        root.rotation_euler = base
        meta["pivots"][f"{name}_blur"] = to_px(pivot)
    for o in held:
        o.is_holdout = False
    print(f"{name}: {len(frames)} frame(s), {w}×{h} px")

with open(os.path.join(OUT, "pack.json"), "w") as fh:
    json.dump(meta, fh, indent=1)
