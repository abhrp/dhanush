"""
The redesigned costume (docs/CHARACTER_PLAN.md, steps C1–C7): pieces that
tools/blender/archer.py dresses an archer in when his look asks for
`"costume": 2`. The older costume stays for the others until each is
redone.

The vocabulary is the one shared by Indian painting, temple sculpture and
the stage: a kavacha (breastplate) with shoulder guards and a gold belt, a
pleated dhoti, an uttariya (shoulder cloth) whose end flies behind him,
layered haar (necklaces), kundala (earrings), and a crown of tiers, jewels,
a front plate and side wings.

MPFB space: Z up, the man faces -Y, his left is +X. Every piece is made at
rest and skinned to one bone (or is a shell of the body, which follows it).
"""
import math

import bmesh

from mathutils import Matrix, Vector

import human
import kit


# ── Materials ───────────────────────────────────────────────────────────────
def filigree(mat, scale=180.0, strength=0.25):
    """Raised gold-work in the bump: fine cells and scrolls, for crowns and plates up close."""
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    coord = nt.nodes.new("ShaderNodeTexCoord")
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "DISTANCE_TO_EDGE"
    vor.inputs["Scale"].default_value = scale
    nt.links.new(coord.outputs["Object"], vor.inputs["Vector"])
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type = "RINGS"
    wave.inputs["Scale"].default_value = scale * 0.35
    wave.inputs["Distortion"].default_value = 4.0
    nt.links.new(coord.outputs["Object"], wave.inputs["Vector"])
    mix = nt.nodes.new("ShaderNodeMath")
    mix.operation = "MULTIPLY"
    nt.links.new(vor.outputs["Distance"], mix.inputs[0])
    nt.links.new(wave.outputs["Fac"], mix.inputs[1])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = strength
    bump.inputs["Distance"].default_value = 0.002
    nt.links.new(mix.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def jewel(name, colour):
    m = kit.plain(name, colour, roughness=0.08)
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Transmission Weight"].default_value = 0.4
    p.inputs["Coat Weight"].default_value = 1.0
    return m


def pearl(name="pearl"):
    m = kit.plain(name, (0.86, 0.82, 0.74), roughness=0.25)
    m.node_tree.nodes["Principled BSDF"].inputs["Coat Weight"].default_value = 0.8
    return m


# ── Geometry helpers ────────────────────────────────────────────────────────
def sphere(name, centre, r, mat, collection, segments=12):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=max(6, segments // 2), radius=r)
    bmesh.ops.translate(bm, vec=centre, verts=bm.verts)
    return kit.mesh_object(name, bm, mat, collection)


def placed(obj, origin, axis):
    """Turn a piece made around +Z at the origin so +Z points along `axis`, then move it to `origin` (baked)."""
    rot = Vector((0, 0, 1)).rotation_difference(Vector(axis).normalized()).to_matrix().to_4x4()
    obj.data.transform(Matrix.Translation(origin) @ rot)
    return obj


def girth(points, z, dz=0.015):
    near = [p for p in points if abs(p.z - z) < dz]
    xs, ys = [p.x for p in near], [p.y for p in near]
    return Vector(((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, z)), (max(xs) - min(xs)) / 2, (max(ys) - min(ys)) / 2


def kind_of(bone):
    return bone.rsplit("_", 1)[0] if bone.endswith(("_l", "_r")) else bone


def torso_points(rest, bones, kinds):
    return [rest[i] for i, b in enumerate(bones) if b and kind_of(b) in kinds]


def front_at(points, x, z, dx=0.02, dz=0.015):
    """The body's front surface (least y) near (x, z); the search widens until it finds the body."""
    for grow_ in (1, 2, 4, 8):
        near = [p for p in points if abs(p.z - z) < dz * grow_ and abs(p.x - x) < dx * grow_]
        if near:
            return min(p.y for p in near)
    raise ValueError(f"no body near x={x:.3f} z={z:.3f}")


def solid_bones(body, bones):
    """`bones` with MPFB's hidden helper geometry (eyes, lashes, teeth, tights, skirt) set to None: only the skin."""
    g = body.vertex_groups.get("body")
    if not g:
        return bones
    keep = {v.index for v in body.data.vertices if any(e.group == g.index for e in v.groups)}
    return [b if i in keep else None for i, b in enumerate(bones)]


def group_centre(body, rest, name):
    g = body.vertex_groups.get(name)
    pts = [rest[v.index] for v in body.data.vertices if g and any(e.group == g.index for e in v.groups)]
    return sum(pts, Vector()) / len(pts) if pts else None


def ribbon(name, spine, widths, mat, collection, side=Vector((1, 0, 0))):
    """A strip of cloth along a list of points, `widths` across, facing roughly forward; two-sided."""
    bm = bmesh.new()
    rows = [(bm.verts.new(p - side * w / 2), bm.verts.new(p + side * w / 2)) for p, w in zip(spine, widths)]
    for (a, b), (c, d) in zip(rows, rows[1:]):
        bm.faces.new((a, b, d, c))
    obj = kit.mesh_object(name, bm, mat, collection)
    s = obj.modifiers.new("thick", "SOLIDIFY")
    s.thickness = 0.004
    return obj


# ── C1: the kavacha ─────────────────────────────────────────────────────────
def kavacha(body, arm, rest, bones, band, torso_kinds, metal, trim, collection, H):
    """
    A breastplate that reaches the neck and over the collarbones (no
    straight edge under bare shoulders), a gold rim at the neck, a boss on
    the chest, a gold belt, and layered shoulder guards. Returns
    (body-part objects, aim-part objects).
    """
    u = H / 1.98  # MPFB's metres for a man 1.98 tall
    human.vertex_group(body, "dress.kavacha", band(1.07, 1.66, torso_kinds))
    plate = human.shell(body, "armour", "dress.kavacha", 0.012, 0.008, metal)

    neck = human.bone_point(arm, "neck_01")
    rim = human.torus("kavacha_rim", neck + Vector((0, -0.005, -0.035 * u)), 0.072 * u, 0.008 * u, (0, -0.35, 1), trim, collection, sx=1.05, sy=1.15)
    human.skin_to_bone(rim, arm, "spine_03")

    trunk = torso_points(rest, bones, torso_kinds)
    chest_z = 1.42 * u
    y = front_at(trunk, neck.x, chest_z) - 0.024
    boss = human.torus("kavacha_boss", Vector((neck.x, y, chest_z)), 0.026 * u, 0.007 * u, (0, -1, 0), trim, collection)
    gem = sphere("kavacha_gem", Vector((neck.x, y - 0.004, chest_z)), 0.014 * u, jewel("boss_ruby", (0.45, 0.02, 0.04)), collection)
    for o in (boss, gem):
        human.skin_to_bone(o, arm, "spine_03")

    waist_z = 1.08 * u
    c, sx, sy = girth(trunk, waist_z)
    belt = human.lathe("kavacha_belt", [(1.08, -0.022 * u), (1.12, -0.012 * u), (1.12, 0.012 * u), (1.08, 0.022 * u)], c, sx, sy, filigree(kit.gold("belt_gold"), 220, 0.4), collection)
    clasp = human.torus("kavacha_clasp", Vector((c.x, c.y - sy * 1.14, waist_z)), 0.022 * u, 0.008 * u, (0, -1, 0), trim, collection)
    for o in (belt, clasp):
        human.skin_to_bone(o, arm, "pelvis")

    aim = []
    for side, sgn in (("l", 1), ("r", -1)):
        top = human.bone_point(arm, f"upperarm_{side}", 0.06)
        down = (human.bone_point(arm, f"upperarm_{side}", 1) - human.bone_point(arm, f"upperarm_{side}", 0)).normalized()
        up = (Vector((sgn * 0.55, 0, 1)).normalized() - down * 0.4).normalized()
        # Three lames, each a shallow cap, stepping down the arm and overlapping.
        for k in range(3):
            r = (0.07 + 0.006 * k) * u
            cap = human.lathe(f"pauldron_{side}{k}", [(1.0, 0.0), (0.96, 0.012), (0.8, 0.028), (0.5, 0.04), (0.0, 0.046)], Vector(), r / 1.0, r / 1.0, metal, collection, segments=32)
            placed(cap, top + down * (0.026 * k * u) + up * (0.012 - 0.01 * k) * u, up)
            edge = human.torus(f"pauldron_edge_{side}{k}", Vector(), r, 0.004 * u, (0, 0, 1), trim, collection)
            placed(edge, top + down * (0.026 * k * u) + up * (0.012 - 0.01 * k) * u, up)
            for o in (cap, edge):
                human.skin_to_bone(o, arm, f"upperarm_{side}")
                aim.append(o)
    return [plate, rim, boss, gem, belt, clasp], aim


# ── C2: dhoti and uttariya ──────────────────────────────────────────────────
def dhoti_pleats(rest, bones, robe_mat, border_mat, arm, collection, H):
    """The dhoti's front pleats: a fan of folds from the waist to below the knee, with a gold edge."""
    u = H / 1.98
    z0, z1 = 1.04 * u, 0.5 * u
    c, sx, sy = girth(torso_points(rest, bones, {"pelvis", "spine_01"}), z0)
    y = c.y - sy * 1.05
    bm = bmesh.new()
    n = 9
    rows = []
    for t in (0.0, 0.5, 1.0):
        z = z0 + (z1 - z0) * t
        half = (0.05 + 0.04 * t) * u
        rows.append([bm.verts.new((c.x - half + 2 * half * i / (n - 1), y - (0.012 if i % 2 else 0.0) * u - 0.02 * t * u, z)) for i in range(n)])
    for a, b in zip(rows, rows[1:]):
        for i in range(n - 1):
            bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    pleats = kit.mesh_object("dhoti_pleats", bm, robe_mat, collection)
    pleats.modifiers.new("thick", "SOLIDIFY").thickness = 0.003
    edge = kit.rod("dhoti_border", Vector((c.x + 0.05 * u, y, z0)), Vector((c.x + 0.09 * u, y - 0.02 * u, z1)), 0.006 * u, border_mat, collection)
    for o in (pleats, edge):
        human.skin_to_bone(o, arm, "pelvis")
    return [pleats, edge]


def uttariya(body, arm, rest, bones, torso_kinds, cloth_mat, collection, H):
    """
    The shoulder cloth: across the chest from the left shoulder to the
    right hip (a band of the body, over the armour), and its end falling
    from the left shoulder behind him, lifting in the wind. Body part.
    """
    u = H / 1.98
    trunk = torso_points(rest, bones, torso_kinds | {"clavicle"})
    a = human.bone_point(arm, "clavicle_l", 0.75)
    b = Vector((-0.12 * u, 0, 1.0 * u))
    # Across the front: a ribbon laid on the body (on the armour), from the shoulder to the hip, in soft folds.
    across = Vector((b.x - a.x, 0, b.z - a.z)).normalized()
    side = Vector((-across.z, 0, across.x))
    spine, widths = [], []
    for k in range(15):
        t = k / 14
        x, z = a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t
        y = front_at(trunk, x, z, dx=0.03, dz=0.02) - 0.03 - 0.006 * math.sin(t * 19)
        spine.append(Vector((x, y, z)))
        widths.append((0.1 + 0.03 * t) * u)
    # Over the shoulder: from the front of the collarbone up and over to the back.
    top = human.bone_point(arm, "clavicle_l", 0.75)
    back_y = -front_at([Vector((p.x, -p.y, p.z)) for p in trunk], top.x, top.z, dx=0.04, dz=0.03) + 0.03
    over = [Vector((top.x, back_y - (back_y - spine[0].y) * f, top.z + 0.045 * u * math.sin(math.pi * f))) for f in (0.0, 0.35, 0.7)]
    spine = over + spine
    widths = [0.1 * u] * 3 + widths
    drape = ribbon("uttariya", spine, widths, cloth_mat, collection, side=side)
    human.skin_to_bone(drape, arm, "spine_02")

    # The end: from behind the left shoulder, down his back and out behind, rippling.
    start = Vector((top.x, back_y, top.z - 0.01 * u))
    spine, widths = [], []
    for k in range(13):
        t = k / 12
        spine.append(start + Vector((0.03 * math.sin(t * 5.0) * u, (0.06 + 0.32 * t * t) * u, -0.62 * t * u)))
        widths.append((0.13 - 0.05 * t) * u)
    end = ribbon("uttariya_end", spine, widths, cloth_mat, collection)
    human.skin_to_bone(end, arm, "spine_03")
    return [drape, end]


# ── C3: jewellery ───────────────────────────────────────────────────────────
def haar(arm, rest, bones, gold_mat, collection, H, strands=3, pendant_mat=None, over=0.03):
    """Layered necklaces: a gold collar, a string of pearls, a long chain with a pendant. Body part."""
    u = H / 1.98
    neck = human.bone_point(arm, "neck_01")
    trunk = torso_points(rest, bones, {"spine_02", "spine_03", "clavicle", "neck_01"})
    out = []
    beads = pearl()
    for k in range(strands):
        drop = (0.03 + 0.045 * k) * u
        r = (0.075 + 0.022 * k) * u
        tilt = (0, -0.55 - 0.15 * k, 1)
        # Its lowest point lies `over` in front of the body (on the armour), its back round the neck.
        low_z = neck.z - drop - r * 0.75
        front = front_at(trunk, neck.x, low_z, dz=0.02) - over
        centre = Vector((neck.x, front + r * 1.15 * 0.85, neck.z - drop))
        if k == 1:
            # Pearls: beads round the front half.
            for i in range(26):
                th = math.pi * (0.08 + 0.84 * i / 25)
                p = Vector((r * math.cos(th) * 1.05, -r * math.sin(th) * 1.15, 0))
                rot = Vector((0, 0, 1)).rotation_difference(Vector(tilt).normalized())
                o = sphere(f"haar_pearl_{i}", centre + rot @ p, 0.0065 * u, beads, collection, segments=8)
                human.skin_to_bone(o, arm, "spine_03")
                out.append(o)
        else:
            o = human.torus(f"haar_{k}", centre, r, (0.007 if k == 0 else 0.004) * u, tilt, gold_mat, collection, sx=1.05, sy=1.15)
            human.skin_to_bone(o, arm, "spine_03")
            out.append(o)
    if pendant_mat:
        r = (0.075 + 0.022 * (strands - 1)) * u
        rot = Vector((0, 0, 1)).rotation_difference(Vector((0, -0.55 - 0.15 * (strands - 1), 1)).normalized())
        low_z = neck.z - (0.03 + 0.045 * (strands - 1)) * u - r * 0.75
        low = Vector((neck.x, front_at(trunk, neck.x, low_z, dz=0.02) - over, low_z))
        disc = human.torus("haar_pendant", low + Vector((0, -0.01, -0.012 * u)), 0.016 * u, 0.006 * u, (0, -1, 0.3), gold_mat, collection)
        gem = sphere("haar_pendant_gem", low + Vector((0, -0.014, -0.012 * u)), 0.011 * u, pendant_mat, collection)
        for o in (disc, gem):
            human.skin_to_bone(o, arm, "spine_03")
            out.append(o)
    return out


def kundala(arm, gold_mat, gem_mat, collection, H):
    """Earrings: a gold hoop with a drop. Aim part (they follow the head)."""
    u = H / 1.98
    out = []
    for side, sgn in (("l", 1), ("r", -1)):
        ear = human.bone_point(arm, "head") + Vector((0.074 * sgn * u, 0.004, -0.012 * u))
        hoop = human.torus(f"kundala_{side}", ear, 0.019 * u, 0.0045 * u, (1, 0, 0), gold_mat, collection)
        drop = sphere(f"kundala_drop_{side}", ear + Vector((0, 0, -0.026 * u)), 0.008 * u, gem_mat, collection)
        for o in (hoop, drop):
            human.skin_to_bone(o, arm, "head")
            out.append(o)
    return out


# ── C4: the crown ───────────────────────────────────────────────────────────
TIERS = {
    # Arjuna's kirita: tall, in rings that step in, a lotus bud at the top.
    "kirita": [(1.0, 0.045), (0.92, 0.05), (0.94, 0.07), (0.98, 0.078), (0.8, 0.086), (0.82, 0.104), (0.86, 0.11),
               (0.66, 0.118), (0.68, 0.134), (0.71, 0.14), (0.5, 0.148), (0.52, 0.162), (0.54, 0.167), (0.34, 0.176),
               (0.3, 0.2), (0.2, 0.215)],
}


def crown(kind, arm, centre, sx, sy, ring_z, collection, H, gem_colours=((0.45, 0.02, 0.04), (0.02, 0.3, 0.12))):
    """
    A crown in parts (the caller skins them to the head; aim part): a jewelled band,
    the tiers, a lotus finial, a front plate with a great jewel, and side
    wings over the ears.
    """
    u = H / 1.98
    gold_c = filigree(kit.gold("crown_gold"), 120, 0.2)
    edge = kit.gold("crown_edge")
    gems = [jewel(f"crown_gem_{i}", c) for i, c in enumerate(gem_colours)]
    c0 = Vector((centre.x, centre.y, ring_z))
    out = []
    band = human.lathe("crown", [(1.04, -0.008), (1.08, 0.0), (1.08, 0.045), (1.0, 0.05)], c0, sx, sy, gold_c, collection)
    out.append(band)
    for z in (0.0, 0.045):
        out.append(human.torus(f"crown_bead_{z}", c0 + Vector((0, 0, z)), 1.0, 0.0045 * u, (0, 0, 1), edge, collection, sx=sx * 1.09, sy=sy * 1.09))
    for i in range(10):
        th = 2 * math.pi * i / 10 - math.pi / 2
        p = c0 + Vector((math.cos(th) * sx * 1.1, math.sin(th) * sy * 1.1, 0.0225))
        out.append(sphere(f"crown_gem_{i}", p, 0.0075 * u, gems[i % 2], collection, segments=10))
    tiers = TIERS[kind]
    out.append(human.lathe("crown_tiers", tiers, c0, sx, sy, gold_c, collection))
    top = c0 + Vector((0, 0, tiers[-1][1]))
    out.append(human.lathe("crown_finial", [(0.18, 0.0), (0.24, 0.012), (0.2, 0.03), (0.1, 0.05), (0.0, 0.07)], top, sx, sy, edge, collection, segments=24))

    # The front plate: a pointed arch rising over the band, leaning back with the tiers.
    # Wrapped round the crown's front: a pointed arch, its sides following the band, leaning back with the tiers.
    w, h, cols, rows = 0.6, 0.15 * u, 17, 8  # w: half-width in radians round the band
    bm = bmesh.new()
    grid = []
    for j in range(rows + 1):
        row = []
        for i in range(cols):
            t = i / (cols - 1)
            th = -w + 2 * w * t
            top_h = h * max(0.0, 1 - abs(2 * t - 1) ** 1.6) ** 0.8 + 0.01
            zz = -0.008 + (top_h + 0.008) * j / rows
            lean = 1.12 - 0.35 * (max(0.0, zz) / h) ** 1.4  # draws in toward the tiers as it rises
            row.append(bm.verts.new((centre.x + math.sin(th) * sx * lean, centre.y - math.cos(th) * sy * lean, ring_z + zz)))
        grid.append(row)
    for r0, r1 in zip(grid, grid[1:]):
        for i in range(cols - 1):
            bm.faces.new((r0[i], r0[i + 1], r1[i + 1], r1[i]))
    plate = kit.mesh_object("crown_plate", bm, gold_c, collection)
    plate.modifiers.new("thick", "SOLIDIFY").thickness = 0.003
    out.append(plate)
    gz = ring_z + 0.05 * u
    gy = centre.y - sy * (1.12 - 0.35 * (0.05 * u / h) ** 1.4) - 0.006
    out.append(sphere("crown_great_gem", Vector((centre.x, gy - 0.004, gz)), 0.016 * u, gems[0], collection, segments=14))
    out.append(human.torus("crown_gem_setting", Vector((centre.x, gy, gz)), 0.018 * u, 0.0035 * u, (0, -1, 0.25), edge, collection))

    # Side wings: a fan of three petals over each ear.
    for side, sgn in (("l", 1), ("r", -1)):
        pts = []
        for i in range(13):
            th = math.pi * i / 12
            r = 0.05 * u * (0.75 + 0.25 * abs(math.sin(3 * th)))
            pts.append((r * math.cos(th), r * math.sin(th)))
        wing = kit.extrude_outline(f"crown_wing_{side}", [(0.05 * u, 0.0), *pts, (-0.05 * u, 0.0)], -0.002, 0.002, gold_c, collection, bevel_w=0.001)
        m = Matrix.Translation(Vector((centre.x + sgn * sx * 1.08, centre.y + sy * 0.1, ring_z + 0.01))) @ Matrix.Rotation(math.radians(90), 4, "Z") @ Matrix.Rotation(math.radians(sgn * 12), 4, "Y")
        wing.data.transform(m)
        out.append(wing)
    return out  # archer.py skins the crown's parts to the head


# ── C5: the moustache ───────────────────────────────────────────────────────
def moustache(body, arm, rest, bones, hair_mat, H, width=0.03, depth=0.011):
    """Over the upper lip and down at the corners: a shell of the face, so it follows it. Aim part."""
    u = H / 1.98
    # The nose tip is the face's most forward point; the upper lip lies just under the nostrils.
    face = [rest[i] for i, b in enumerate(bones) if b == "head" and abs(rest[i].x) < 0.012 * u]
    tip = min(face, key=lambda p: p.y)
    top_z, low_z = tip.z - 0.014 * u, tip.z - depth * u - 0.014 * u
    verts = {
        i for i, b in enumerate(bones)
        if b == "head" and rest[i].y < tip.y + 0.045 * u
        and abs(rest[i].x - tip.x) < width * u
        and low_z - 0.5 * abs(rest[i].x - tip.x) <= rest[i].z <= top_z - 0.25 * abs(rest[i].x - tip.x)
    }
    human.vertex_group(body, "dress.moustache", verts)
    return [human.shell(body, "moustache", "dress.moustache", 0.002, 0.0035, hair_mat)]
