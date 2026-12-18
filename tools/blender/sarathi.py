"""
A charioteer (sarathi), seated at the front of the chariot, for
tools/blender/render_parts.py.

  blender -b --factory-startup -P tools/blender/sarathi.py -- <out.blend> --who krishna|sarathi [--look <json>]

  krishna  Arjuna's charioteer, as the graphics plan (§3.1) asks: shyama
           (dark blue) complexion, a crown with a peacock feather, yellow
           silk (pitambara) and a garland; calm; unarmed, holding only the
           reins and the whip. Never harmed: he has no hit zone, and the
           game never draws wounds, blood or arrows on him.
  sarathi  an unnamed charioteer: turban, plain cloth, reins and whip.

Other charioteers (each archer's, in his livery, and the named ones:
Shalya, Sumitra, Indrasena) come as JSON from tools/blender/looks.ts:
build, hair, headwear (turban or a plain crown), a beard, and the
colours of the dhoti, shawl and turban.

One part, "body": what shows above the chariot's rail (he is cut off
below it, the car hides the rest), with anchors at his hands ("reins")
for the reins the game draws live to the horses.
"""
import json
import math
import os
import sys

import bpy
from mathutils import Euler, Vector

sys.path.append(os.path.dirname(__file__))
import costume  # noqa: E402
import human  # noqa: E402
import kit  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1 :]
OUT = argv[0]
WHO = argv[argv.index("--who") + 1] if "--who" in argv else "krishna"


def srgb(hexstr):
    c = [int(hexstr[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


LOOKS = {
    "krishna": {
        "phenotype": {"gender": 1.0, "age": 0.4, "muscle": 0.6, "weight": 0.45, "proportions": 0.9, "height": 0.6,
                      "cupsize": 0.5, "firmness": 0.5, "race": {"asian": 0.2, "caucasian": 0.5, "african": 0.3}},
        "skin": "young_asian_male", "hair": "long01",
        # Shyama: the clear sky blue of the paintings (the old tint, red-heavy, read as lavender).
        "tone": {"hsv": (0.5, 0.1, 0.7), "tint": (0.05, 0.36, 0.92), "amount": 1.0},  # green kept up: warm light turns it violet
        "cloth": "#e8b81a", "shawl": "#d9a514", "headwear": "mukut",
        # The redesign (docs/CHARACTER_PLAN.md, C10): a young, serene face with a soft smile and wide eyes,
        # beardless; wavy black locks, the urdhva tilak, the jewelled mukut with his peacock feather, the
        # pitambara as an uttariya with a gold border, the Vaijayanti garland, armlets and wrist cuffs.
        "costume": 2,
        "targets": [{"target": "head-oval", "value": 0.6}, {"target": "mouth-angles-up", "value": 0.5},
                    {"target": "mouth-dimples-in", "value": 0.3}, {"target": "eyebrows-angle-up", "value": 0.15},
                    {"target": "l-eye-scale-incr", "value": 0.25}, {"target": "r-eye-scale-incr", "value": 0.25},
                    {"target": "nose-scale-horiz-decr", "value": 0.2}, {"target": "mouth-cupidsbow-incr", "value": 0.35},
                    {"target": "l-cheek-volume-incr", "value": 0.2}, {"target": "r-cheek-volume-incr", "value": 0.2}],
        "eyebrows": "eyebrow010", "hair_style": "wavy", "hair_colour": "#0c0a10", "tilak": "urdhva",
        "crown_kind": "krishna", "garland": True, "long_hair": True,
    },
    "sarathi": {
        "phenotype": {"gender": 1.0, "age": 0.6, "muscle": 0.55, "weight": 0.5, "proportions": 0.6, "height": 0.5,
                      "cupsize": 0.5, "firmness": 0.5, "race": {"asian": 0.5, "caucasian": 0.3, "african": 0.2}},
        "skin": "middleage_asian_male", "hair": "short02",
        "tone": {"hsv": (0.49, 1.05, 0.72), "tint": None, "amount": 0.0},
        "cloth": "#e9e0cc", "shawl": "#b5652a", "headwear": "turban",
    },
}
LOOK = json.loads(argv[argv.index("--look") + 1]) if "--look" in argv else LOOKS[WHO]
LOOK.setdefault("turban", "#e4d6b8")
LOOK.setdefault("beard", None)
LOOK.setdefault("hair_colour", None)
V2 = LOOK.get("costume") == 2  # the redesign: costume.py's pieces, as on the archers

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
kit.actor_rig(scene)
dress = bpy.data.collections.new("dress")
scene.collection.children.link(dress)

body, arm, extras = human.make_human(LOOK["phenotype"], LOOK["skin"], hair=LOOK["hair"], eyebrows=LOOK.get("eyebrows", "eyebrow001"),
                                     targets=LOOK.get("targets"))
tone = LOOK["tone"]
human.tint_images(body, hsv=tone["hsv"], tint=tone["tint"], tint_amount=tone["amount"])
rest = human.rest_positions(body)
bones = human.dominant_bones(body, arm)
skin_bones = costume.solid_bones(body, bones) if V2 else bones
HEIGHT = max(p.z for p in rest)
U = HEIGHT / 1.98  # MPFB heights below are for a 1.98-unit man


def kind(name):
    return name.rsplit("_", 1)[0] if name and name.endswith(("_l", "_r")) else name


TORSO = {"pelvis", "spine_01", "spine_02", "spine_03", "clavicle"}
human.vertex_group(body, "dress.dhoti", {i for i, b in enumerate(bones) if kind(b) in {"pelvis", "thigh", "calf"} and rest[i].z < 1.1 * U})
# The uttariya: a band of silk from the left shoulder across the chest to the right hip.
a0, a1 = Vector((0.16, 0, 1.56)), Vector((-0.14, 0, 1.08))
a0.z *= U
a1.z *= U
axis = (a1 - a0).normalized()
human.vertex_group(body, "dress.shawl", {
    i for i, b in enumerate(bones)
    if kind(b) in TORSO and rest[i].y < 0.02 and (rest[i] - a0 - axis * (rest[i] - a0).dot(axis)).xz.length < 0.085 * U
})
cloth = kit.cloth("cloth", srgb(LOOK["cloth"]), roughness=0.5)  # silk sheen
shawl_mat = kit.cloth("shawl", srgb(LOOK["shawl"]), roughness=0.55)
dhoti = human.shell(body, "dhoti", "dress.dhoti", 0.03, 0.008, cloth)
trim = kit.gold("gold")
if V2:  # the uttariya, in folds with a gold border, its end down his back
    zari = kit.gold("zari")
    drape, drape_end = costume.uttariya(body, arm, rest, skin_bones, {"pelvis", "spine_01", "spine_02", "spine_03", "clavicle_l", "clavicle_r"},
                                        kit.cloth("shawl", srgb(LOOK["shawl"]), roughness=0.55), zari, dress, HEIGHT)
    shawl = [*drape, *drape_end]
else:
    shawl = [human.shell(body, "shawl", "dress.shawl", 0.014, 0.006, shawl_mat)]

head_pts = [rest[i] for i, b in enumerate(bones) if b == "head"]
hair = extras.get(LOOK["hair"])
if V2 and LOOK.get("hair_colour"):
    for o in (hair, extras.get(LOOK.get("eyebrows", "eyebrow001"))):
        if o:
            costume.tint_hair(o, LOOK["hair_colour"], amount=0.92)
if V2 and hair and LOOK.get("hair_style") == "wavy":
    end = human.bone_point(arm, "clavicle_l", 0.5).z - (0.16 if LOOK.get("long_hair") else 0.06) * U  # Krishna's fall past his shoulders
    costume.wave_hair(hair, arm, HEIGHT, end, sum(head_pts, Vector()) / len(head_pts), amp=0.016 if LOOK.get("long_hair") else 0.012)
hair_pts = human.rest_positions(hair) if hair else []
top = max(p.z for p in head_pts + hair_pts)
ring_z = top - 0.075 * U


def girth(points, z, dz=0.02):
    near = [p for p in points if abs(p.z - z) < dz]
    xs, ys = [p.x for p in near], [p.y for p in near]
    return Vector(((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, z)), (max(xs) - min(xs)) / 2, (max(ys) - min(ys)) / 2


centre, sx, sy = girth(head_pts + hair_pts, ring_z)
worn = []
hair_rgb = srgb(LOOK["hair_colour"] or "#1c120c")
if LOOK["headwear"] == "mukut":
    if V2:
        worn += costume.crown(LOOK.get("crown_kind", "mukut"), arm, centre, sx, sy, ring_z, dress, HEIGHT, metal=trim, hair_colour=hair_rgb)
    else:
        profile = [(1.02, -0.01), (1.1, 0.025), (1.04, 0.045), (0.95, 0.055), (1.0, 0.08), (0.84, 0.095), (0.88, 0.125),
                   (0.64, 0.14), (0.68, 0.17), (0.4, 0.19), (0.2, 0.21), (0.26, 0.23), (0.1, 0.255), (0.02, 0.27)]
        worn.append(human.lathe("crown", profile, centre, sx, sy, trim, dress))
    FACE = Vector((-0.766, -0.643, 0))  # MPFB direction that faces the camera once he is turned three-quarters
    if V2:
        # His peacock feather, tucked into the crown above the ear on the side toward the camera,
        # leaning out, its eye beside the crown's crest.
        foot = Vector((centre.x - sx * 0.75, centre.y - sy * 0.65, ring_z + 0.06 * U))
        worn += costume.peacock_feather(foot, (-0.3, -0.05, 1.0), FACE, HEIGHT, dress, length=0.32)
    else:
        # The peacock feather, rising from the crown: a long vane with its eye, facing the camera.
        L, W = 0.38 * U, 0.075 * U
        side = []
        for k in range(13):
            t = k / 12
            w = W * math.sin(math.pi * min(1.0, t**0.85)) ** 0.6 * (0.35 + 0.65 * t)
            side.append((w / 2, t * L))
        outline = [(-x, z) for x, z in side] + [(x, z) for x, z in reversed(side)]
        green = kit.plain("feather_green", (0.04, 0.2, 0.1), roughness=0.35)
        vane = kit.extrude_outline("feather_vane", outline, -0.002, 0.002, green, dress)
        base = centre + Vector((-sx * 0.15, sy * 0.1, 0.12 * U))
        vane.rotation_euler = (0, math.radians(8), math.radians(-50))
        vane.location = base
        bpy.context.view_layer.update()
        vane.data.transform(vane.matrix_basis)
        vane.matrix_basis.identity()
        worn.append(vane)
        along = Vector((0, 0, 1))
        along.rotate(Euler((0, math.radians(8), math.radians(-50))))
        eye_c = base + along * 0.78 * L + FACE * 0.006
        for r, col, k in ((0.03, (0.03, 0.25, 0.14), 0), (0.022, (0.6, 0.42, 0.06), 1), (0.015, (0.02, 0.1, 0.5), 2), (0.008, (0.01, 0.01, 0.05), 3)):
            disc = human.torus(f"feather_eye_{k}", eye_c + FACE * 0.002 * k, r * U * 0.5, r * U * 0.5, FACE,
                               kit.plain(f"feather_{k}", col, roughness=0.3), dress)
            worn.append(disc)
    if not V2:  # the kit's crown carries its own stones
        jewel = human.torus("crown_jewel", Vector((centre.x, centre.y - sy * 1.05, ring_z + 0.04 * U)), 0.012, 0.009, (0, -1, 0),
                            kit.plain("emerald", (0.02, 0.3, 0.12), roughness=0.15), dress)
        worn.append(jewel)
elif LOOK["headwear"] == "crown" and V2:
    worn += costume.crown(LOOK.get("crown_kind", "mukut"), arm, centre, sx, sy, ring_z, dress, HEIGHT, metal=trim, hair_colour=hair_rgb)
elif LOOK["headwear"] == "crown":
    # A king driving (Shalya): a plain domed mukut with a ruby, no feather.
    profile = [(1.02, -0.01), (1.06, 0.03), (1.0, 0.07), (0.86, 0.12), (0.62, 0.16), (0.34, 0.19), (0.12, 0.21), (0.04, 0.24)]
    worn.append(human.lathe("crown", profile, centre, sx, sy, trim, dress))
    worn.append(human.torus("crown_jewel", Vector((centre.x, centre.y - sy * 1.04, ring_z + 0.035)), 0.012, 0.009, (0, -1, 0),
                            kit.plain("ruby", (0.5, 0.02, 0.04), roughness=0.15), dress))
else:
    profile = [(1.06, -0.035), (1.2, -0.01), (1.3, 0.03), (1.28, 0.065), (1.16, 0.095), (0.9, 0.115), (0.5, 0.125), (0.05, 0.128)]
    wrap = kit.cloth("turban", srgb(LOOK["turban"]), roughness=0.85)
    folds = wrap.node_tree.nodes.new("ShaderNodeTexWave")  # the wound cloth
    folds.bands_direction = "Z"
    folds.inputs["Scale"].default_value = 14
    folds.inputs["Distortion"].default_value = 4
    bump = wrap.node_tree.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.5
    wrap.node_tree.links.new(folds.outputs["Fac"], bump.inputs["Height"])
    wrap.node_tree.links.new(bump.outputs["Normal"], wrap.node_tree.nodes["Principled BSDF"].inputs["Normal"])
    turban = human.lathe("turban", profile, centre + Vector((0, 0, -0.01)), sx, sy, wrap, dress)
    worn.append(turban)
# A short beard grown out of the face along the jaw, cheeks and lip (as on the archers; MPFB has none).
beard = []
if V2:
    beard_mat = kit.plain("beard_hair", hair_rgb, roughness=0.62)
    if LOOK["beard"]:
        beard.append(costume.full_beard(body, arm, rest, skin_bones, HEIGHT, beard_mat, dress, LOOK["beard"]))
    if LOOK.get("moustache"):
        beard += costume.moustache(body, arm, rest, skin_bones, beard_mat, HEIGHT, dress, style=LOOK["moustache"])
    if LOOK.get("tilak"):
        beard += costume.tilak(arm, rest, skin_bones, HEIGHT, dress, LOOK["tilak"])
elif LOOK["beard"]:
    face = [p for p in head_pts if p.y < centre.y - sy * 0.3]
    jaw_z = min(p.z for p in face)
    lip_z = jaw_z + 0.26 * (top - jaw_z)
    grown = {i for i, b in enumerate(bones)
             if b in {"head", "neck_01"} and jaw_z - 0.02 <= rest[i].z <= lip_z and rest[i].y < centre.y + sy * 0.15}
    human.vertex_group(body, "dress.beard", grown)
    beard.append(human.shell(body, "beard", "dress.beard", 0.008, 0.012, kit.strands("beard", srgb(LOOK["hair_colour"] or "#1c120c"))))
for o in worn:
    human.skin_to_bone(o, arm, "head")

neck = human.bone_point(arm, "neck_01")
jewels = []
if V2:
    fine_gold = costume.filigree(kit.gold("fine_gold"), 260, 0.2)
    jewels += costume.bajuband(arm, rest, skin_bones, fine_gold, trim, costume.jewel("emerald", (0.02, 0.3, 0.12)), costume.pearl("arm_pearl"), dress, HEIGHT)
    jewels += costume.kada(arm, rest, skin_bones, fine_gold, trim, dress, HEIGHT)
    jewels += costume.kundala(arm, trim, costume.jewel("kundala_ruby", (0.45, 0.02, 0.04)), dress, HEIGHT)
    if LOOK.get("garland"):  # heavy layered gold necklaces, and the Vaijayanti of white jasmine and red flowers
        jewels += costume.haar(arm, rest, skin_bones, fine_gold, dress, HEIGHT, strands=4, pendant_mat=costume.jewel("pendant_emerald", (0.02, 0.3, 0.12)), over=0.012)
        # A short, close string of white jasmine, and the long Vaijayanti of red and saffron flowers.
        jewels += costume.garland(arm, rest, skin_bones, dress, HEIGHT, colours=((0.88, 0.87, 0.82), (0.8, 0.79, 0.72)), bead=0.012, drop=0.26, name="jasmine", n=50)
        jewels += costume.garland(arm, rest, skin_bones, dress, HEIGHT, colours=((0.6, 0.03, 0.03), (0.85, 0.3, 0.03)), bead=0.018, drop=0.46, name="vaijayanti", n=40)
elif WHO == "krishna":
    jewels.append(human.skin_to_bone(human.torus("necklace", neck + Vector((0, -0.02, -0.06)), 0.085, 0.009, (0, -0.4, 1), trim, dress, sy=1.12), arm, "spine_03"))
    # Vaijayanti garland: a long loop of flowers to the waist.
    flowers = kit.plain("garland", (0.75, 0.16, 0.05), roughness=0.7)
    g = human.torus("garland", neck + Vector((0, -0.09, -0.25 * U)), 0.16, 0.022, (0, -0.15, 1), flowers, dress, sx=0.78, sy=0.6)
    jewels.append(human.skin_to_bone(g, arm, "spine_03"))
for side, sgn in (("l", 1), ("r", -1)) if not V2 else ():
    p0, p1 = human.bone_point(arm, f"upperarm_{side}", 0), human.bone_point(arm, f"upperarm_{side}", 1)
    jewels.append(human.skin_to_bone(human.torus(f"armlet_{side}", p0.lerp(p1, 0.38), 0.05, 0.008, p1 - p0, trim, dress), arm, f"upperarm_{side}"))
    f0, f1 = human.bone_point(arm, f"lowerarm_{side}", 0), human.bone_point(arm, f"lowerarm_{side}", 1)
    jewels.append(human.skin_to_bone(human.torus(f"bracelet_{side}", f0.lerp(f1, 0.86), 0.034, 0.007, f1 - f0, trim, dress), arm, f"lowerarm_{side}"))
    ear = human.bone_point(arm, "head") + Vector((0.074 * sgn, 0.0, 0.0))
    jewels.append(human.skin_to_bone(human.torus(f"kundala_{side}", ear, 0.016, 0.004, (1, 0, 0), trim, dress), arm, "head"))

# ── Into the game: seated at the front of the car, three-quarters to the camera ──
S = 1.25 / HEIGHT
HIPS = Vector((0.24, 0.0, 0.54))
human.place(arm, 90 - 40, S, "pelvis", HIPS)
mw = arm.matrix_world

# Hands forward at the rail with the reins; the whip rising from the right hand.
def empty(name, loc=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    e.location = loc
    dress.objects.link(e)
    return e


sh_l = mw @ arm.data.bones["upperarm_l"].head_local
sh_r = mw @ arm.data.bones["upperarm_r"].head_local
hand_l = empty("ik.hand_l", Vector((HIPS.x + 0.2, sh_l.y - 0.02, 0.8)))
hand_r = empty("ik.hand_r", Vector((HIPS.x + 0.17, sh_r.y + 0.02, 0.79)))
pole_l = empty("ik.pole_l", sh_l + Vector((-0.2, 0.3, -0.35)))
pole_r = empty("ik.pole_r", sh_r + Vector((-0.2, -0.3, -0.35)))
human.ik(arm, "lowerarm_l", hand_l, pole_l, math.radians(-90))
human.ik(arm, "lowerarm_r", hand_r, pole_r, math.radians(-90))
human.curl(arm, "l", 80, thumb=35)
human.curl(arm, "r", 80, thumb=35)
# Leaning a little forward over the reins; the head level, toward the horses.
human.rotate_world(arm, "spine_02", human.world_rot((0, 1, 0), 6))
human.rotate_world(arm, "head", human.world_rot((0, 1, 0), -4))
bpy.context.view_layer.update()

leather = kit.plain("rein_leather", (0.09, 0.045, 0.02), roughness=0.6)
whip_root = hand_r.location + Vector((0.01, -0.01, 0.0))
whip_tip = whip_root + Vector((0.07, 0.0, 0.36))  # up and forward, clear of his face
whip = kit.rod("whip", whip_root, whip_tip, 0.006, kit.wood("whip_wood", colour=(0.3, 0.17, 0.08)), dress, taper=0.5)
lash_pts = [whip_tip + Vector((0.035 * k, 0, 0.012 * k - 0.008 * k * k)) for k in range(5)]
lash = [kit.rod(f"lash_{k}", a, b, 0.0035, leather, dress, segments=6) for k, (a, b) in enumerate(zip(lash_pts, lash_pts[1:]))]
reins = empty("anchor.body.reins", (hand_l.location + hand_r.location) / 2 + Vector((0.025, 0, 0.0)))
pivot = empty("pivot.body")

# Cut off below the rail: the car hides him there.
RAIL_Z = 0.72
for o in [body, dhoti, *shawl, *beard, *extras.values(), *worn, *jewels]:
    human.cut_below(o, RAIL_Z)

c = kit.part("body", scene)
for o in [body, dhoti, *shawl, *beard, *extras.values(), *worn, *jewels, whip, *lash, reins, pivot, arm, hand_l, hand_r, pole_l, pole_r]:
    if o.name not in c.objects:
        c.objects.link(o)
for lc in bpy.context.view_layer.layer_collection.children:
    lc.exclude = not lc.name.startswith("part.")
for o in list(scene.collection.objects):
    if o.type != "LIGHT":
        scene.collection.objects.unlink(o)
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print("saved", OUT, WHO)
