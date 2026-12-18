"""
An archer on his chariot, for tools/blender/render_parts.py.

  blender -b --factory-startup -P tools/blender/archer.py -- <out.blend> --who <archer> [--look <json>]

His look (build, hair, beard, crown, armour, bow and colours) comes as JSON
from tools/blender/looks.ts (`npm run art -- archer-<id>` passes it); the
two looks below are kept for running this script by hand.

A rigged MPFB human (CC0 MakeHuman assets), dressed here: kavacha (armour),
kamarbandh (sash) and dhoti, necklace, armlets, bracelets and kundala,
crown, quiver; and his bow. Turned three-quarters toward the camera, head
in profile along his aim, as Indian painting shows an archer.

Two parts, in the game's local space (origin on the ground under the
chariot centre, facing +X):

  body  the torso, legs (cut below the chariot floor), armour and dress:
        still; the game leans it about the hips when he is hit or falls.
  aim   arms, head and bow, one frame per aim angle × draw stage
        (src/game/duel/render/aim-grid.json), pivoting on the aim pivot.
        The torso is a holdout, so the far arm passes behind it. Anchors
        per frame: the bow tips and the nock at rest and at full draw; the
        game draws the string (and the nocked arrow) live between them.

With --fall, one part instead (plan I7), for its own atlas:

  fall  his death, the whole archer, FALL_FRAMES frames at 24 fps from
        his idle stance: the arrow throws him back, the bow slips from his
        hand onto the car floor, his right hand goes to the wound, his knees
        buckle and he sinks behind the rail, back against the banner staff,
        his head dropping to his chest, with a small settle. Thrown back,
        away from his charioteer, who is never touched. Everything below
        the car floor is cut. Anchors per frame: pelvis, chest and head,
        for the arrow that felled him and the camera.
"""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.append(os.path.dirname(__file__))
import costume  # noqa: E402
import human  # noqa: E402
import kit  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1 :]
OUT = argv[0]
WHO = argv[argv.index("--who") + 1] if "--who" in argv else "arjuna"
# --fall: build only his death (the "fall" part, its own atlas archer-<id>-fall) instead of body and aim.
FALL = "--fall" in argv

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
with open(os.path.join(ROOT, "src/game/duel/render/aim-grid.json")) as fh:
    GRID = json.load(fh)


def srgb(hexstr):
    """'#rrggbb' → linear RGB."""
    c = [int(hexstr[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


LOOKS = {
    # Colours from src/game/data/archers.ts (robe, trim), so each reads as himself in either art.
    "arjuna": {
        "phenotype": {"gender": 1.0, "age": 0.42, "muscle": 0.82, "weight": 0.45, "proportions": 0.9, "height": 0.75,
                      "cupsize": 0.5, "firmness": 0.5, "race": {"asian": 0.5, "caucasian": 0.3, "african": 0.2}},
        "skin": "young_asian_male", "hair": "long01", "tone": (0.49, 1.1, 0.78),
        "robe": "#2f5fa8", "trim": "#e3b53c", "armour": "gold", "crown": "kirita", "bow": "gandiva",
    },
    "susharma": {
        "phenotype": {"gender": 1.0, "age": 0.72, "muscle": 0.6, "weight": 0.62, "proportions": 0.7, "height": 0.6,
                      "cupsize": 0.5, "firmness": 0.5, "race": {"asian": 0.5, "caucasian": 0.3, "african": 0.2}},
        "skin": "middleage_asian_male", "hair": "short02", "tone": (0.49, 1.05, 0.75),
        "robe": "#7b241c", "trim": "#dfb24a", "armour": "bronze", "crown": "mukut", "bow": "horn",
    },
}
LOOK = json.loads(argv[argv.index("--look") + 1]) if "--look" in argv else LOOKS[WHO]
LOOK.setdefault("beard", None)
LOOK.setdefault("gem", False)
LOOK.setdefault("hair_colour", None)
# The redesigned costume (docs/CHARACTER_PLAN.md): kavacha with shoulder guards, uttariya, haar, the new crowns.
V2 = LOOK.get("costume") == 2

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
kit.actor_rig(scene)
dress = bpy.data.collections.new("dress")
scene.collection.children.link(dress)

# ── The man ─────────────────────────────────────────────────────────────────
body, arm, extras = human.make_human(LOOK["phenotype"], LOOK["skin"], hair=LOOK["hair"], targets=LOOK.get("targets"), eyebrows=LOOK.get("eyebrows", "eyebrow001"))
human.tint_images(body, hsv=LOOK["tone"])
rest = human.rest_positions(body)
bones = human.dominant_bones(body, arm)
HEIGHT = max(p.z for p in rest)

ARMS = {"upperarm", "lowerarm", "hand", "index", "middle", "ring", "pinky", "thumb"}


def bone_kind(name):
    return name.rsplit("_", 1)[0] if name.endswith(("_l", "_r")) else name


aim_core = {i for i, b in enumerate(bones) if b and (bone_kind(b).split("_")[0] in ARMS or b in {"neck_01", "head"})}
aim_verts = human.grow(body, aim_core, rings=2)  # overlap the torso a little: no seam between the layers
FLOOR_Z = 0.40 * HEIGHT / 1.98  # below the chariot floor: cut
TORSO = {"pelvis", "spine_01", "spine_02", "spine_03", "clavicle_l", "clavicle_r"}
torso_verts = {i for i, b in enumerate(bones) if i not in aim_core and rest[i].z >= FLOOR_Z}
human.vertex_group(body, "layer.aim", aim_verts)
human.vertex_group(body, "layer.torso", torso_verts)


def band(z0, z1, kinds):
    return {i for i, b in enumerate(bones) if b and bone_kind(b) in kinds and z0 <= rest[i].z / HEIGHT * 1.98 <= z1}


human.vertex_group(body, "dress.armour", band(1.08, 1.56, TORSO))
human.vertex_group(body, "dress.sash", band(1.0, 1.1, TORSO | {"thigh"}))
human.vertex_group(body, "dress.dhoti", band(0.42, 1.02, {"pelvis", "thigh", "calf"}))

torso = human.layer(body, "torso", "layer.torso")
upper = human.layer(body, "upper", "layer.aim")

# ── Dress ───────────────────────────────────────────────────────────────────
METALS = {
    "gold": lambda: kit.gold("armour_gold"),
    "bronze": lambda: kit.bronze("armour_bronze"),
    "iron": lambda: kit.plain("armour_iron", (0.3, 0.31, 0.33), metallic=1.0, roughness=0.5),
    "silver": lambda: kit.plain("armour_silver", (0.8, 0.8, 0.78), metallic=1.0, roughness=0.32),
}
if V2:  # bronze read as gold under the warm lights: a deeper copper (the user's call, C9)
    METALS["bronze"] = lambda: kit.plain("armour_bronze", (0.5, 0.2, 0.08), metallic=1.0, roughness=0.38)
metal = METALS[LOOK["armour"]]()
trim = kit.gold("trim_gold")
robe = kit.cloth("robe", srgb(LOOK["robe"]))
sash_mat = kit.cloth("sash", srgb(LOOK["trim"]), roughness=0.6)
v2_body, v2_aim, v2_holdout = [], [], []
skin_bones = costume.solid_bones(body, bones) if V2 else bones
if V2:
    NATURAL = LOOK.get("kavacha") == "natural"  # Karna's, born with him: close to the body, no shoulder guards
    kav_body, kav_aim = costume.kavacha(body, arm, rest, skin_bones, band, TORSO, metal, trim, dress, HEIGHT, pauldrons=not NATURAL, hug=0.006 if NATURAL else 0.012)
    armour = kav_body[0]
    v2_body += kav_body[1:]
    v2_aim += kav_aim
else:
    armour = human.shell(body, "armour", "dress.armour", 0.012, 0.008, metal)
if not V2:  # in the redesign the kamarbandh takes the sash's place, over the dhoti (below)
    sash = human.shell(body, "sash", "dress.sash", 0.022, 0.01, sash_mat)
if V2:
    zari = kit.gold("zari")  # the gold thread woven into a cloth's border
    costume.filigree(zari, 240, 0.15)
    dhoti, dhoti_parts = costume.dhoti(body, arm, rest, skin_bones, robe, zari, dress, HEIGHT)
    v2_body += dhoti_parts
    drape, drape_end = costume.uttariya(body, arm, rest, skin_bones, TORSO, kit.cloth("uttariya", srgb(LOOK.get("uttariya", LOOK["trim"])), roughness=0.7), zari, dress, HEIGHT)
    v2_body += drape + drape_end
    v2_holdout += drape
    gems = [costume.jewel("ruby", (0.45, 0.02, 0.04)), costume.jewel("emerald", (0.02, 0.3, 0.12))]
    fine_gold = costume.filigree(kit.gold("fine_gold"), 260, 0.2)
    sash, belt_parts = costume.kamarbandh(body, arm, rest, skin_bones, fine_gold, trim, gems, costume.pearl("belt_pearl"), dress, HEIGHT, over=0.03 + 0.006 * HEIGHT / 1.98 + 0.005)
    v2_body += belt_parts
    v2_aim += costume.bajuband(arm, rest, skin_bones, fine_gold, trim, gems[1], costume.pearl("arm_pearl"), dress, HEIGHT)
    v2_aim += costume.kada(arm, rest, skin_bones, fine_gold, trim, dress, HEIGHT)
    if LOOK.get("garland"):
        v2_body += costume.garland(arm, rest, skin_bones, dress, HEIGHT)
else:
    dhoti = human.shell(body, "dhoti", "dress.dhoti", 0.03, 0.008, robe)

# Plates on the armour: horizontal bands in the bump.
nt = metal.node_tree
wave = nt.nodes.new("ShaderNodeTexWave")
wave.wave_type, wave.bands_direction = "BANDS", "Z"
wave.inputs["Scale"].default_value = 9.0
wave.inputs["Distortion"].default_value = 1.5
bump = nt.nodes.new("ShaderNodeBump")
bump.inputs["Strength"].default_value = 0.35
nt.links.new(wave.outputs["Fac"], bump.inputs["Height"])
nt.links.new(bump.outputs["Normal"], nt.nodes["Principled BSDF"].inputs["Normal"])
if V2:  # a plate, not lamellar bands: engraved scrollwork instead
    for n in (wave, bump):
        nt.nodes.remove(n)
    if LOOK.get("kavacha") == "natural":  # gold scales with a light of their own, as of the sun
        costume.scales(metal, 70, 0.75, glow=0.3)
    else:
        costume.filigree(metal, 60, 0.08)

head_pts = [rest[i] for i, b in enumerate(bones) if b == "head"]
hair = extras.get(LOOK["hair"])


tint_hair = costume.tint_hair


if hair and LOOK["hair_colour"]:
    tint_hair(hair, LOOK["hair_colour"], amount=0.92 if V2 else 0.8)
brows = extras.get(LOOK.get("eyebrows", "eyebrow001"))
if V2 and brows and LOOK["hair_colour"]:  # MPFB's brows are light brown: as dark as his hair
    tint_hair(brows, LOOK["hair_colour"], amount=0.85)
if hair and V2 and LOOK.get("hair_style") == "wavy":
    # Shoulder-length and wavy (MPFB has no such hair): the long hair drawn up to the shoulders.
    hc = sum(head_pts, Vector()) / len(head_pts)
    costume.wave_hair(hair, arm, HEIGHT, human.bone_point(arm, "clavicle_l", 0.5).z - 0.06 * HEIGHT / 1.98, hc)
hair_pts = human.rest_positions(hair) if hair else []
top = max(p.z for p in head_pts + hair_pts)
ring_z = top - 0.075 * HEIGHT / 1.98


def girth(points, z, dz=0.02):
    near = [p for p in points if abs(p.z - z) < dz]
    xs, ys = [p.x for p in near], [p.y for p in near]
    return Vector(((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, z)), (max(xs) - min(xs)) / 2, (max(ys) - min(ys)) / 2


centre, sx, sy = girth(head_pts + hair_pts, ring_z)
hair_mat = kit.strands("hair_tied", srgb(LOOK["hair_colour"] or "#1c120c"))
CROWNS = {
    # Arjuna's kirita: a tall tiered crown with a finial.
    "kirita": [(1.02, -0.01), (1.1, 0.025), (1.04, 0.045), (0.94, 0.055), (1.0, 0.08), (0.84, 0.095), (0.9, 0.125),
               (0.66, 0.14), (0.72, 0.17), (0.44, 0.185), (0.3, 0.21), (0.18, 0.225), (0.24, 0.245), (0.12, 0.27), (0.02, 0.29)],
    # A king's mukut: lower, domed.
    "mukut": [(1.02, -0.01), (1.06, 0.03), (1.0, 0.07), (0.86, 0.12), (0.62, 0.16), (0.34, 0.19), (0.12, 0.21), (0.04, 0.24)],
    # A prince's band: a gold diadem over the hair, rising a little at the front.
    "band": [(1.02, -0.005), (1.05, 0.012), (1.03, 0.026), (0.9, 0.03), (0.02, 0.031)],
    # A warrior's helm of iron: a close dome with a short spike.
    "helm": [(1.04, -0.03), (1.06, 0.01), (0.98, 0.06), (0.78, 0.11), (0.5, 0.145), (0.16, 0.16), (0.06, 0.2), (0.01, 0.23)],
}
crown_parts = []
# How much bigger than life his sprite is drawn (render_parts.py): MPFB's sliders stop short of a giant.
scene["size"] = float(LOOK.get("size", 1.0))
scene["crown_fit"] = [centre.x, centre.y, centre.z, sx, sy, ring_z, HEIGHT]  # for crown sheets
if V2 and LOOK["crown"] in costume.CROWN_KINDS:
    crown_parts += costume.crown(LOOK["crown"], arm, centre, sx, sy, ring_z, dress, HEIGHT, metal=metal, hair_colour=srgb(LOOK["hair_colour"] or "#1c120c"))
elif LOOK["crown"] == "jata":
    # A brahmin warrior's jata: the hair gathered high in a knot, bound with a gold band.
    top_c = Vector((centre.x, centre.y + sy * 0.1, top - 0.03))
    knot = human.lathe("crown", [(0.62, 0.0), (0.66, 0.03), (0.6, 0.06), (0.44, 0.09), (0.22, 0.11), (0.04, 0.12)], top_c, sx, sy, hair_mat, dress)
    binding = human.torus("crown_band", top_c + Vector((0, 0, 0.022)), 0.62 * (sx + sy) / 2, 0.007, (0, 0, 1), trim, dress, sx=sx / ((sx + sy) / 2), sy=sy / ((sx + sy) / 2))
    crown_parts += [knot, binding]
else:
    mat = metal if LOOK["crown"] == "helm" else trim
    crown_parts.append(human.lathe("crown", CROWNS[LOOK["crown"]], centre, sx, sy, mat, dress))
for o in crown_parts:
    human.skin_to_bone(o, arm, "head")
crown = crown_parts[0]
beard_extra = []  # pieces that follow the head (the aim part)
if LOOK["gem"] and V2:
    beard_extra = costume.mani(arm, rest, skin_bones, HEIGHT, dress)
    jewel = None
elif LOOK["gem"]:
    # Ashwatthama's gem, set in his brow from birth: pale and shining.
    brow = Vector((centre.x, centre.y - sy * 1.02, ring_z - 0.02))
    jewel = human.torus("crown_jewel", brow, 0.011, 0.009, (0, -1, 0), kit.plain("mani", (0.8, 0.9, 1.0), roughness=0.05), dress)
    em = jewel.data.materials[0].node_tree.nodes["Principled BSDF"]
    em.inputs["Emission Color"].default_value = (0.75, 0.88, 1.0, 1)
    em.inputs["Emission Strength"].default_value = 3.0
elif LOOK["crown"] in ("jata", "helm") or (V2 and LOOK["crown"] in costume.CROWN_KINDS):
    jewel = None
else:
    front = Vector((centre.x, centre.y - sy * 1.04, ring_z + 0.035))
    jewel = human.torus("crown_jewel", front, 0.012, 0.009, (0, -1, 0), kit.plain("ruby", (0.5, 0.02, 0.04), roughness=0.15), dress)
if jewel:
    human.skin_to_bone(jewel, arm, "head")

# The beard, modelled (MPFB has none): grown out of the face itself along the
# jaw, cheeks and lip (a shell of the head mesh, so it follows his face), and
# for a long beard a fall of it from the chin to the chest.
beard = list(beard_extra)
if LOOK["beard"]:
    face = [p for p in head_pts if p.y < centre.y - sy * 0.3]
    jaw_z = min(p.z for p in face)
    lip_z = jaw_z + (0.2 if V2 else 0.26) * (top - jaw_z)  # in the redesign, below the lip: his mouth shows, the moustache above it
    grown = {i for i, b in enumerate(bones)
             if b in {"head", "neck_01"} and jaw_z - 0.02 <= rest[i].z <= lip_z and rest[i].y < centre.y + sy * 0.15}
    human.vertex_group(body, "dress.beard", grown)
    beard_mat = hair_mat
    if V2:  # the strand shader's sheen greys a dark beard: a plain matte one, darker like the moustache
        c = srgb(LOOK["hair_colour"] or "#1c120c")
        dark = sum(c) / 3 < 0.2
        beard_mat = kit.plain("beard_hair", tuple(x * (1.0 if dark else 0.92) for x in c), roughness=0.62 if dark else 0.8)
        # Combed strands in the bump: fine vertical bands, wavering.
        bnt = beard_mat.node_tree
        strands = bnt.nodes.new("ShaderNodeTexWave")
        strands.wave_type, strands.bands_direction = "BANDS", "X"
        strands.inputs["Scale"].default_value = 70.0
        strands.inputs["Distortion"].default_value = 6.0
        strands.inputs["Detail"].default_value = 4.0
        bb = bnt.nodes.new("ShaderNodeBump")
        bb.inputs["Strength"].default_value = 0.6
        bnt.links.new(strands.outputs["Fac"], bb.inputs["Height"])
        bnt.links.new(bb.outputs["Normal"], bnt.nodes["Principled BSDF"].inputs["Normal"])
    if V2:  # a full beard from the sideburns, along the jaw, joined to the moustache
        beard.append(costume.full_beard(body, arm, rest, skin_bones, HEIGHT, beard_mat, dress, LOOK["beard"]))
    else:
        beard.append(human.shell(body, "beard", "dress.beard", 0.008, 0.012, beard_mat))
    if LOOK["beard"] == "long" and not V2:
        chin = Vector((centre.x, min(p.y for p in face) + 0.065, jaw_z + 0.03))
        fall = [(0.8, 0.0), (0.95, -0.04), (0.86, -0.09), (0.68, -0.14), (0.45, -0.18), (0.22, -0.21), (0.03, -0.225)]
        tail = human.lathe("beard_fall", fall, chin, sx * 0.56, sy * 0.4, beard_mat, dress)
        human.skin_to_bone(tail, arm, "head")
        beard.append(tail)

if V2 and LOOK.get("tilak"):
    beard += costume.tilak(arm, rest, skin_bones, HEIGHT, dress, LOOK["tilak"])
if LOOK.get("moustache"):
    beard += costume.moustache(body, arm, rest, skin_bones, hair_mat, HEIGHT, dress, style=LOOK["moustache"] if isinstance(LOOK["moustache"], str) else "upturned")
neck = human.bone_point(arm, "neck_01")
if V2:
    haar = costume.haar(arm, rest, skin_bones, trim, dress, HEIGHT, pendant_mat=costume.jewel("pendant_ruby", (0.45, 0.02, 0.04)))
    necklace = haar[0]
    v2_body += haar[1:]
    ear_gold = costume.glowing(kit.gold("kundala_gold"), (1.0, 0.62, 0.22), 0.9) if LOOK.get("kundala_glow") else trim  # Karna's, shining always
    v2_aim += costume.kundala(arm, ear_gold, costume.jewel("kundala_ruby", (0.45, 0.02, 0.04)), dress, HEIGHT)
    if LOOK.get("brahmin"):  # the sacred thread and a mala of rudraksha
        v2_body += costume.yajnopavita(arm, rest, skin_bones, dress, HEIGHT)
        v2_body += costume.garland(arm, rest, skin_bones, dress, HEIGHT, colours=((0.26, 0.11, 0.05), (0.33, 0.15, 0.07)), bead=0.0075, drop=0.3, name="mala", n=60)
    if LOOK.get("eye_band"):
        v2_aim += costume.eye_band(arm, rest, skin_bones, HEIGHT, dress)
else:
    necklace = human.torus("necklace", neck + Vector((0, -0.02, -0.06)), 0.085, 0.009, (0, -0.4, 1), trim, dress, sx=1.0, sy=1.12)
    human.skin_to_bone(necklace, arm, "spine_03")
for side, sgn in (("l", 1), ("r", -1)):
    if V2:
        continue  # bajuband and kada, above
    a0, a1 = human.bone_point(arm, f"upperarm_{side}", 0), human.bone_point(arm, f"upperarm_{side}", 1)
    band_ = human.torus(f"armlet_{side}", a0.lerp(a1, 0.38), 0.05, 0.008, a1 - a0, trim, dress)
    human.skin_to_bone(band_, arm, f"upperarm_{side}")
    f0, f1 = human.bone_point(arm, f"lowerarm_{side}", 0), human.bone_point(arm, f"lowerarm_{side}", 1)
    cuff = human.torus(f"bracelet_{side}", f0.lerp(f1, 0.86), 0.034, 0.007, f1 - f0, trim, dress)
    human.skin_to_bone(cuff, arm, f"lowerarm_{side}")
    if not V2:
        ear = human.bone_point(arm, "head") + Vector((0.074 * sgn, 0.0, 0.0))
        ring_ = human.torus(f"kundala_{side}", ear, 0.016, 0.004, (1, 0, 0), trim, dress)
        human.skin_to_bone(ring_, arm, "head")

# Quiver on the back, over the right shoulder, with fletchings.
leather = kit.plain("leather", (0.16, 0.07, 0.03), roughness=0.55)
q0, q1 = Vector((0.07, 0.15, 1.16)), Vector((-0.13, 0.17, 1.70))
if V2:  # fitted to his body: at fixed heights it stood over a youth's head and sank into a giant's back
    q0, q1 = q0 * (HEIGHT / 1.98), q1 * (HEIGHT / 1.98)
quiver = kit.rod("quiver", q0, q1, 0.045, leather, dress)
human.skin_to_bone(quiver, arm, "spine_03")
feather = kit.cloth("fletch", srgb("#e8e0d0"), roughness=0.7)
axis = (q1 - q0).normalized()
for k in range(6):
    off = Vector((math.cos(k) * 0.025, math.sin(k * 1.7) * 0.02, 0))
    f = kit.rod(f"fletch_{k}", q1 + off - axis * 0.02, q1 + off + axis * 0.07, 0.008, feather, dress, segments=6, taper=0.4)
    human.skin_to_bone(f, arm, "spine_03")

# ── Into the game: three-quarters to the camera, hips on the chariot ────────
S = 1.25 / HEIGHT  # 125 px tall
human.place(arm, 90 - 40, S, "pelvis", (-0.08, 0.0, 0.78))

# ── The aim: arms by IK to the bow and string, head along the aim ──────────
PIVOT = Vector((GRID["pivot"][0] / 100, 0.0, -GRID["pivot"][1] / 100))
BRACE, DRAW = GRID["brace"] / 100, GRID["draw"] / 100
HALF = 0.36  # half the bow's length, braced
mw = arm.matrix_world
shoulder_l = mw @ arm.data.bones["upperarm_l"].head_local
reach = (arm.data.bones["upperarm_l"].length + arm.data.bones["lowerarm_l"].length) * S * 0.94
head_y = (mw @ arm.data.bones["head"].head_local).y
bow_y = shoulder_l.y + 0.01
WRIST = 0.03  # grip centre beyond the wrist


def grip_for(a):
    """Where the bow hand holds the bow at aim angle a (radians, local, negative up): on the aim line, at arm's reach."""
    d = Vector((math.cos(a), 0, -math.sin(a)))
    rel = PIVOT - shoulder_l
    rel.y = 0
    r2 = reach**2 - (bow_y - shoulder_l.y) ** 2
    # |rel + d (L - WRIST)|² = r2
    b = rel.dot(d)
    t = -b + math.sqrt(max(0.0, b * b - (rel.length_squared - r2)))
    return PIVOT + d * (t + WRIST), d


def empty(name):
    e = bpy.data.objects.new(name, None)
    dress.objects.link(e)
    return e


wrist_l, wrist_r = empty("ik.wrist_l"), empty("ik.wrist_r")
pole_l, pole_r = empty("ik.pole_l"), empty("ik.pole_r")
shoulder_r = mw @ arm.data.bones["upperarm_r"].head_local
pole_l.location = shoulder_l + Vector((0.05, 0.3, -0.35))
pole_r.location = shoulder_r + Vector((-0.35, -0.25, 0.1))
human.ik(arm, "lowerarm_l", wrist_l, pole_l, math.radians(-90))
human.ik(arm, "lowerarm_r", wrist_r, pole_r, math.radians(-90))
human.curl(arm, "l", 75, thumb=30)
human.curl(arm, "r", 55, thumb=20)


BOWS = {
    # Arjuna's Gandiva: light wood, gold bands, a red grip.
    "gandiva": {"wood": (0.42, 0.2, 0.07), "grip": srgb("#9a1c1c"), "bands": True},
    # Karna's Vijaya: dark, banded in gold.
    "vijaya": {"wood": (0.2, 0.09, 0.04), "grip": srgb("#2b1a0e"), "bands": True},
    # A horn-and-wood composite bow.
    "horn": {"wood": (0.3, 0.17, 0.08), "grip": (0.12, 0.06, 0.03), "bands": False},
    # A pale bamboo bow.
    "bamboo": {"wood": (0.5, 0.36, 0.16), "grip": (0.14, 0.08, 0.04), "bands": False},
    # Dark ironwood.
    "dark": {"wood": (0.12, 0.07, 0.04), "grip": (0.3, 0.05, 0.04), "bands": False},
}
BOW = BOWS[LOOK["bow"]]


def make_bow(stage, p):
    """The bow at draw stage p, in its own frame: x along the aim from the grip, z along the bow."""
    tip_u = -(BRACE + 0.07 * p)
    flick = 0.035
    amp = -tip_u + flick
    h = HALF - 0.03 * p
    cu = bpy.data.curves.new(f"bow_{stage}", "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = 0.013
    cu.bevel_resolution = 3
    cu.use_fill_caps = True
    sp = cu.splines.new("POLY")
    n = 33
    sp.points.add(n - 1)
    for i in range(n):
        v = -h + 2 * h * i / (n - 1)
        s = abs(v) / h
        sm = max(0.0, min(1.0, (s - 0.72) / 0.28))
        u = -amp * s**1.7 + flick * sm * sm * (3 - 2 * sm)
        sp.points[i].co = (u, 0, v, 1)
        sp.points[i].radius = 1.25 - 0.75 * s
    wood = kit.wood(f"bow_wood_{stage}", colour=BOW["wood"])  # light horn and wood, to read against the ground
    cu.materials.append(wood)
    bow = bpy.data.objects.new(f"bow_{stage}", cu)
    dress.objects.link(bow)
    grip = kit.rod(f"bow_grip_{stage}", Vector((0, 0, -0.045)), Vector((0, 0, 0.045)), 0.016,
                   kit.cloth("grip", BOW["grip"]), dress)
    grip.parent = bow
    for sgn in (1, -1):
        cap = kit.rod(f"bow_tip_{stage}_{sgn}", Vector((tip_u, 0, sgn * (h - 0.02))), Vector((tip_u + 0.004, 0, sgn * (h + 0.006))),
                      0.008, trim, dress, taper=0.5)
        cap.parent = bow
        if BOW["bands"]:  # gold bands along the limbs
            for t in (0.3, 0.6):
                vv = sgn * h * t
                uu = -amp * t**1.7
                gb = kit.rod(f"bow_band_{stage}_{sgn}_{t}", Vector((uu - 0.004, 0, vv - 0.006)), Vector((uu + 0.004, 0, vv + 0.006)), 0.014, trim, dress)
                gb.parent = bow
    return bow, tip_u, h


bows = [make_bow(i, p) for i, p in enumerate(GRID["powers"])]
anchor = {k: empty(f"anchor.aim.{k}") for k in ("tipA", "tipB", "nock0", "nock1")}
pivot_aim = empty("pivot.aim")
pivot_aim.location = PIVOT
pivot_body = empty("pivot.body")

IDLE = None
frame = 1
for ai, deg in enumerate(GRID["angles"]):
    a = math.radians(deg)
    grip, d = grip_for(a)
    n = Vector((math.sin(a), 0, math.cos(a)))
    gy = Vector((grip.x, bow_y, grip.z))
    for si, p in enumerate(GRID["powers"]):
        nock = grip - d * (BRACE + (DRAW - BRACE) * p)
        wrist_l.location = gy - d * WRIST
        wrist_r.location = Vector((nock.x, head_y - 0.05, nock.z)) - d * 0.04 + n * -0.012
        for e in (wrist_l, wrist_r):
            e.keyframe_insert("location", frame=frame)
        for bi, (bow, tip_u, h) in enumerate(bows):
            bow.location = gy
            bow.rotation_euler = (0, a, 0)
            bow.hide_render = bi != si
            bow.keyframe_insert("location", frame=frame)
            bow.keyframe_insert("rotation_euler", frame=frame)
            bow.keyframe_insert("hide_render", frame=frame)
            for c in bow.children:
                c.hide_render = bi != si
                c.keyframe_insert("hide_render", frame=frame)
        bow, tip_u, h = bows[si]
        anchor["tipA"].location = grip + d * tip_u + n * h
        anchor["tipB"].location = grip + d * tip_u - n * h
        anchor["nock0"].location = grip - d * BRACE
        anchor["nock1"].location = grip - d * DRAW
        for e in anchor.values():
            e.keyframe_insert("location", frame=frame)
        # Head and neck: turned from the three-quarter body to profile, pitched with the aim.
        human.rotate_world(arm, "neck_01", human.world_rot((0, 0, 1), 16) @ human.world_rot((0, 1, 0), deg * 0.22))
        human.rotate_world(arm, "head", human.world_rot((0, 0, 1), 24) @ human.world_rot((0, 1, 0), deg * 0.3))
        human.key_pose(arm, frame, {"neck_01", "head"})
        if deg == GRID["angles"][5] and p == 0:
            IDLE = frame
        frame += 1
human.key_pose(arm, 1, {b.name for b in arm.pose.bones if b.name.split("_")[0] in {"index", "middle", "ring", "pinky", "thumb"}})
for o in (wrist_l, wrist_r, *anchor.values(), *[b for b, _, _ in bows]):
    ad = o.animation_data
    if ad and ad.action:
        for fc in getattr(ad.action, "fcurves", []):
            for kp in fc.keyframe_points:
                kp.interpolation = "CONSTANT"

# ── The fall (--fall) ──────────────────────────────────────────────────────
FALL_FRAMES = 32
CAR_FLOOR_Z = 0.30  # LOCAL.chariot.y1: the floor of the car, behind whose front panel he sinks


def world_dir(b):
    """A bone's rest direction (head to tail) in world space."""
    return (mw.to_3x3() @ (arm.data.bones[b].tail_local - arm.data.bones[b].head_local)).normalized()


def turn_to(b, target, parent=Matrix.Identity(3)):
    """The world rotation that turns bone b's rest direction to `target`, given its parent's world turn."""
    return parent.inverted() @ (parent @ world_dir(b)).rotation_difference(Vector(target).normalized()).to_matrix()


def move_world(b, delta):
    """Pose bone b's location so it moves by `delta` (world, BU) from rest."""
    m = (mw.to_3x3() @ arm.data.bones[b].matrix_local.to_3x3())
    arm.pose.bones[b].location = m.inverted() @ Vector(delta)


def turn(b, deg_y, deg_x=0.0):
    """A world turn about Y (in the picture: + leans forward, toward his facing) then X (toward the camera)."""
    return human.world_rot((0, 1, 0), deg_y) @ human.world_rot((1, 0, 0), deg_x)


def pose_fall(f, k):
    """Key the pose at frame f; k holds this key's bone turns (world, from rest) and pelvis move."""
    for b, r in k["turns"].items():
        human.rotate_world(arm, b, r)
    move_world("pelvis", k.get("drop", (0, 0, 0)))
    arm.pose.bones["pelvis"].keyframe_insert("location", frame=f)
    human.key_pose(arm, f, set(k["turns"]))


def simulate_head(f0, idle_neck, idle_head):
    """
    Key the neck and head of the fall frame by frame from physics, not by hand.

    The head is a pendulum on the neck (pivot at the base of the neck, its mass
    at the middle of the skull), carried by the chest as the keys move it. It
    feels gravity and the neck base's acceleration (dropping, the head goes light;
    landing, it is thrown down), and lags the chest's turns (the arrow throws the
    chest back, so the head first stays where it was, then whips back). The neck
    muscles hold it as he is struck, then let go within a few frames; after that
    only the neck's tissues damp it, until it reaches the end of its range, the
    chin on the chest. Rolls to the side the same way, after the chest.
    """
    fps, sub = scene.render.fps, 24
    dt = 1.0 / fps
    rest = arm.data.bones
    scale = mw.to_scale()[0]
    stature = ((rest["head"].tail_local.z - rest["foot_l"].head_local.z) * scale) * 1.06  # BU, the ankle to the crown
    metres = 1.75 / stature  # BU to metres: a man of 1.75 m

    def head_centre():
        pb = arm.pose.bones["head"]
        return mw @ ((pb.head + pb.tail) / 2)

    track = []  # per frame: chest pitch, chest roll, neck base (m)
    for i in range(FALL_FRAMES + 1):
        scene.frame_set(f0 + min(i, FALL_FRAMES - 1))
        up = (mw.to_3x3() @ arm.pose.bones["spine_03"].matrix.to_3x3() @ Vector((0, 1, 0))).normalized()
        base = mw @ arm.pose.bones["neck_01"].head
        if i == 0:
            d = head_centre() - base
            reach = d.length * metres
            # The skull's mass sits in front of the spine (why a sleeper's head nods forward).
            offset = math.atan2(d.x, d.z) - math.atan2(up.x, up.z) + math.atan2(0.025, reach)
        track.append((math.atan2(up.x, up.z), math.atan2(-up.y, up.z), base * metres))

    def at(i, k):
        """Frame i's value k, and its first and second derivative, by finite differences."""
        a, b, c = track[max(0, i - 1)][k], track[i][k], track[min(len(track) - 1, i + 1)][k]
        return b, (c - a) / (2 * dt), (c - 2 * b + a) / (dt * dt)

    g = 9.81
    TONE = 0.3  # s: a dying man's neck holds a moment before it goes
    gyr = 0.09  # the skull's radius of gyration, m
    G = reach / (reach * reach + gyr * gyr)
    FLEX, EXTEND, SIDE = math.radians(50), math.radians(-45), math.radians(35)  # the neck's range from his stance

    def limit(x, v, lo, hi):
        if x > hi:
            return -1500 * (x - hi) - 40 * v
        if x < lo:
            return -1500 * (x - lo) - 40 * v
        return 0.0

    pitch = roll = vp = vr = 0.0
    out = []
    for i in range(FALL_FRAMES):
        chest, _, chest_acc = at(i, 0)
        side, _, side_acc = at(i, 1)
        base = track[i][2]
        prev, nxt = track[max(0, i - 1)][2], track[min(FALL_FRAMES, i + 1)][2]
        acc = (nxt - 2 * base + prev) / (dt * dt)
        out.append((pitch, roll))
        for _ in range(sub):
            t = i * dt
            tone = 300 * math.exp(-t / TONE)  # the neck's muscles, letting go
            k = tone + 3  # what the tissues alone give back
            c = 2 * 0.7 * math.sqrt(k) + 3
            phi = chest + offset + pitch
            psi = side + roll
            # Gravity and the base's acceleration, along the swing (forward +x, up +z).
            swing = G * (-acc.x * math.cos(phi) + (g + acc.z) * math.sin(phi))
            sway = G * (g + acc.z) * math.sin(psi) * math.cos(phi) + G * acc.y * math.cos(psi)
            ap = swing - chest_acc - k * pitch - c * vp + limit(pitch, vp, EXTEND, FLEX)
            ar = sway - side_acc - k * roll - c * vr + limit(roll, vr, -SIDE, SIDE)
            h = dt / sub
            vp += ap * h
            vr += ar * h
            pitch += vp * h
            roll += vr * h
    for i, (p, r) in enumerate(out):
        # Shared by the two joints of the neck: the lower takes a little less.
        for b, idle, share in (("neck_01", idle_neck, 0.45), ("head", idle_head, 0.55)):
            m = mw.to_3x3().normalized() @ rest[b].matrix_local.to_3x3()
            turn_ = human.world_rot((0, 1, 0), math.degrees(p * share)) @ human.world_rot((1, 0, 0), math.degrees(r * share))
            pb = arm.pose.bones[b]
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = (m.inverted() @ turn_ @ m).to_quaternion() @ idle
            pb.keyframe_insert("rotation_quaternion", frame=f0 + i)
    print("chest", " ".join(f"{math.degrees(track[i][0] + offset):.0f}" for i in range(FALL_FRAMES)))
    print("head", " ".join(f"{math.degrees(p):.0f}/{math.degrees(r):.0f}" for p, r in out))


if FALL:
    scene.render.fps = 24
    scene.frame_set(IDLE)
    F0 = frame + 10
    ik_l = arm.pose.bones["lowerarm_l"].constraints[-1]
    ik_r = arm.pose.bones["lowerarm_r"].constraints[-1]
    # Frame 0: his stance at rest (the idle aim), IK on.
    for e in (wrist_l, wrist_r):
        e.keyframe_insert("location", frame=F0)
    for c in (ik_l, ik_r):
        c.influence = 1.0
        c.keyframe_insert("influence", frame=F0)
    human.key_pose(arm, F0, {"neck_01", "head"})
    bow0 = bows[0][0]
    for bi, (bow, _, _) in enumerate(bows):
        bow.hide_render = bi != 0
        bow.keyframe_insert("hide_render", frame=F0)
        for c in bow.children:
            c.hide_render = bi != 0
            c.keyframe_insert("hide_render", frame=F0)
    bow0.keyframe_insert("location", frame=F0)
    bow0.keyframe_insert("rotation_euler", frame=F0)
    idle_neck = arm.pose.bones["neck_01"].rotation_quaternion.copy()
    idle_head = arm.pose.bones["head"].rotation_quaternion.copy()

    # The impact (0.12 s): chest jolts back, head snaps back, the arms fly out of the aim.
    S0 = {b: Matrix.Identity(3) for b in ("pelvis", "spine_01", "spine_02", "spine_03", "thigh_l", "thigh_r", "calf_l", "calf_r")}
    pose_fall(F0, {"turns": S0})
    arm.pose.bones["neck_01"].rotation_quaternion = idle_neck
    arm.pose.bones["head"].rotation_quaternion = idle_head
    human.key_pose(arm, F0, {"neck_01", "head"})

    def key_body(f, pelvis, s1, s2, s3, thigh, calf, drop, roll):
        pose_fall(f, {"turns": {
            "pelvis": turn("pelvis", pelvis), "spine_01": turn("spine_01", s1), "spine_02": turn("spine_02", s2),
            "spine_03": turn("spine_03", s3, roll),
            "thigh_l": turn("thigh_l", thigh), "thigh_r": turn("thigh_r", thigh * 0.85),
            "calf_l": turn("calf_l", calf), "calf_r": turn("calf_r", calf * 0.9),
        }, "drop": drop})

    # (frame, pelvis, spine 1-3, thigh, calf, pelvis drop, chest roll): leaning back is negative.
    # The arrow arches him back; as he goes limp the pelvis rolls back and the spine
    # rounds forward over it, as a body does slumping into a seat. The neck and head
    # are not keyed: simulate_head (below) hangs them from the chest.
    KEYS = [
        (3, -4, -6, -8, -10, 0, 0, (-0.03, 0, 0.0), 0),  # struck: thrown back, arched
        (7, -6, -4, -5, -4, -12, 18, (-0.04, 0, -0.04), 1),  # the knees start to go
        (13, -12, -1, 3, 5, -48, 70, (-0.08, 0, -0.17), 3),  # buckling, sinking, the back rounding
        (19, -20, 4, 8, 10, -78, 105, (-0.12, 0, -0.30), 5),  # down, slumped against the staff
        (23, -24, 6, 10, 12, -84, 110, (-0.13, 0, -0.35), 6),  # lands: the deepest
        (27, -22, 5, 9, 11, -82, 108, (-0.13, 0, -0.33), 6),  # a small settle back up
        (FALL_FRAMES - 1, -24, 6, 10, 12, -84, 110, (-0.13, 0, -0.345), 6),  # still
    ]
    for (df, *k) in KEYS:
        key_body(F0 + df, *k)

    # The arms: out of the aim by IK, then slack (FK): the left hangs, the right goes to the wound.
    wrist_l.location = wrist_l.location + Vector((0.14, 0, 0.12))  # the bow hand flung up and out
    wrist_r.location = wrist_r.location + Vector((-0.12, 0, 0.05))
    for e in (wrist_l, wrist_r):
        e.keyframe_insert("location", frame=F0 + 3)
    for c in (ik_l, ik_r):
        c.keyframe_insert("influence", frame=F0 + 4)
        c.influence = 0.0
        c.keyframe_insert("influence", frame=F0 + 11)
    hang = Vector((0.04, -0.02, -1))  # along his side
    for f in (F0, F0 + 4):  # FK under the IK until it lets go: the rest pose
        for b in ("upperarm_l", "lowerarm_l", "upperarm_r", "lowerarm_r", "hand_l", "hand_r"):
            human.rotate_world(arm, b, Matrix.Identity(3))
        human.key_pose(arm, f, {"upperarm_l", "lowerarm_l", "upperarm_r", "lowerarm_r", "hand_l", "hand_r"})
    for f in (F0 + 11, F0 + FALL_FRAMES - 1):
        ul = turn_to("upperarm_l", hang)
        human.rotate_world(arm, "upperarm_l", ul)
        human.rotate_world(arm, "lowerarm_l", turn_to("lowerarm_l", hang + Vector((0.25, 0, 0.2)), ul))
        # The right hand to his chest: upper arm down and forward, forearm folded up across.
        ur = turn_to("upperarm_r", Vector((0.35, -0.25, -1)))
        human.rotate_world(arm, "upperarm_r", ur)
        human.rotate_world(arm, "lowerarm_r", turn_to("lowerarm_r", Vector((0.25, -0.55, 0.8)), ur))
        human.key_pose(arm, f, {"upperarm_l", "lowerarm_l", "upperarm_r", "lowerarm_r"})
    human.curl(arm, "l", 15, thumb=10)  # the bow hand opens
    human.key_pose(arm, F0 + 4, {b.name for b in arm.pose.bones if b.name.endswith("_l") and b.name.split("_")[0] in {"index", "middle", "ring", "pinky", "thumb"}})

    # The bow slips free and falls, turning, onto the car floor.
    start = bow0.location.copy()
    rot0 = bow0.rotation_euler.copy()
    for df, dx, z, spin in ((4, 0.03, start.z + 0.02, 0.15), (9, 0.08, start.z - 0.2, 0.7), (14, 0.12, CAR_FLOOR_Z + 0.05, 1.45), (16, 0.13, CAR_FLOOR_Z + 0.07, 1.5), (18, 0.13, CAR_FLOOR_Z + 0.05, 1.52)):
        bow0.location = Vector((start.x + dx, start.y, z))
        bow0.rotation_euler = (rot0.x, rot0.y + spin, rot0.z)
        bow0.keyframe_insert("location", frame=F0 + df)
        bow0.keyframe_insert("rotation_euler", frame=F0 + df)

    # Bezier between the fall's keys (the aim's stay constant), with no easing past the ends.
    for o in (arm, wrist_l, wrist_r, bow0):
        ad = o.animation_data
        for fc in getattr(ad.action, "fcurves", []) if ad and ad.action else []:
            for kp in fc.keyframe_points:
                if kp.co.x >= F0:
                    kp.interpolation = "BEZIER" if not fc.data_path.endswith("hide_render") else "CONSTANT"

    simulate_head(F0, idle_neck, idle_head)

    # Anchors on the body, for the deciding arrow and the camera.
    fall_anchors = []
    for name, bone in (("pelvis", "pelvis"), ("chest", "spine_03"), ("head", "head")):
        e = empty(f"anchor.fall.{name}")
        e.parent = arm
        e.parent_type = "BONE"
        e.parent_bone = bone
        e.matrix_world = Matrix.Translation(mw @ arm.data.bones[bone].head_local)
        fall_anchors.append(e)
    scene.render.use_motion_blur = True
    scene.render.motion_blur_shutter = 0.5

# ── Parts ───────────────────────────────────────────────────────────────────
if FALL:
    c_fall = kit.part("fall", scene)
    whole = [torso, armour, sash, dhoti, quiver, necklace, *v2_body, upper, *crown_parts, *([jewel] if jewel else []), *beard,
             *extras.values(), *v2_aim, *[o for o in dress.objects if o.name.startswith(("fletch", "armlet", "bracelet", "bow")) or (not V2 and o.name.startswith("kundala"))]]
    # The mask pass: red where his trunk shows (head, arms, hair and crown black, so whatever
    # passes in front of it hides it), for keeping the blood of his wounds on his trunk.
    trunk = {torso, armour, sash, dhoti, quiver, necklace, *v2_body}
    for o in dict.fromkeys(whole):  # each once
        if o.name not in c_fall.objects:
            c_fall.objects.link(o)
        o["mask"] = (1.0, 0.0, 0.0) if o in trunk else (0.0, 0.0, 0.0)
        if o.type == "MESH" and o.parent is arm:
            human.cut_below(o, CAR_FLOOR_Z)  # nothing shows under the car
    for o in (*fall_anchors, pivot_body, arm, wrist_l, wrist_r, pole_l, pole_r):
        c_fall.objects.link(o)
    c_fall["frames"] = [F0, F0 + FALL_FRAMES - 1]
    c_fall["fps"] = 24
    c_fall["loop"] = False
    c_fall["pad"] = 12  # motion blur reaches past the bounds
    pivot_body.name = "pivot.fall"
    for lc in bpy.context.view_layer.layer_collection.children:
        lc.exclude = not lc.name.startswith("part.")
    for o in list(scene.collection.objects):
        if o.type != "LIGHT":
            scene.collection.objects.unlink(o)
    scene.frame_set(F0)
    bpy.ops.wm.save_as_mainfile(filepath=OUT)
    print("saved", OUT, WHO, "fall frames", F0, F0 + FALL_FRAMES - 1)
    sys.exit(0)

c_body = kit.part("body", scene)
for o in (torso, armour, sash, dhoti, quiver, necklace, *v2_body, *[o for o in dress.objects if o.name.startswith("fletch")]):
    c_body.objects.link(o)
c_body.objects.link(pivot_body)

c_aim = kit.part("aim", scene)
aim_objs = [upper, *crown_parts, *([jewel] if jewel else []), *beard, *extras.values(), *v2_aim,
            *[o for o in dress.objects if o.name.startswith(("armlet", "bracelet", "bow")) or (not V2 and o.name.startswith("kundala"))]]
for o in aim_objs:
    c_aim.objects.link(o)
for o in (torso, armour, sash, quiver, *v2_holdout):
    if o.name not in c_aim.objects:
        c_aim.objects.link(o)
c_aim["holdout"] = ",".join(o.name for o in (torso, armour, sash, quiver, *v2_holdout))
c_aim["frames"] = [1, frame - 1]
c_aim["fps"] = 1
c_aim["loop"] = False
for o in (*anchor.values(), pivot_aim):
    c_aim.objects.link(o)
for c in (c_body, c_aim):  # the rig and its IK targets must be in the view layer to pose the parts
    for o in (arm, wrist_l, wrist_r, pole_l, pole_r):
        c.objects.link(o)
for lc in bpy.context.view_layer.layer_collection.children:
    lc.exclude = not lc.name.startswith("part.")
for o in list(scene.collection.objects):
    if o.type != "LIGHT":  # MPFB's objects: each part shows only its own
        scene.collection.objects.unlink(o)
scene.frame_current = IDLE
scene.frame_set(IDLE)
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print("saved", OUT, WHO, "frames", frame - 1, "idle", IDLE)
