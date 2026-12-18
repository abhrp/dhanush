"""
A chariot horse, animated, for tools/blender/render_parts.py.

  blender -b --factory-startup -P tools/blender/horse.py -- <out.blend> <sources dir> --coat white|bay|chestnut|grey|black|dun

Source: "Rigged Horse" (OpenGameArt; the horse from Lyndon Daniels' Realtime
Rancher pack, rigged; CC0). Appended from its .blend without running any of
its scripts. Its 2012 materials lost their textures in modern Blender, so
they are rebuilt here from the packed images (colour, normal, AO; hair).

The horse faces -Y in its file; it is turned to face +X, scaled to the
game (≈ 9.5 px per source unit: about 60 px at the withers) and stood on
the ground (z = 0) with its body's centre at x = 0, which is its pivot.

The team: four horses abreast, rendered together so they occlude and
shade one another as one group (four copies of one sprite, tinted and
offset in the game, read as a ghosted echo of one horse). The camera is
side-on and orthographic, so each horse further off is set back in depth
(for occlusion and shadow) and raised and shrunk a little (the game's
"further is higher"), and keyed out of step with the others. The near
horse's ground centre is the pivot; the game's TEAM table (actor.ts) has
the same offsets in px, for the reins.

Animations (one part each, all of the same objects):
  gallop  frames 1–12    transverse gallop, the body rocking
  trot    frames 101–112 diagonal pairs
  idle    frames 201–224 standing: head, ears and tail, a shift of weight
Coats: white (Arjuna's horses) and bay (dark brown, black mane and tail).

Each horse's objects carry a "mask" property (which team sizes keep it), so
render_parts.py also renders a mask pass: the game draws a smaller team from
the same frames when horses fall.
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

sys.path.append(os.path.dirname(__file__))
import kit  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1 :]
OUT, SRC = argv[0], argv[1]
COAT = argv[argv.index("--coat") + 1] if "--coat" in argv else "white"

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
kit.actor_rig(scene)

# ── Append the horse (objects and its packed images; no scripts run) ───────
path = os.path.join(SRC, "riggedHorse.blend")
NAMES = ["Armature", "Plane", "BezierCurve", "BezierCurve.005", "Sphere", "Sphere.002"]
with bpy.data.libraries.load(path, link=False) as (src, dst):
    dst.objects = [n for n in src.objects if n in NAMES]
    dst.images = [n for n in src.images if n.startswith(("HorseMain", "Hair12", "eye_texture"))]
objs = {o.name: o for o in dst.objects}
for o in objs.values():
    scene.collection.objects.link(o)
img = {i.name: i for i in dst.images}
arm, body = objs["Armature"], objs["Plane"]
mane, tail = objs["BezierCurve"], objs["BezierCurve.005"]  # (named the other way round in the file)
eyes = [objs["Sphere"], objs["Sphere.002"]]


# ── Materials ───────────────────────────────────────────────────────────────
def coat_adjust(n, l, colour_out, hair=False):
    """Recolour the chestnut source to the coat."""
    hsv = n.new("ShaderNodeHueSaturation")
    l.new(colour_out, hsv.inputs["Color"])
    if COAT == "white":
        # Keep the texture's detail as light shading over a white coat.
        hsv.inputs["Saturation"].default_value = 0.0
        hsv.inputs["Value"].default_value = 2.2
        mix = n.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MIX"
        mix.inputs["Factor"].default_value = 0.4 if not hair else 0.55
        mix.inputs[6].default_value = (0.9, 0.88, 0.83, 1) if not hair else (0.93, 0.92, 0.88, 1)
        l.new(hsv.outputs["Color"], mix.inputs[7])
        return mix.outputs[2]
    # The source is chestnut; the other coats as (hue, saturation, value) of body, then mane and tail.
    COATS = {
        "bay": ((0.49, 1.0, 0.62), (0.5, 1.0, 0.16)),  # deep brown, black points
        "chestnut": ((0.5, 1.05, 0.9), (0.5, 1.1, 0.75)),  # red-gold, mane to match
        "grey": ((0.5, 0.08, 1.35), (0.5, 0.05, 0.75)),  # dapple grey, darker mane
        "black": ((0.5, 0.35, 0.2), (0.5, 0.3, 0.12)),
        "dun": ((0.53, 0.55, 1.3), (0.5, 0.6, 0.22)),  # sandy, dark points
    }
    h, s_, v = COATS[COAT][1 if hair else 0]
    hsv.inputs["Hue"].default_value = h
    hsv.inputs["Saturation"].default_value = s_
    hsv.inputs["Value"].default_value = v
    return hsv.outputs["Color"]


def textured(name, colour_img, normal_img=None, ao_img=None, hair=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    n, l = nt.nodes, nt.links
    p = n["Principled BSDF"]
    uv = n.new("ShaderNodeUVMap")
    uv.uv_map = "UVTex"

    def tex(image, data=False):
        t = n.new("ShaderNodeTexImage")
        t.image = image
        image.colorspace_settings.name = "Non-Color" if data else "sRGB"
        l.new(uv.outputs["UV"], t.inputs["Vector"])
        return t

    c = tex(colour_img)
    colour = c.outputs["Color"]
    if ao_img:
        ao = tex(ao_img, data=True)
        mul = n.new("ShaderNodeMix")
        mul.data_type = "RGBA"
        mul.blend_type = "MULTIPLY"
        mul.inputs["Factor"].default_value = 0.8
        l.new(colour, mul.inputs[6])
        l.new(ao.outputs["Color"], mul.inputs[7])
        colour = mul.outputs[2]
    # Each horse's object colour darkens its coat a touch (further ones stand in the others' shade).
    info = n.new("ShaderNodeObjectInfo")
    shade = n.new("ShaderNodeMix")
    shade.data_type = "RGBA"
    shade.blend_type = "MULTIPLY"
    shade.inputs["Factor"].default_value = 1.0
    l.new(coat_adjust(n, l, colour, hair), shade.inputs[6])
    l.new(info.outputs["Color"], shade.inputs[7])
    l.new(shade.outputs[2], p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = 0.55 if not hair else 0.7
    p.inputs["Sheen Weight"].default_value = 0.3
    if normal_img:
        nm = n.new("ShaderNodeNormalMap")
        nm.uv_map = "UVTex"
        l.new(tex(normal_img, data=True).outputs["Color"], nm.inputs["Color"])
        l.new(nm.outputs["Normal"], p.inputs["Normal"])
    if hair:
        l.new(c.outputs["Alpha"], p.inputs["Alpha"])
    return m


def set_material(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


set_material(body, textured("horse_coat", img["HorseMain4k00.png"], img["HorseMain4k00Norm00.p"], img["HorseMain4k00AO00.png"]))
hair = textured("horse_hair", img["Hair12Main2k.png"], img["Hair12Main2kNorm.png"], hair=True)
set_material(tail, hair)
set_material(mane, hair)
eye = kit.plain("horse_eye", (0.02, 0.012, 0.008), roughness=0.15)
for e in eyes:
    set_material(e, eye)


# ── Attach the loose meshes to the bones they belong to ───────────────────
def keep_parent(obj, parent):
    """Parent, keeping the object where it is in the world."""
    bpy.context.view_layer.update()
    mw = obj.matrix_world.copy()
    obj.parent = parent
    obj.matrix_parent_inverse = parent.matrix_world.inverted()
    bpy.context.view_layer.update()
    obj.matrix_world = mw


# Everything hangs off one root (at the origin for now), so it can be turned and scaled as one.
root = bpy.data.objects.new("horse_root", None)
scene.collection.objects.link(root)
keep_parent(arm, root)
keep_parent(body, root)


def skin_to_bone(obj, bone):
    """Deform a loose mesh wholly with one bone (a robust stand-in for bone parenting)."""
    keep_parent(obj, arm)
    g = obj.vertex_groups.new(name=bone)
    g.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
    mod = obj.modifiers.new("rig", "ARMATURE")
    mod.object = arm


skin_to_bone(mane, "Bone.001")
skin_to_bone(tail, "Bone.003")
for e in eyes:
    skin_to_bone(e, "Bone.002")

# ── Turn, scale and stand on the ground ────────────────────────────────────
S = 0.095  # BU per source unit (≈ 9.5 px)
HOOF_Z = -4.86
CENTRE_Y = 0.5  # middle of the body, between the legs
root.rotation_euler = (0, 0, math.pi / 2)  # -Y (its head) → +X
LEGGY = 1.08  # a lighter, longer-legged build than the draft horse in the file


def stand(r, dx=0.0, up=0.0, depth=0.0, size=1.0):
    """Scale a horse's root and stand its hooves at height `up` (BU), its body's centre at x = dx."""
    r.scale = (S * size, S * size, S * LEGGY * size)
    r.location = (CENTRE_Y * S * size + dx, depth, -HOOF_Z * S * LEGGY * size + up)


stand(root)
bpy.context.view_layer.update()

# Far to near: (x px, raised px, depth BU, size, step out of phase, coat shade). Matches TEAM in actor.ts.
TEAM = [
    (24, 33, 0.9, 0.86, 0.55, 0.74),
    (-10, 22, 0.6, 0.9, 0.3, 0.82),
    (16, 11, 0.3, 0.95, 0.8, 0.91),
]


def clone_horse():
    """Another horse: copies of the objects (sharing their meshes and materials), with its own pose."""
    m = {}
    for o in (root, arm, body, mane, tail, *eyes):
        c = o.copy()
        c.animation_data_clear()
        scene.collection.objects.link(c)
        m[o] = c
    for o, c in m.items():
        if o.parent in m:
            c.parent = m[o.parent]
        for mod in c.modifiers:
            if mod.type == "ARMATURE":
                mod.object = m[arm]
    return m


horses = [{"root": root, "arm": arm, "objs": [arm, body, tail, mane, *eyes], "phase": 0.0}]
for o in horses[0]["objs"]:
    o.color = (1, 1, 1, 1)  # the coat shade (some objects in the file carry black)
for dx, up, depth, size, phase, shade in TEAM:
    m = clone_horse()
    stand(m[root], dx / 100, up / 100, depth, size)
    bpy.context.view_layer.update()
    # Seat the bits hung off the armature (mane, tail, eyes) where the original's
    # are, carried by the clone's root: copied parenting alone leaves them adrift.
    carry = m[root].matrix_world @ root.matrix_world.inverted()
    for o in (mane, tail, *eyes):
        c = m[o]
        c.parent = m[arm]
        c.matrix_parent_inverse = m[arm].matrix_world.inverted()
        c.matrix_world = carry @ o.matrix_world
    for o in m.values():
        o.color = (shade, shade, shade, 1)
    horses.insert(-1, {"root": m[root], "arm": m[arm], "objs": [m[o] for o in (arm, body, tail, mane, *eyes)], "phase": phase})
bpy.context.view_layer.update()

# Which team sizes keep each horse, for the mask pass (render_parts.py): R with 3
# horses left, G with 2, B with 1. Horses fall far side first (sim.ts I4), so the
# far horse (index 0) is in none and the near one (3) in all three.
for i, h in enumerate(horses):
    for o in h["objs"]:
        o["mask"] = (float(i >= 1), float(i >= 2), float(i >= 3))

# ── Animation ───────────────────────────────────────────────────────────────
# swing, turn, leg, key_all and gait act on `arm` / `pb` / `REST`, set for each horse in turn below.


def swing(bone, degrees):
    """Rotate a bone about the horse's lateral axis (armature X); + swings toward the tail."""
    m = arm.data.bones[bone].matrix_local.to_3x3()
    q = Quaternion((1, 0, 0), math.radians(degrees)).to_matrix()
    pb[bone].rotation_quaternion = (m.inverted() @ q @ m).to_quaternion()


def turn(bone, degrees):
    """Rotate a bone about the vertical (armature Z): a tail swish, a turn of the head."""
    m = arm.data.bones[bone].matrix_local.to_3x3()
    q = Quaternion((0, 0, 1), math.radians(degrees)).to_matrix()
    pb[bone].rotation_quaternion = (m.inverted() @ q @ m).to_quaternion()


LEGS = {
    # name: (upper, middle, lower, fore?)
    "fore_l": ("Bone_L", "Bone_L.001", "Bone_L.002", True),
    "fore_r": ("Bone_R", "Bone_R.001", "Bone_R.002", True),
    "hind_l": ("Bone_L.003", "Bone_L.004", "Bone_L.005", False),
    "hind_r": ("Bone_R.003", "Bone_R.004", "Bone_R.005", False),
}


def leg(name, s, reach, stance, lift):
    """Pose one leg at cycle position s (0–1, its own phase): stance sweeps back, swing folds and reaches forward."""
    upper, mid, lower, fore = LEGS[name]
    if s < stance:
        k = s / stance
        a = reach * (1 - 2 * k)  # forward → back, hoof on the ground
        fold = 0.0
    else:
        k = (s - stance) / (1 - stance)
        a = -reach * math.cos(math.pi * k)  # back → forward
        fold = math.sin(math.pi * k)
    swing(upper, -a)
    if fore:
        swing(mid, fold * lift * 1.1)  # knee folds the foreleg back
        swing(lower, fold * lift * 0.5)
    else:
        swing(mid, -fold * lift * 0.55)  # stifle and hock
        swing(lower, fold * lift * 0.9)


def key_all(frame):
    for b in pb:
        b.keyframe_insert("rotation_quaternion", frame=frame)
    arm.keyframe_insert("location", frame=frame)


def gait(start, frames, phases, reach, stance, lift, bob, pitch, offset=0.0):
    for i in range(frames):
        t = (i / frames + offset) % 1.0
        for b in pb:
            b.rotation_quaternion = (1, 0, 0, 0)
        for name, ph in phases.items():
            leg(name, (t - ph) % 1.0, reach, stance, lift)
        swing("Bone", pitch * math.sin(2 * math.pi * t))
        swing("Bone.001", -pitch * 1.6 * math.sin(2 * math.pi * t + 0.6))
        swing("Bone.003", -8 + 6 * math.sin(2 * math.pi * t))  # tail carried, flowing
        arm.location = REST + Vector((0, 0, bob * math.cos(4 * math.pi * t)))
        key_all(start + i)


def animate(offset):
    gait(1, 12, {"hind_l": 0.0, "hind_r": 0.1, "fore_l": 0.42, "fore_r": 0.52}, reach=30, stance=0.38, lift=70, bob=0.18, pitch=5, offset=offset)
    gait(101, 12, {"hind_l": 0.0, "fore_r": 0.0, "hind_r": 0.5, "fore_l": 0.5}, reach=17, stance=0.5, lift=55, bob=0.12, pitch=1.5, offset=offset)
    for i in range(24):
        t = (i / 24 + offset) % 1.0
        for b in pb:
            b.rotation_quaternion = (1, 0, 0, 0)
        swing("Bone.001", 4 * math.sin(2 * math.pi * t))  # head nods
        swing("Bone.002", 3 * math.sin(2 * math.pi * t + 1))
        turn("Bone.003", 12 * math.sin(2 * math.pi * t))  # tail swish
        swing("Bone_R.003", 3 * (0.5 + 0.5 * math.sin(2 * math.pi * t)))  # weight shifts off a hind leg
        arm.location = REST + Vector((0, 0, 0.04 * math.sin(4 * math.pi * t)))  # breathing
        key_all(201 + i)
    for fc in getattr(arm.animation_data.action, "fcurves", []):
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"


for h in horses:
    arm = h["arm"]
    pb = arm.pose.bones
    for b in pb:
        b.rotation_mode = "QUATERNION"
    REST = arm.location.copy()
    animate(h["phase"])

# ── Parts ───────────────────────────────────────────────────────────────────
for name, (a, b, fps) in {"gallop": (1, 12, 20), "trot": (101, 112, 16), "idle": (201, 224, 12)}.items():
    c = kit.part(name, scene)
    for h in horses:
        for o in h["objs"]:
            c.objects.link(o)
    c["frames"] = [a, b]
    c["fps"] = fps
    kit.empty(f"pivot.{name}", (0, 0, 0), c)
for h in horses:
    for o in h["objs"]:
        if o.name in scene.collection.objects:
            scene.collection.objects.unlink(o)

bpy.ops.wm.save_as_mainfile(filepath=OUT)
print("saved", OUT, "coat", COAT)
