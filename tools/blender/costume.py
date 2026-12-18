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
import bpy
from mathutils.kdtree import KDTree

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


def scales(mat, scale=110.0, strength=0.55, glow=0.0):
    """
    Scale armour in a metal's surface: overlapping rounded scales (Voronoi
    cells in the bump), and if `glow`, a light of its own, as of the sun.
    """
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "F1"
    vor.inputs["Scale"].default_value = scale
    ramp = nt.nodes.new("ShaderNodeMath")
    ramp.operation = "POWER"
    ramp.inputs[1].default_value = 0.6
    nt.links.new(vor.outputs["Distance"], ramp.inputs[0])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.invert = True  # each scale domed, its edges sunk
    bump.inputs["Strength"].default_value = strength
    nt.links.new(ramp.outputs[0], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    if glow:
        bsdf.inputs["Emission Color"].default_value = bsdf.inputs["Base Color"].default_value
        bsdf.inputs["Emission Strength"].default_value = glow
    return mat


def glowing(mat, colour, strength):
    """Give a material a light of its own."""
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Emission Color"].default_value = (*colour, 1)
    bsdf.inputs["Emission Strength"].default_value = strength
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


def cloth_strip(name, spine, widths, sides, mat, collection, folds=3.0, depth=0.006, border_mat=None, border_r=0.0025, cols=9, thickness=0.003):
    """
    A strip of cloth along `spine` (points), `widths` across along `sides`
    (unit vectors, one per point), with `folds` soft folds running its
    length and, if border_mat, a gold edge along both sides. Returns
    [strip] or [strip, border].
    """
    bm = bmesh.new()
    grid = []
    for k, (p, w, sd) in enumerate(zip(spine, widths, sides)):
        t = (spine[min(k + 1, len(spine) - 1)] - spine[max(k - 1, 0)]).normalized()
        n = sd.cross(t).normalized()
        row = []
        for i in range(cols):
            s = i / (cols - 1)
            fold = depth * math.sin(math.pi * 2 * folds * s) * math.sin(math.pi * s) ** 0.3
            row.append(bm.verts.new(p + sd * (s - 0.5) * w + n * fold))
        grid.append(row)
    for a, b in zip(grid, grid[1:]):
        for i in range(cols - 1):
            bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    edges = [[v.co.copy() for v in (row[0] for row in grid)], [v.co.copy() for v in (row[-1] for row in grid)]]
    obj = kit.mesh_object(name, bm, mat, collection)
    sm = obj.modifiers.new("thick", "SOLIDIFY")
    sm.thickness = thickness
    obj.modifiers.new("smooth", "SUBSURF").levels = 1
    for poly in obj.data.polygons:
        poly.use_smooth = True
    if border_mat is None:
        return [obj]
    return [obj, open_tube(f"{name}_border", edges, border_r, border_mat, collection)]


def open_tube(name, lines, radius, mat, collection):
    """A round tube along each open line of points, as a mesh."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth, cu.bevel_resolution = radius, 2
    cu.use_fill_caps = True
    for line in lines:
        sp = cu.splines.new("POLY")
        sp.points.add(len(line) - 1)
        for p, co in zip(sp.points, line):
            p.co = (*co, 1.0)
    tmp = bpy.data.objects.new(name + "_curve", cu)
    collection.objects.link(tmp)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    obj = bpy.data.objects.new(name, me)
    collection.objects.link(obj)
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return obj


# ── C1: the kavacha ─────────────────────────────────────────────────────────
def fitted(body, arm, rest, bones, kinds, inside, offset, thickness, name, mat, collection, rim_mat=None, rim_radius=0.004, push=None):
    """
    A plate made to fit: the skin of `kinds` where inside(p) < 0 (at rest,
    with the body's shape), pushed out by `offset`, given `thickness`, and
    its rig weights copied from the nearest skin so it follows the body.
    push(p, normal), if given, moves each point further (folds, looseness).

    Its edges are exact: a face that crosses the boundary is kept, and its
    vertices outside are moved along their edges onto inside(p) = 0. (A
    masked shell of the skin ends on the mesh's stair-stepped edges.)
    """
    cand = {i for i, b in enumerate(bones) if b and kind_of(b) in kinds}
    val = {i: inside(rest[i]) for i in cand}
    faces = [poly.vertices[:] for poly in body.data.polygons if all(v in cand for v in poly.vertices) and any(val[v] < 0 for v in poly.vertices)]
    # Where each outside vertex goes: the mean of the crossings toward the inside vertices of its
    # faces (across the diagonal too, or a quad's far corner would stay out as a spike).
    pull = {}
    for vs in faces:
        for o in vs:
            if val[o] < 0:
                continue
            for i_ in vs:
                if val[i_] < 0:
                    t = val[i_] / (val[i_] - val[o])  # 0 at the inside vertex, 1 at the outside one
                    pull.setdefault(o, []).append(rest[i_].lerp(rest[o], t))
    bm = bmesh.new()
    vmap = {}
    for vs in faces:
        for v in vs:
            if v not in vmap:
                co = sum(pull[v], Vector()) / len(pull[v]) if v in pull else rest[v]
                vmap[v] = bm.verts.new(co)
        try:
            bm.faces.new([vmap[v] for v in vs])
        except ValueError:
            pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
    bm.normal_update()
    for v in bm.verts:
        extra = push(v.co, v.normal) if push else Vector()
        v.co += v.normal * offset + extra
    loops = boundary_loops(bm)
    obj = kit.mesh_object(name, bm, mat, collection)
    s = obj.modifiers.new("thick", "SOLIDIFY")
    s.thickness, s.offset = thickness, 1.0
    follow_skin(obj, body, arm, rest)
    obj.modifiers.move(len(obj.modifiers) - 1, 0)  # deform first, then thicken
    if rim_mat is not None:
        # A rolled rim along every edge, as plate armour is finished.
        rim = tube(f"{name}_rim", [[p + n * thickness * 0.5 for p, n in loop] for loop in loops], rim_radius, rim_mat, collection)
        follow_skin(rim, body, arm, rest)
        return obj, rim
    return obj, None


def boundary_loops(bm):
    """The mesh's open edges, chained into loops of (point, normal)."""
    bm.verts.ensure_lookup_table()
    edges = [e for e in bm.edges if e.is_boundary]
    nxt = {}
    for e in edges:
        a, b = e.verts
        nxt.setdefault(a.index, []).append(b.index)
        nxt.setdefault(b.index, []).append(a.index)
    seen, loops = set(), []
    for start in list(nxt):
        if start in seen:
            continue
        loop, prev, cur = [start], None, start
        seen.add(start)
        while True:
            options = [v for v in nxt[cur] if v != prev and v not in seen]
            if not options:
                break
            prev, cur = cur, options[0]
            seen.add(cur)
            loop.append(cur)
        if len(loop) > 4:
            loops.append([(bm.verts[i].co.copy(), bm.verts[i].normal.copy()) for i in loop])
    return loops


def tube(name, loops, radius, mat, collection):
    """A round tube along each loop of points (closed), as a mesh."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth, cu.bevel_resolution = radius, 2
    for loop in loops:
        sp = cu.splines.new("POLY")
        sp.points.add(len(loop) - 1)
        for p, co in zip(sp.points, loop):
            p.co = (*co, 1.0)
        sp.use_cyclic_u = True
    tmp = bpy.data.objects.new(name + "_curve", cu)
    collection.objects.link(tmp)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    obj = bpy.data.objects.new(name, me)
    collection.objects.link(obj)
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def follow_skin(obj, body, arm, rest):
    """Rig an object made at rest by copying each vertex's weights from the nearest skin."""
    tree = KDTree(len(rest))
    for i, p in enumerate(rest):
        tree.insert(p, i)
    tree.balance()
    names = {g.index: g.name for g in body.vertex_groups}
    deform = {b.name for b in arm.data.bones if b.use_deform}
    src = body.data.vertices
    groups = {}
    for v in obj.data.vertices:
        _, i, _ = tree.find(v.co)
        for e in src[i].groups:
            n = names[e.group]
            if n in deform and e.weight > 0.01:
                g = groups.get(n) or obj.vertex_groups.new(name=n)
                groups[n] = g
                g.add([v.index], e.weight, "REPLACE")
    obj.parent = arm
    obj.matrix_parent_inverse = arm.matrix_world.inverted()
    obj.modifiers.new("rig", "ARMATURE").object = arm
    return obj


def axis_distance(p, a, d):
    """Distance from p to the line through a along unit d, and how far along it p lies."""
    t = (p - a).dot(d)
    return (p - (a + d * t)).length, t


def cylinder(name, a, b, rx, ry, collection, segments=48, up=Vector((0, 0, 1))):
    """A closed elliptical cylinder from a to b (a cutter)."""
    d = (b - a)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segments, radius1=1.0, radius2=1.0, depth=d.length)
    bmesh.ops.scale(bm, vec=Vector((rx, ry, 1.0)), verts=bm.verts)
    rot = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation((a + b) / 2) @ rot, verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    collection.objects.link(o)
    return o


def petal_plate(name, r, h, arc, petals, mat, collection):
    """
    A shoulder plate: part of a dome (`arc` radians round, opening to +X),
    its lower edge cut in `petals` rounded lobes. Made round +Z at the origin.
    """
    bm = bmesh.new()
    cols, rows = 4 * petals + 1, 6
    grid = []
    for j in range(rows + 1):
        t = j / rows  # 0 at the rim, 1 at the crown of the dome
        row = []
        for i in range(cols):
            a = -arc / 2 + arc * i / (cols - 1)
            lobe = 0.18 * max(0.0, math.sin(math.pi * (i / (cols - 1)) * petals)) * (1 - t)
            rr = r * math.cos(t * math.pi / 2 * 0.85) * (1 + 0.05 * (1 - t))
            z = h * math.sin(t * math.pi / 2) - lobe * h
            row.append(bm.verts.new((rr * math.cos(a), rr * math.sin(a), z)))
        grid.append(row)
    for r0, r1 in zip(grid, grid[1:]):
        for i in range(cols - 1):
            bm.faces.new((r0[i], r0[i + 1], r1[i + 1], r1[i]))
    obj = kit.mesh_object(name, bm, mat, collection)
    obj.modifiers.new("thick", "SOLIDIFY").thickness = 0.004
    return obj


def kavacha(body, arm, rest, bones, band, torso_kinds, metal, trim, collection, H, pauldrons=True, hug=0.012):
    """
    A breastplate that reaches the neck and over the collarbones (no
    straight edge under bare shoulders), a gold rim at the neck, a boss on
    the chest, a gold belt, and layered shoulder guards. Returns
    (body-part objects, aim-part objects).
    """
    u = H / 1.98  # MPFB's metres for a man 1.98 tall
    neck = human.bone_point(arm, "neck_01")
    # The plate's edge: a scooped neckline, low in front and high at the back; armholes round each
    # arm; the waist. (A tilted cylinder for the neck scoops the back as deep as the front.)
    n_base = neck + Vector((0, 0.01 * u, 0))
    arms = []
    for side in ("l", "r"):
        s0 = human.bone_point(arm, f"upperarm_{side}", 0.0)
        arms.append((s0, (human.bone_point(arm, f"upperarm_{side}", 1.0) - s0).normalized()))

    def inside(p):
        h = Vector((p.x - n_base.x, (p.y - n_base.y) * 0.85, 0))
        front = max(0.0, -h.y / h.length) if h.length > 1e-6 else 0.0
        cut_z = n_base.z - (0.012 + 0.058 * front ** 1.5) * u
        f = min(0.105 * u - h.length, p.z - cut_z)  # within the neck hole: outside the plate
        for s0, d in arms:
            da, t = axis_distance(p, s0, d)
            if t > -0.045 * u:
                f = max(f, 0.078 * u - da - max(0.0, -t) * 0.6)
        return max(f, 1.04 * u - p.z)  # its foot tucked under the kamarbandh

    plate, plate_rim = fitted(body, arm, rest, bones, torso_kinds | {"clavicle", "neck_01", "upperarm", "thigh"}, inside, hug, 0.006, "armour", metal, collection, rim_mat=trim, rim_radius=0.0045 * u)

    rim = human.torus("kavacha_rim", neck + Vector((0, -0.005, -0.035 * u)), 0.072 * u, 0.008 * u, (0, -0.35, 1), trim, collection, sx=1.05, sy=1.15)
    human.skin_to_bone(rim, arm, "spine_03")

    trunk = torso_points(rest, bones, torso_kinds)
    chest_z = 1.42 * u
    y = front_at(trunk, neck.x, chest_z) - 0.024
    boss = human.torus("kavacha_boss", Vector((neck.x, y, chest_z)), 0.026 * u, 0.007 * u, (0, -1, 0), trim, collection)
    gem = sphere("kavacha_gem", Vector((neck.x, y - 0.004, chest_z)), 0.014 * u, jewel("boss_ruby", (0.45, 0.02, 0.04)), collection)
    for o in (boss, gem):
        human.skin_to_bone(o, arm, "spine_03")

    # The plate's foot goes under the kamarbandh (C3), which is its belt.

    aim = []
    for side, sgn in (("l", 1), ("r", -1)) if pauldrons else ():
        # Shoulder guards: three petal-edged plates over the outside of the shoulder, each lower one
        # tucked under the one above, stepping down the arm (they turn with it).
        s0 = human.bone_point(arm, f"upperarm_{side}", 0.0)
        down = (human.bone_point(arm, f"upperarm_{side}", 1.0) - s0).normalized()
        out_ = Vector((sgn, 0, 0))
        up = (out_ * 0.35 + Vector((0, 0, 1)) - down * 0.55).normalized()
        for k in range(3):
            plate_k = petal_plate(f"pauldron_{side}{k}", (0.078 - 0.004 * k) * u, 0.05 * u, math.radians(200), 5, metal, collection)
            edge_mat = trim
            # +X of the plate (its open side) faces out from the body.
            spin = Matrix.Rotation(math.atan2(0.0, sgn) if sgn > 0 else math.pi, 4, "Z")
            plate_k.data.transform(spin)
            placed(plate_k, s0 + down * (0.012 + 0.03 * k) * u + up * (0.035 - 0.012 * k) * u + out_ * 0.01 * u, up)
            human.skin_to_bone(plate_k, arm, f"upperarm_{side}")
            aim.append(plate_k)
        knob = sphere(f"pauldron_knob_{side}", s0 + up * 0.088 * u + out_ * 0.012 * u, 0.012 * u, edge_mat, collection)
        human.skin_to_bone(knob, arm, f"upperarm_{side}")
        aim.append(knob)
    return [plate, rim, boss, gem, plate_rim], aim


# ── C2: dhoti and uttariya ──────────────────────────────────────────────────
def smooth01(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def dhoti(body, arm, rest, bones, robe_mat, zari_mat, collection, H):
    """
    The dhoti: close at the hips, loose from the thigh down in long
    vertical folds, ending at mid-calf in an uneven hem with a gold (zari)
    border and a rolled edge; its front pleats fall between the legs.
    Returns (dhoti, [border, hem, pleats...]); all body part.
    """
    u = H / 1.98
    legs = {}
    for side in ("l", "r"):
        a = human.bone_point(arm, f"thigh_{side}", 0.0)
        b = human.bone_point(arm, f"calf_{side}", 1.0)
        legs[side] = (a, (b - a).normalized(), 1 if a.x > 0 else -1)

    def leg_of(p):
        side = "l" if p.x > 0 else "r"
        return legs[side]

    def radial(p):
        a, d, sgn = leg_of(p)
        _, t = axis_distance(p, a, d)
        r = p - (a + d * t)
        r.z = 0
        return (r.normalized() if r.length > 1e-6 else Vector((sgn, 0, 0))), sgn

    def theta(p):
        r, sgn = radial(p)
        return math.atan2(r.y, r.x * sgn)

    def push(p, n):
        r, sgn = radial(p)
        # Looseness: none at the hips, most at the knee, a little less at the gathered hem.
        loose = smooth01(0.98 * u, 0.62 * u, p.z) * (1 - 0.15 * smooth01(0.5 * u, 0.3 * u, p.z))
        th = theta(p)
        wave = 0.75 * math.sin(9 * th + p.z / u * 5) + 0.3 * math.sin(4 * th - p.z / u * 3)
        amount = (0.006 + 0.048 * loose) * (1 + 0.8 * loose * wave)
        if r.x * sgn < 0:  # the inner thigh: the legs would cut into each other
            amount *= 0.3
        return r * amount * u

    def hem(p):
        return 0.3 * u + 0.025 * u * math.sin(3 * theta(p) + (1.0 if p.x > 0 else 0.0))

    kinds = {"pelvis", "thigh", "calf"}
    cloth, rim = fitted(body, arm, rest, bones, kinds, lambda p: max(hem(p) - p.z, p.z - 1.03 * u), 0.03, 0.006, "dhoti", robe_mat, collection, rim_mat=zari_mat, rim_radius=0.005 * u, push=push)
    border, _ = fitted(body, arm, rest, bones, kinds, lambda p: max(hem(p) - p.z, p.z - hem(p) - 0.05 * u), 0.034, 0.004, "dhoti_border", zari_mat, collection, push=push)
    border.modifiers.new("smooth", "SUBSURF").levels = 1
    cloth.modifiers.new("smooth", "SUBSURF").levels = 1

    # The front pleats: a fan from the navel to the hem, between and in front of the legs.
    pts = [p for p, b in zip(rest, bones) if b and kind_of(b) in kinds]
    rows, spine, widths, sides = 8, [], [], []
    z0, z1 = 1.0 * u, 0.29 * u
    for k in range(rows + 1):
        t = k / rows
        z = z0 + (z1 - z0) * t
        near = [p.y for p in pts if abs(p.z - z) < 0.03 * u and abs(p.x) < 0.14 * u]
        y = (min(near) if near else spine[-1].y + 0.03 * u) - (0.035 + 0.035 * smooth01(0.95 * u, 0.6 * u, z)) * u
        spine.append(Vector((0.012 * u * math.sin(t * 2.4), y, z)))
        widths.append((0.07 + 0.11 * t) * u)
        sides.append(Vector((1, 0, 0)))
    pleats = cloth_strip("dhoti_pleats", spine, widths, sides, robe_mat, collection, folds=4.5, depth=0.012 * u, cols=19, thickness=0.004)
    # A gold edge down one side of the fan and along its foot.
    foot = [spine[-1] + Vector(((s - 0.5) * widths[-1], -0.004 * u, 0)) for s in (0.0, 0.25, 0.5, 0.75, 1.0)]
    side_edge = [p + Vector((widths[k] / 2, -0.003 * u, 0)) for k, p in enumerate(spine)]
    edge = open_tube("dhoti_pleat_border", [side_edge, foot], 0.004 * u, zari_mat, collection)

    # The kachcha: the end passed between the legs and tucked in at the back, in a few deep folds.
    spine, widths = [], []
    for k in range(7):
        t = k / 6
        z = 1.0 * u + (0.56 * u - 1.0 * u) * t
        near = [p.y for p in pts if abs(p.z - z) < 0.03 * u and abs(p.x) < 0.1 * u]
        y = (max(near) if near else spine[-1].y) + (0.03 + 0.03 * t) * u
        spine.append(Vector((0, y, z)))
        widths.append((0.06 + 0.03 * t) * u)
    tuck = cloth_strip("dhoti_kachcha", spine, widths, [Vector((1, 0, 0))] * len(spine), robe_mat, collection, folds=2.0, depth=0.012 * u, cols=13, thickness=0.004)
    for o in (*pleats, edge, *tuck):
        human.skin_to_bone(o, arm, "pelvis")
    return cloth, [rim, border, *pleats, edge, *tuck]


def uttariya(body, arm, rest, bones, torso_kinds, cloth_mat, border_mat, collection, H):
    """
    The shoulder cloth: across the chest from the left shoulder to the
    right hip (over the armour), in soft folds with a gold border, over the
    shoulder, and its end falling down his back, swinging out behind and
    turning as cloth does. Body part. Returns (drape objects, end objects).
    """
    u = H / 1.98
    trunk = torso_points(rest, bones, torso_kinds | {"clavicle"})
    a = human.bone_point(arm, "clavicle_l", 0.75)
    b = Vector((-0.12 * u, 0, 1.0 * u))
    across = Vector((b.x - a.x, 0, b.z - a.z)).normalized()
    side = Vector((-across.z, 0, across.x))
    spine, widths = [], []
    for k in range(17):
        t = k / 16
        x, z = a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t
        y = front_at(trunk, x, z, dx=0.03, dz=0.02) - 0.032
        spine.append(Vector((x, y, z)))
        widths.append((0.09 + 0.04 * t) * u)
    top = human.bone_point(arm, "clavicle_l", 0.75)
    back_y = -front_at([Vector((p.x, -p.y, p.z)) for p in trunk], top.x, top.z, dx=0.04, dz=0.03) + 0.03
    over = [Vector((top.x, back_y - (back_y - spine[0].y) * f, top.z + 0.045 * u * math.sin(math.pi * f))) for f in (0.0, 0.35, 0.7)]
    spine = over + spine
    widths = [0.09 * u] * 3 + widths
    drape = cloth_strip("uttariya", spine, widths, [side] * len(spine), cloth_mat, collection, folds=2.5, depth=0.011 * u, border_mat=border_mat, border_r=0.0028 * u)
    for o in drape:
        human.skin_to_bone(o, arm, "spine_02")

    # The end: down his back from behind the left shoulder, narrowing, swinging out and turning.
    start = Vector((top.x - 0.01 * u, back_y + 0.005 * u, top.z - 0.01 * u))
    spine, widths, sides = [], [], []
    n = 20
    for k in range(n + 1):
        t = k / n
        # Down his back to the waist, then out behind on the wind in an S, its tip lifting.
        out = 0.3 * smooth01(0.3, 1.0, t) ** 1.2
        spine.append(start + Vector((
            (0.05 * math.sin(t * 5.5) - 0.04 * t) * u,
            (0.02 + out + 0.03 * math.sin(t * 8)) * u,
            (-0.75 * t + 0.25 * out) * u,
        )))
        widths.append((0.1 - 0.03 * t + 0.015 * math.sin(t * 9)) * u)
        twist = 1.1 * t * t + 0.35 * math.sin(t * 7)
        sides.append(Vector((math.cos(twist), math.sin(twist), 0)))
    end = cloth_strip("uttariya_end", spine, widths, sides, cloth_mat, collection, folds=2.0, depth=0.016 * u, border_mat=border_mat, border_r=0.0028 * u)
    # A gold band across its tip.
    tip = spine[-1]
    end.append(open_tube("uttariya_tip", [[tip - sides[-1] * widths[-1] * 0.5, tip, tip + sides[-1] * widths[-1] * 0.5]], 0.005 * u, border_mat, collection))
    for o in end:
        human.skin_to_bone(o, arm, "spine_03")
    return drape, end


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


def limb_radius(rest, bones, bone, a, d, t_at, span):
    """The limb's radius round its bone at `t_at` metres along it (80th percentile of the skin's distances)."""
    ds = []
    for i, b in enumerate(bones):
        if b == bone:
            dist, t = axis_distance(rest[i], a, d)
            if abs(t - t_at) < span:
                ds.append(dist)
    ds.sort()
    return ds[int(len(ds) * 0.8)] if ds else None


def band_ring(name, r, half, swell, mat, collection, origin, axis):
    """A wide ring (a short tube swelling outward in the middle), round `axis` at `origin`."""
    profile = [(r, -half), (r + swell * 0.7, -half * 0.6), (r + swell, 0.0), (r + swell * 0.7, half * 0.6), (r, half), (r - 0.002, half), (r - 0.002, -half)]
    o = human.lathe(name, profile, Vector(), 1.0, 1.0, mat, collection, segments=40)
    return placed(o, origin, axis)


def bead_ring(name, r, bead, count, mat, collection, origin, axis):
    """A ring of `count` beads, radius r, round `axis` at `origin`: one mesh."""
    bm = bmesh.new()
    for k in range(count):
        a = 2 * math.pi * k / count
        m = bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=5, radius=bead)
        bmesh.ops.translate(bm, vec=Vector((r * math.cos(a), r * math.sin(a), 0)), verts=m["verts"])
    o = kit.mesh_object(name, bm, mat, collection)
    return placed(o, origin, axis)


def beads_along(name, points, bead, mat, collection):
    """A bead at each point: one mesh."""
    bm = bmesh.new()
    for p in points:
        m = bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=5, radius=bead)
        bmesh.ops.translate(bm, vec=p, verts=m["verts"])
    return kit.mesh_object(name, bm, mat, collection)


def sag(a, b, depth, n):
    """n points hanging from a to b, `depth` below the line at the middle."""
    return [a.lerp(b, t) + Vector((0, 0, -depth * 4 * t * (1 - t))) for t in (k / (n - 1) for k in range(n))]


def kamarbandh(body, arm, rest, bones, gold_mat, trim, gems, pearl_mat, collection, H, over):
    """
    The jewelled waist belt over the dhoti's top: a gold band with rolled
    edges, a row of set stones, pearl festoons hanging between them, and a
    medallion at the front with a drop. `over`: how far out from the skin
    it lies. Body part. Returns (band, [the rest]).
    """
    u = H / 1.98
    kinds = {"pelvis", "spine_01", "thigh"}
    z0, z1 = 0.975 * u, 1.075 * u  # up under the kavacha's belt: no bare waist between
    # Its top edge slopes in to lie on the kavacha, leaving no hollow under it.
    hug = 0.024
    lift = lambda p, n: n * (over - hug) * smooth01(z1, z1 - 0.03 * u, p.z)  # noqa: E731
    band, rim = fitted(body, arm, rest, bones, kinds, lambda p: max(z0 - p.z, p.z - z1), hug, 0.006, "kamarbandh", gold_mat, collection, rim_mat=trim, rim_radius=0.0045 * u, push=lift)
    out = [rim]
    zc = z0 + 0.4 * (z1 - z0)  # the stones' row, on the band's upright part
    c, _, _ = girth(torso_points(rest, bones, kinds), zc)
    surface = [v.co.copy() for v in band.data.vertices]  # the band's inner face, before its thickness

    def at(phi, z, extra=0.0):
        """On the band's outer face at angle phi round the waist (0 the front, -Y), height z."""
        near = [p for p in surface if abs(p.z - z) < 0.012 * u] or surface
        best = min(near, key=lambda p: abs(math.atan2(p.x - c.x, -(p.y - c.y)) - phi))
        radial = Vector((best.x - c.x, best.y - c.y, 0)).normalized()
        return Vector((best.x, best.y, z)) + radial * (0.006 + extra)

    stones = [math.radians(a) for a in range(-75, 76, 15)]
    for k, phi in enumerate(stones):
        if k == len(stones) // 2:
            continue  # the medallion's place
        g = sphere(f"kamarbandh_stone_{k}", at(phi, zc), 0.0075 * u, gems[k % len(gems)], collection, segments=10)
        g.scale = (1, 1, 1)
        out.append(g)
    setting_ = human.torus("kamarbandh_medallion", at(0, zc, 0.004), 0.017 * u, 0.0045 * u, (0, -1, 0), trim, collection)
    centre_gem = sphere("kamarbandh_medallion_gem", at(0, zc, 0.006), 0.012 * u, gems[0], collection)
    out += [setting_, centre_gem]
    # Pearl festoons between the stones, over the dhoti.
    swags = []
    for a, b in zip(stones, stones[1:]):
        if abs(a) > math.radians(61) or abs(b) > math.radians(61):
            continue
        swags += sag(at(a, z0 + 0.004 * u, 0.006), at(b, z0 + 0.004 * u, 0.006), 0.035 * u, 7)
    out.append(beads_along("kamarbandh_pearls", swags, 0.0045 * u, pearl_mat, collection))
    # The drop: a short chain from the medallion to a pendant over the pleats.
    top = at(0, zc - 0.018 * u, 0.008)
    low = top + Vector((0, -0.006 * u, -0.08 * u))
    out.append(open_tube("kamarbandh_chain", [[top, top.lerp(low, 0.5) + Vector((0, -0.003 * u, 0)), low]], 0.0022 * u, trim, collection))
    out.append(human.torus("kamarbandh_drop", low + Vector((0, 0, -0.012 * u)), 0.011 * u, 0.0035 * u, (0, -1, 0), trim, collection))
    out.append(sphere("kamarbandh_drop_gem", low + Vector((0, -0.002 * u, -0.012 * u)), 0.008 * u, gems[1 % len(gems)], collection))
    out.append(sphere("kamarbandh_drop_pearl", low + Vector((0, 0, -0.031 * u)), 0.006 * u, pearl_mat, collection))
    for o in out:
        if o is not rim:
            human.skin_to_bone(o, arm, "pelvis")
    return band, out


def bajuband(arm, rest, bones, gold_mat, trim, gem_mat, pearl_mat, collection, H, at=0.44):
    """
    Arm bands on the upper arms: a swelling band between beaded rims, and
    on its outer side a set stone with a petal above and below, a finial
    pointing up the arm and a short tassel of pearls. Aim part.
    """
    u = H / 1.98
    out = []
    for side, sgn in (("l", 1), ("r", -1)):
        a0, a1 = human.bone_point(arm, f"upperarm_{side}", 0), human.bone_point(arm, f"upperarm_{side}", 1)
        d, length = (a1 - a0).normalized(), (a1 - a0).length
        centre = a0 + d * length * at
        r = (limb_radius(rest, bones, f"upperarm_{side}", a0, d, length * at, 0.02 * u) or 0.045 * u) + 0.003 * u
        pieces = [band_ring(f"bajuband_{side}", r, 0.011 * u, 0.004 * u, gold_mat, collection, centre, d)]
        for k in (-1, 1):
            pieces.append(bead_ring(f"bajuband_beads_{side}{k}", r + 0.002 * u, 0.0032 * u, 26, trim, collection, centre + d * k * 0.013 * u, d))
        out_ = Vector((sgn, 0, 0))
        out_ = (out_ - d * out_.dot(d)).normalized()
        face = centre + out_ * (r + 0.006 * u)
        pieces.append(human.torus(f"bajuband_setting_{side}", face, 0.012 * u, 0.0035 * u, out_, trim, collection))
        pieces.append(sphere(f"bajuband_gem_{side}", face + out_ * 0.002 * u, 0.0095 * u, gem_mat, collection))
        for k in (-1, 1):  # petals above and below the stone
            pieces.append(sphere(f"bajuband_petal_{side}{k}", face - d * k * 0.02 * u - out_ * 0.002 * u, 0.0065 * u, trim, collection, segments=10))
        tip0 = face - d * 0.026 * u
        pieces.append(kit.rod(f"bajuband_finial_{side}", tip0, tip0 - d * 0.03 * u + out_ * 0.004 * u, 0.006 * u, trim, collection, taper=0.1))
        # The tassel: three short strings of pearls from below the stone, down the arm.
        strings = []
        for k in (-1, 0, 1):
            side_v = d.cross(out_).normalized()
            p0 = face + d * 0.026 * u + side_v * k * 0.007 * u
            strings += [p0 + d * j * 0.008 * u + out_ * 0.001 * u for j in range(4)]
        pieces.append(beads_along(f"bajuband_tassel_{side}", strings, 0.003 * u, pearl_mat, collection))
        for o in pieces:
            human.skin_to_bone(o, arm, f"upperarm_{side}")
        out += pieces
    return out


def kada(arm, rest, bones, gold_mat, trim, collection, H, at=0.86):
    """Wrist cuffs: a wide gold band between rows of beads. Aim part."""
    u = H / 1.98
    out = []
    for side in ("l", "r"):
        a0, a1 = human.bone_point(arm, f"lowerarm_{side}", 0), human.bone_point(arm, f"lowerarm_{side}", 1)
        d, length = (a1 - a0).normalized(), (a1 - a0).length
        centre = a0 + d * length * at
        r = (limb_radius(rest, bones, f"lowerarm_{side}", a0, d, length * at, 0.02 * u) or 0.03 * u) + 0.003 * u
        pieces = [band_ring(f"kada_{side}", r, 0.012 * u, 0.0035 * u, gold_mat, collection, centre, d)]
        for k in (-1, 1):
            pieces.append(bead_ring(f"kada_beads_{side}{k}", r + 0.0015 * u, 0.003 * u, 22, trim, collection, centre + d * k * 0.0135 * u, d))
        for o in pieces:
            human.skin_to_bone(o, arm, f"lowerarm_{side}")
        out += pieces
    return out


def garland(arm, rest, bones, collection, H, colours=((0.95, 0.42, 0.04), (1.0, 0.72, 0.08)), bead=0.0145, drop=0.48, name="garland", n=44):
    """
    A flower garland (marigolds) round the neck, its loop hanging over the
    chest to the waist, over the armour and the uttariya. Body part.
    """
    u = H / 1.98
    neck = human.bone_point(arm, "neck_01")
    trunk = torso_points(rest, bones, {"spine_01", "spine_02", "spine_03", "clavicle", "neck_01"})
    mats = [kit.cloth(f"{name}_bead_{k}", c, roughness=0.85) for k, c in enumerate(colours)]
    pts = [[], []]
    for side, sgn in ((0, 1), (1, -1)):
        for k in range(n):
            t = k / (n - 1)
            x = sgn * 0.085 * u * (1 - t) ** 0.7 + sgn * 0.012 * u * math.sin(math.pi * t)
            z = neck.z - 0.04 * u - (drop * u) * t ** 1.1
            y = front_at(trunk, x, z, dx=0.03, dz=0.02) - 0.06 - 0.012 * u * math.sin(math.pi * t)
            pts[k % 2].append(Vector((x, y, z)))
    out = []
    for k, (ps, m) in enumerate(zip(pts, mats)):
        o = beads_along(f"{name}_{k}", ps, bead * u, m, collection)
        o.modifiers.new("petals", "DISPLACE").strength = bead * 0.28 * u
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
def petal_ring(name, c, rx, ry, z, n, h, mat, collection, lean=0.3, width=0.9, cup=0.25):
    """
    n pointed petals standing up round an ellipse (rx, ry) at height z,
    leaning out by `lean` of their height and cupped: one mesh.
    """
    bm = bmesh.new()
    up = Vector((0, 0, 1))
    for k in range(n):
        a = 2 * math.pi * (k + 0.5) / n
        o = Vector((math.cos(a) * ry, math.sin(a) * rx, 0)).normalized()  # the ellipse's outward normal
        p = Vector((c.x + rx * math.cos(a), c.y + ry * math.sin(a), z))
        t = Vector((-math.sin(a) * rx, math.cos(a) * ry, 0)).normalized()
        w = 2 * math.pi * (rx + ry) / 2 / n * width
        pts = [
            p - t * w / 2,
            p - t * w * 0.42 + up * h * 0.45 + o * lean * h * 0.4,
            p + up * h + o * lean * h,
            p + t * w * 0.42 + up * h * 0.45 + o * lean * h * 0.4,
            p + t * w / 2,
        ]
        mid = p + up * h * 0.38 + o * (lean * h * 0.35 - cup * w * 0.3)
        vs = [bm.verts.new(q) for q in pts]
        m = bm.verts.new(mid)
        for a_, b_ in zip(vs, vs[1:]):
            bm.faces.new((m, a_, b_))
    obj = kit.mesh_object(name, bm, mat, collection)
    obj.modifiers.new("thick", "SOLIDIFY").thickness = 0.0025
    return obj


def bead_ellipse(name, c, rx, ry, bead, count, mat, collection):
    """Beads round an ellipse (rx, ry) in the horizontal plane at c: one mesh."""
    return beads_along(name, [Vector((c.x + rx * math.cos(2 * math.pi * k / count), c.y + ry * math.sin(2 * math.pi * k / count), c.z)) for k in range(count)], bead, mat, collection)


def gem_row(name, c, rx, ry, z, n, r, gems, collection, phase=0.0):
    """n stones round an ellipse at height z, colours alternating: one mesh per colour."""
    out = []
    for g, mat in enumerate(gems):
        bm = bmesh.new()
        for k in range(g, n, len(gems)):
            a = 2 * math.pi * (k + phase) / n
            m = bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=r)
            bmesh.ops.translate(bm, vec=Vector((c.x + rx * math.cos(a), c.y + ry * math.sin(a), z)), verts=m["verts"])
        out.append(kit.mesh_object(f"{name}_{g}", bm, mat, collection))
    return out


def wrapped_plate(name, centre, sx, sy, ring_z, h, top, mat, collection, w=0.6, lean_in=0.35, base=1.12, cols=25, rows=10):
    """
    A plate wrapped round the front of a crown, rising over its band: `top(t)`
    (t 0..1 across) gives its height as a fraction of h; it leans in as it rises.
    Returns (plate, function giving a point on its face at (t, z above ring)).
    """
    bm = bmesh.new()
    grid = []
    for j in range(rows + 1):
        row = []
        for i in range(cols):
            t = i / (cols - 1)
            th = -w + 2 * w * t
            zz = -0.008 + (h * top(t) + 0.008) * j / rows
            lean = base - lean_in * (max(0.0, zz) / h) ** 1.4
            row.append(bm.verts.new((centre.x + math.sin(th) * sx * lean, centre.y - math.cos(th) * sy * lean, ring_z + zz)))
        grid.append(row)
    for r0, r1 in zip(grid, grid[1:]):
        for i in range(cols - 1):
            bm.faces.new((r0[i], r0[i + 1], r1[i + 1], r1[i]))
    plate = kit.mesh_object(name, bm, mat, collection)
    plate.modifiers.new("thick", "SOLIDIFY").thickness = 0.003

    def on(t, zz, out=0.004):
        th = -w + 2 * w * t
        lean = base - lean_in * (max(0.0, zz) / h) ** 1.4
        return Vector((centre.x + math.sin(th) * (sx * lean + out), centre.y - math.cos(th) * (sy * lean + out), ring_z + zz))
    return plate, on


def arch(t, k=1.6):
    return max(0.0, 1 - abs(2 * t - 1) ** k) ** 0.8


def flame(t):
    """Three tongues of fire, the middle one tallest."""
    x = 2 * t - 1
    tongues = 0.55 + 0.45 * abs(math.cos(1.5 * math.pi * x)) ** 2.5
    return max(0.0, 1 - abs(x) ** 1.3) ** 0.6 * tongues


def lotus(t):
    """A lotus leaf: a pointed arch with scalloped shoulders."""
    return arch(t, 1.4) * (0.85 + 0.15 * abs(math.cos(4 * math.pi * t)))


def rayed_disc(name, n, r_in, r_out, mat, collection, thickness=0.003):
    """A sun: a disc with n pointed rays, flat in XZ, facing -Y."""
    pts = []
    for k in range(2 * n):
        a = math.pi * k / n
        r = r_out if k % 2 == 0 else r_in
        pts.append((r * math.cos(a), r * math.sin(a)))
    return kit.extrude_outline(name, pts, -thickness / 2, thickness / 2, mat, collection, bevel_w=0.0008)


# The crowns: each a sequence of tiers [(r at its foot, r at its top, its height)], with how many
# petals stand at each tier's foot, then the finial; and its front.
CROWN_KINDS = {"kirita", "mukut", "mukut_grand", "sun", "flame", "band", "spiked", "tall", "jata", "helm", "krishna"}
TIER_SETS = {
    # Arjuna's kirita: tall and tapering, in four tiers of upturned petals, a slender spire.
    "kirita": [(1.0, 0.84, 0.058, 16), (0.84, 0.66, 0.052, 14), (0.66, 0.48, 0.048, 12), (0.48, 0.3, 0.042, 10)],
    # A king's mukut: a broad crown that rounds over, in two petal tiers.
    "mukut": [(1.02, 0.98, 0.04, 18), (0.98, 0.0, 0.1, 14)],
    # The grandest: broader and higher, a band of petals, a great dome, a tall finial.
    "mukut_grand": [(1.06, 1.02, 0.05, 22), (1.02, 0.0, 0.13, 16)],
    "sun": [(1.0, 0.86, 0.05, 16), (0.86, 0.56, 0.05, 12)],
    "flame": [(1.0, 0.86, 0.045, 14), (0.86, 0.56, 0.05, 12)],
    # The old style: an upright gold drum in three stages, barely narrowing, a crown of petals on top.
    "tall": [(1.0, 0.97, 0.075, 0), (0.97, 0.94, 0.07, 0), (0.94, 0.9, 0.06, 0), (0.9, 0.62, 0.03, 16)],
    # Krishna's mukut: a band of petals and a high dome behind a tall pointed front (his feather beside it).
    "krishna": [(1.0, 1.04, 0.045, 16), (1.04, 0.0, 0.12, 16)],
}


def crown(kind, arm, centre, sx, sy, ring_z, collection, H, gem_colours=((0.45, 0.02, 0.04), (0.02, 0.3, 0.12)), metal=None, hair_colour=(0.03, 0.022, 0.018)):
    """
    A crown in parts (the caller skins them to the head; aim part). Most
    are built from one kit: a jewelled band with beaded rims, tiers with
    a ring of upturned petals at the foot of each and a row of stones on
    each, a finial, a plate at the front with a great stone, and wings over
    the ears. Kinds: kirita, mukut, mukut_grand, sun (a rayed disc at the
    front), flame (a crest of fire), band (a diadem), spiked, tall (the old
    upright crown), jata (the hair in a knot, bound in gold) and helm.
    """
    u = H / 1.98
    gold_c = filigree(kit.gold("crown_gold"), 220, 0.12)
    edge = kit.gold("crown_edge")
    gems = [jewel(f"crown_gem_{i}", c) for i, c in enumerate(gem_colours)]
    c0 = Vector((centre.x, centre.y, ring_z))
    out = []

    if kind == "jata":
        # The hair gathered high in a knot, bound with gold and a string of rudraksha beads.
        top_c = c0 + Vector((0, sy * 0.1, 0.035 * u))
        out.append(human.lathe("crown", [(0.56, 0.0), (0.62, 0.03 * u), (0.58, 0.06 * u), (0.44, 0.09 * u), (0.22, 0.11 * u), (0.04, 0.12 * u)], top_c, sx, sy, filigree(kit.plain("jata_hair", hair_colour, roughness=0.55), 400, 0.6), collection))
        for k, z in enumerate((0.022, 0.034)):
            out.append(human.torus(f"crown_jata_bind_{k}", top_c + Vector((0, 0, z * u)), 1.0, 0.004 * u, (0, 0, 1), edge, collection, sx=sx * 0.63, sy=sy * 0.63))
        rud = kit.plain("rudraksha", (0.28, 0.12, 0.06), roughness=0.8)
        out.append(bead_ellipse("crown_jata_beads", top_c + Vector((0, 0, 0.05 * u)), sx * 0.6, sy * 0.6, 0.006 * u, 22, rud, collection))
        return out

    if kind == "helm":
        iron = metal or kit.plain("helm_iron", (0.3, 0.31, 0.33), metallic=1.0, roughness=0.45)
        out.append(human.lathe("crown", [(1.06, -0.03 * u), (1.08, 0.0), (1.02, 0.05 * u), (0.84, 0.1 * u), (0.56, 0.14 * u), (0.2, 0.16 * u), (0.06, 0.17 * u), (0.0, 0.172 * u)], c0, sx, sy, iron, collection))
        out.append(human.torus("crown_helm_rim", c0 + Vector((0, 0, -0.03 * u)), 1.0, 0.006 * u, (0, 0, 1), edge, collection, sx=sx * 1.07, sy=sy * 1.07))
        for k in range(8):  # gold bands up the dome
            a = 2 * math.pi * k / 8
            pts = []
            for j in range(9):
                f = j / 8
                prof = [(1.08, 0.0), (1.02, 0.05), (0.84, 0.1), (0.56, 0.14), (0.2, 0.16)]
                r_, z_ = prof[min(int(f * 4), 3)]
                r2, z2 = prof[min(int(f * 4) + 1, 4)]
                ff = f * 4 - min(int(f * 4), 3)
                rr, zz = r_ + (r2 - r_) * ff, (z_ + (z2 - z_) * ff) * u
                pts.append(c0 + Vector((math.cos(a) * sx * rr * 1.01, math.sin(a) * sy * rr * 1.01, zz)))
            out.append(open_tube(f"crown_helm_band_{k}", [pts], 0.0035 * u, edge, collection))
        out.append(kit.rod("crown_helm_spike", c0 + Vector((0, 0, 0.165 * u)), c0 + Vector((0, 0, 0.23 * u)), 0.012 * u, edge, collection, taper=0.05))
        return out

    # The band, its beaded rims and its stones.
    band_h = 0.05 * u
    out.append(human.lathe("crown", [(1.04, -0.008 * u), (1.08, 0.0), (1.08, band_h - 0.005 * u), (1.0, band_h)], c0, sx, sy, gold_c, collection))
    for k, z in enumerate((0.0, band_h - 0.004 * u)):
        out.append(bead_ellipse(f"crown_beads_{k}", c0 + Vector((0, 0, z)), sx * 1.09, sy * 1.09, 0.0038 * u, 64, edge, collection))
    out += gem_row("crown_band_gems", c0 + Vector((0, 0, 0)), sx * 1.1, sy * 1.1, ring_z + band_h * 0.5, 12, 0.0072 * u, gems, collection, phase=0.25)

    z = ring_z + band_h
    if kind == "spiked":
        out.append(human.lathe("crown_cap", [(1.0, 0.0), (0.9, 0.03 * u), (0.6, 0.06 * u), (0.2, 0.075 * u), (0.0, 0.078 * u)], Vector((centre.x, centre.y, z)), sx, sy, gold_c, collection))
        for k in range(10):
            a = 2 * math.pi * (k + 0.5) / 10
            foot = Vector((centre.x + math.cos(a) * sx * 1.02, centre.y + math.sin(a) * sy * 1.02, z - 0.005 * u))
            tip = foot + Vector((math.cos(a) * 0.025 * u, math.sin(a) * 0.025 * u, (0.07 if k % 2 else 0.1) * u))
            out.append(kit.rod(f"crown_spike_{k}", foot, tip, 0.011 * u, metal or edge, collection, taper=0.05))
    elif kind == "band":
        pass  # a diadem: the band and its front, the hair showing above
    else:
        tiers = TIER_SETS[kind]
        for k, (r0, r1, h, petals) in enumerate(tiers):
            hz = h * u
            prof = [(r0, 0.0), (r0 * 0.985 + r1 * 0.015, hz * 0.3), (r1 * 1.02, hz * 0.85), (r1, hz)]
            if kind in ("mukut", "mukut_grand", "krishna") and k == len(tiers) - 1:  # a king's crown rounds over in a dome
                prof = [(r0, 0.0)] + [(r0 * math.cos(a) ** 0.8, hz * math.sin(a)) for a in (math.pi / 2 * f for f in (0.2, 0.4, 0.6, 0.75, 0.88, 0.96, 1.0))]
            c = Vector((centre.x, centre.y, z))
            out.append(human.lathe(f"crown_tier_{k}", prof, c, sx, sy, gold_c, collection))
            dome = kind in ("mukut", "mukut_grand", "krishna") and k == len(tiers) - 1
            gem_r = (r0 + r1) / 2 * 1.02 if not dome else r0 * 0.93
            gem_z = z + hz * (0.62 if not dome else 0.3)
            if petals:
                out.append(petal_ring(f"crown_petals_{k}", c, sx * r0 * 1.03, sy * r0 * 1.03, z - 0.004 * u, petals, (0.034 - 0.004 * k) * u, edge, collection, lean=0.12))
                out += gem_row(f"crown_tier_gems_{k}", c, sx * gem_r, sy * gem_r, gem_z, petals, 0.0055 * u, gems, collection, phase=0.5)
            else:  # the old crown's drums: a row of stones between beaded rims
                out.append(bead_ellipse(f"crown_drum_beads_{k}", c + Vector((0, 0, 0.006 * u)), sx * r0 * 1.03, sy * r0 * 1.03, 0.0032 * u, 56, edge, collection))
                out += gem_row(f"crown_tier_gems_{k}", c, sx * (r0 + r1) / 2 * 1.03, sy * (r0 + r1) / 2 * 1.03, z + hz * 0.5, 14, 0.0065 * u, gems, collection, phase=0.5 * k)
            out.append(human.torus(f"crown_tier_rim_{k}", c + Vector((0, 0, hz)), 1.0, 0.0035 * u, (0, 0, 1), edge, collection, sx=sx * r1 * 1.03, sy=sy * r1 * 1.03))
            z += hz
        top = Vector((centre.x, centre.y, z))
        if kind == "kirita":  # a slender spire with a lotus bud
            out.append(human.lathe("crown_finial", [(0.3, 0.0), (0.22, 0.012 * u), (0.14, 0.03 * u), (0.12, 0.045 * u), (0.2, 0.06 * u), (0.16, 0.075 * u), (0.06, 0.095 * u), (0.0, 0.11 * u)], top, sx, sy, edge, collection, segments=24))
            out.append(petal_ring("crown_finial_petals", top + Vector((0, 0, 0.045 * u)), sx * 0.13, sy * 0.13, top.z + 0.045 * u, 8, 0.03 * u, edge, collection, lean=0.35))
        elif kind == "mukut_grand":  # a tall finial: a stone on a lotus, a spike above
            out.append(human.lathe("crown_finial", [(0.12, 0.0), (0.18, 0.012 * u), (0.1, 0.03 * u), (0.05, 0.08 * u), (0.0, 0.1 * u)], top, sx, sy, edge, collection, segments=24))
            out.append(sphere("crown_finial_gem", top + Vector((0, 0, 0.02 * u)), 0.012 * u, gems[0], collection))
        elif kind not in ("mukut", "krishna"):
            out.append(human.lathe("crown_finial", [(0.2, 0.0), (0.24, 0.014 * u), (0.18, 0.03 * u), (0.08, 0.045 * u), (0.0, 0.06 * u)], top, sx, sy, edge, collection, segments=24))
        elif kind in ("mukut", "krishna"):
            out.append(sphere("crown_finial", top + Vector((0, 0, 0.012 * u)), 0.014 * u, gems[0], collection))

    # The front.
    fronts = {"kirita": (0.17, arch, 0.6), "mukut": (0.15, lotus, 0.7), "mukut_grand": (0.2, lotus, 0.75), "sun": (0.09, arch, 0.5),
              "flame": (0.24, flame, 0.6), "band": (0.075, arch, 0.55), "spiked": (0.06, arch, 0.45), "tall": (0.12, arch, 0.55),
              "krishna": (0.24, lotus, 0.78)}
    fh, shape, fw = fronts[kind]
    plate, on = wrapped_plate("crown_plate", centre, sx, sy, ring_z, fh * u, shape, gold_c, collection, w=fw,
                              lean_in=0.1 if kind == "tall" else (0.22 if kind == "krishna" else 0.35))
    out.append(plate)
    gz = 0.05 * u if fh > 0.08 else 0.035 * u
    out.append(sphere("crown_great_gem", on(0.5, gz, 0.008 * u), 0.015 * u, gems[0], collection, segments=14))
    out.append(human.torus("crown_gem_setting", on(0.5, gz, 0.005 * u), 0.017 * u, 0.0035 * u, (0, -1, 0.25), edge, collection))
    if fh > 0.12:  # smaller stones up the plate
        for k, (t, zz) in enumerate(((0.5, 0.1), (0.3, 0.06), (0.7, 0.06))):
            if zz * u < fh * u * shape(t) - 0.015 * u:
                out.append(sphere(f"crown_plate_gem_{k}", on(t, zz * u, 0.005 * u), 0.008 * u, gems[(k + 1) % 2], collection, segments=10))
    if kind in ("mukut_grand", "krishna"):  # two lesser plates beside the great one
        for k, t0 in enumerate((-0.95, 0.95)):
            side_plate, _ = wrapped_plate(f"crown_plate_side_{k}", centre, sx, sy, ring_z, (0.17 if kind == "krishna" else 0.12) * u, lotus, gold_c, collection, w=0.3,
                                          lean_in=0.22 if kind == "krishna" else 0.35)
            side_plate.data.transform(Matrix.Translation(c0) @ Matrix.Rotation(t0, 4, "Z") @ Matrix.Translation(-c0))
            out.append(side_plate)
    if kind == "sun":
        # Karna's sun: a rayed disc standing over the front of the crown, a ruby at its heart.
        sun_c = Vector((centre.x, centre.y - sy * 0.95, ring_z + 0.13 * u))
        disc = rayed_disc("crown_sun", 16, 0.07 * u, 0.1 * u, edge, collection)
        disc.data.transform(Matrix.Translation(sun_c) @ Matrix.Rotation(math.radians(-12), 4, "X"))
        face = rayed_disc("crown_sun_face", 16, 0.05 * u, 0.06 * u, gold_c, collection, thickness=0.006)
        face.data.transform(Matrix.Translation(sun_c + Vector((0, -0.003, 0))) @ Matrix.Rotation(math.radians(-12), 4, "X"))
        out += [disc, face, sphere("crown_sun_heart", sun_c + Vector((0, -0.007, 0)), 0.02 * u, gems[0], collection, segments=16)]

    # Wings: a fan of petals over each ear (not on the diadem or the spiked crown).
    if kind not in ("band", "spiked"):
        big = 1.3 if kind == "mukut_grand" else 1.0
        for side, sgn in (("l", 1), ("r", -1)):
            pts = []
            for i in range(13):
                th = math.pi * i / 12
                r = 0.05 * u * big * (0.75 + 0.25 * abs(math.sin(3 * th)))
                pts.append((r * math.cos(th), r * math.sin(th)))
            wing = kit.extrude_outline(f"crown_wing_{side}", [(0.05 * u * big, 0.0), *pts, (-0.05 * u * big, 0.0)], -0.002, 0.002, gold_c, collection, bevel_w=0.001)
            m = Matrix.Translation(Vector((centre.x + sgn * sx * 1.08, centre.y + sy * 0.1, ring_z + 0.01))) @ Matrix.Rotation(math.radians(90), 4, "Z") @ Matrix.Rotation(math.radians(sgn * 12), 4, "Y")
            wing.data.transform(m)
            out.append(wing)
    return out  # archer.py skins the crown's parts to the head


# ── C5: the moustache ───────────────────────────────────────────────────────
def tapered_tube(name, lines, radii, mat, collection):
    """A round tube along each open line, its radius per point (`radii`, one list per line): one mesh."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth, cu.bevel_resolution = 1.0, 2
    cu.use_fill_caps = True
    for line, rs in zip(lines, radii):
        sp = cu.splines.new("POLY")
        sp.points.add(len(line) - 1)
        for p, co, r in zip(sp.points, line, rs):
            p.co = (*co, 1.0)
            p.radius = r
    tmp = bpy.data.objects.new(name + "_curve", cu)
    collection.objects.link(tmp)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    obj = bpy.data.objects.new(name, me)
    collection.objects.link(obj)
    obj.data.materials.append(mat)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return obj


def moustache(body, arm, rest, bones, hair_mat, H, collection, style="upturned"):
    """
    A moustache of a few fine tapering strands each side, combed out from
    under the nose along the upper lip; "upturned" curls the tips up, a
    warrior's moustache; "full" is heavier and turns down. Aim part.
    """
    u = H / 1.98
    face = [rest[i] for i, b in enumerate(bones) if b == "head"]
    mid = [p for p in face if abs(p.x) < 0.012 * u]
    tip = min(mid, key=lambda p: p.y)  # the nose tip: the face's most forward point
    lip_z = tip.z - 0.027 * u  # on the upper lip, below the groove under the nose
    lines, radii = [], []
    n = 14
    for sgn in (1, -1):
        for dz, scale in ((0.0, 1.0), (0.0025, 0.8), (-0.0022, 0.75)):
            pts, rs = [], []
            for j in range(n):
                t = j / (n - 1)
                x = sgn * (0.003 + 0.037 * t) * u
                if style == "upturned":
                    z = lip_z + dz * u - 0.003 * u * math.sin(math.pi * min(t / 0.75, 1.0)) + 0.009 * u * max(0.0, (t - 0.72) / 0.28) ** 1.5
                    r = (0.0034 * (1 - t) ** 0.7 + 0.0005) * u * scale
                else:
                    z = lip_z + dz * u - 0.012 * u * t ** 1.5
                    r = (0.005 * (1 - t) ** 0.5 + 0.001) * u * scale
                y = front_at(face, x, z, dx=0.004 * u, dz=0.004 * u) - (0.0022 + 0.003 * max(0.0, t - 0.7)) * u
                pts.append(Vector((x, y, z)))
                rs.append(r)
            lines.append(pts)
            radii.append(rs)
    dark = kit.plain("moustache_hair", tuple(c * 0.6 for c in hair_mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value[:3]), roughness=0.5)
    obj = tapered_tube("moustache", lines, radii, dark, collection)
    human.skin_to_bone(obj, arm, "head")
    return [obj]


def wave_hair(hair, arm, H, end_z, centre, waves=3.0, amp=0.012, flare=0.02):
    """
    Long straight hair made shoulder-length and wavy: everything below the
    ears is drawn up so the ends rest at `end_z` (no cards are cut), waves
    are set in growing toward the ends, and the ends flare out a little.
    `centre`: a point on the head's vertical axis.
    """
    u = H / 1.98
    pos = human.rest_positions(hair)
    if hair.data.shape_keys:
        hair.shape_key_clear()
    top = max(p.z for p in pos)
    bottom = min(p.z for p in pos)
    ear = centre.z - 0.02 * u  # from about the ears down, the hair is drawn up
    f = (ear - end_z) / max(ear - bottom, 1e-6)
    for v, p in zip(hair.data.vertices, pos):
        q = p.copy()
        if q.z < ear:
            q.z = ear - (ear - q.z) * f
        s = min(1.0, max(0.0, (centre.z + 0.03 * u - q.z) / (centre.z + 0.03 * u - end_z)))  # 0 at the crown, 1 at the ends
        radial = Vector((q.x - centre.x, q.y - centre.y, 0))
        if radial.length > 1e-6:
            radial.normalize()
            ang = math.atan2(radial.y, radial.x)
            wave = math.sin(2 * math.pi * waves * (top - q.z) / (top - end_z) + 1.7 * ang)
            back = max(0.0, radial.y)  # behind him the ends lie on his back, not out over it
            q += radial * (amp * u * s ** 1.2 * wave + flare * u * s ** 2.5 * (1 - 0.75 * back))
        v.co = q


# ── C5: tilak ───────────────────────────────────────────────────────────────
def tilak(arm, rest, bones, H, collection, kind="line"):
    """
    The mark on the forehead, between the brows and up toward the crown:
    "line" a vertical red line; "urdhva" a white U with a red line in it
    (Vaishnava); "tripundra" three white lines of ash across with a red dot
    (Shaiva, for the Brahmin warriors). Aim part.
    """
    u = H / 1.98
    face = [rest[i] for i, b in enumerate(bones) if b == "head"]
    mid = [p for p in face if abs(p.x) < 0.012 * u]
    tip = min(mid, key=lambda p: p.y)
    brow = tip.z + 0.046 * u

    def on(x, z, lift=0.0009):
        return Vector((x, front_at(face, x, z, dx=0.004 * u, dz=0.004 * u) - lift * u, z))

    red = kit.plain("kumkum", (0.55, 0.02, 0.03), roughness=0.6)
    ash = kit.plain("vibhuti", (0.85, 0.84, 0.8), roughness=0.9)
    pieces = []
    line = [on(0, brow + 0.004 * u + 0.03 * u * t) for t in (k / 8 for k in range(9))]
    if kind == "tripundra":
        for k in range(3):
            z = brow + (0.012 + 0.009 * k) * u
            pieces.append(tapered_tube(f"tilak_ash_{k}", [[on(x * u, z) for x in (-0.03, -0.015, 0, 0.015, 0.03)]], [[0.0012 * u] * 5], ash, collection))
        pieces.append(sphere("tilak_dot", on(0, brow + 0.006 * u, 0.0012), 0.0022 * u, red, collection, segments=10))
    else:
        if kind == "urdhva":
            for sgn in (1, -1):
                arm_ = [on(sgn * (0.004 + 0.004 * t) * u, brow + 0.003 * u + 0.032 * u * t) for t in (k / 8 for k in range(9))]
                pieces.append(tapered_tube(f"tilak_u_{sgn}", [arm_], [[0.0011 * u] * 9], ash, collection))
        pieces.append(tapered_tube("tilak_line", [line], [[0.0011 * u] * 9], red, collection))
    for o in pieces:
        human.skin_to_bone(o, arm, "head")
    return pieces


# ── C7: signatures ──────────────────────────────────────────────────────────
def mani(arm, rest, bones, H, collection):
    """
    Ashwatthama's gem, set in his forehead from birth: a pale stone with a
    light of its own in a small gold setting of petals. Aim part.
    """
    u = H / 1.98
    face = [rest[i] for i, b in enumerate(bones) if b == "head"]
    mid = [p for p in face if abs(p.x) < 0.012 * u]
    tip = min(mid, key=lambda p: p.y)
    z = tip.z + 0.062 * u
    y = front_at(face, 0.0, z, dx=0.004 * u, dz=0.004 * u)
    at = Vector((0.0, y - 0.002 * u, z))
    gold = kit.gold("mani_gold")
    stone = glowing(kit.plain("mani", (0.8, 0.9, 1.0), roughness=0.05), (0.75, 0.88, 1.0), 4.0)
    out = [sphere("mani", at + Vector((0, -0.004 * u, 0)), 0.0085 * u, stone, collection, segments=16),
           human.torus("mani_setting", at, 0.0095 * u, 0.0022 * u, (0, -1, 0.15), gold, collection)]
    for k in range(6):
        a = 2 * math.pi * k / 6
        out.append(sphere(f"mani_petal_{k}", at + Vector((math.cos(a) * 0.0135 * u, 0.001 * u, math.sin(a) * 0.0135 * u)), 0.003 * u, gold, collection, segments=8))
    for o in out:
        human.skin_to_bone(o, arm, "head")
    return out


def yajnopavita(arm, rest, bones, collection, H, over=0.062):
    """
    The sacred thread of a Brahmin: three fine white cords from the left
    shoulder across the chest to the right hip, over the armour and the
    uttariya, and down the back the same way. Body part.
    """
    u = H / 1.98
    trunk = torso_points(rest, bones, {"spine_01", "spine_02", "spine_03", "clavicle", "neck_01", "pelvis"})
    top = human.bone_point(arm, "clavicle_l", 0.3)  # nearer the neck than the uttariya, crossing it
    low = Vector((-0.17 * u, 0, 1.1 * u))
    cotton = kit.plain("thread_cotton", (0.92, 0.9, 0.84), roughness=0.9)
    lines = []
    for k in range(3):
        dx = (k - 1) * 0.0035 * u
        front, back = [], []
        for j in range(16):
            t = j / 15
            x = top.x + (low.x - top.x) * t + dx
            z = top.z + (low.z - top.z) * t
            front.append(Vector((x, front_at(trunk, x, z, dx=0.03, dz=0.02) - over, z)))
            back.append(Vector((x, -front_at([Vector((p.x, -p.y, p.z)) for p in trunk], x, z, dx=0.03, dz=0.02) + over * 0.7, z)))
        over_top = [Vector((top.x + dx, front[0].y + (back[0].y - front[0].y) * f, top.z + 0.035 * u * math.sin(math.pi * f))) for f in (0.25, 0.5, 0.75)]
        lines.append(back[::-1] + over_top[::-1] + front)  # up his back, over the shoulder, down his front
    obj = tapered_tube("yajnopavita", lines, [[0.0022 * u] * len(line) for line in lines], cotton, collection)
    human.skin_to_bone(obj, arm, "spine_03")
    return [obj]


def eye_band(arm, rest, bones, H, collection, colour=(0.5, 0.06, 0.05)):  # red: pale cloth read as white brows
    """
    Bhagadatta's band: so old his eyelids fell over his eyes, he bound them
    up with a cloth round his brow. A band of cloth over the brows, knotted
    at the back with its ends hanging. Aim part.
    """
    u = H / 1.98
    head = [rest[i] for i, b in enumerate(bones) if b == "head"]
    mid = [p for p in head if abs(p.x) < 0.012 * u]
    tip = min(mid, key=lambda p: p.y)
    z = tip.z + 0.07 * u  # over the brow ridge, lifting the lids: not over the eyes
    c, sx, sy = girth(head, z, dz=0.006 * u)
    cloth = kit.cloth("eye_band", colour, roughness=0.8)
    band = human.lathe("eye_band", [(1.0, -0.011 * u), (1.06, -0.006 * u), (1.075, 0.0), (1.06, 0.006 * u), (1.0, 0.011 * u)], c, sx, sy, cloth, collection)
    back = Vector((c.x, c.y + sy * 1.06, z))
    knot = sphere("eye_band_knot", back + Vector((0, 0.004 * u, 0)), 0.011 * u, cloth, collection, segments=10)
    ends = []
    for sgn in (1, -1):
        spine = [back + Vector((sgn * 0.01 * u * t, (0.01 + 0.02 * t) * u, -0.07 * u * t)) for t in (k / 6 for k in range(7))]
        ends += cloth_strip(f"eye_band_end_{sgn}", spine, [0.016 * u] * 7, [Vector((1, 0, 0))] * 7, cloth, collection, folds=0.5, depth=0.002 * u, cols=5, thickness=0.002)
    out = [band, knot, *ends]
    for o in out:
        human.skin_to_bone(o, arm, "head")
    return out


# ── C9: full beards ─────────────────────────────────────────────────────────
def full_beard(body, arm, rest, bones, H, mat, collection, length="short"):
    """
    A full beard, as men of the court wore it: one dense mass from the
    sideburns in front of each ear, down the jaw and over the chin and under
    it to the throat, joined to the moustache at the corners of the mouth,
    with a clean cheek line from the sideburn to the mouth. "short" is
    trimmed close under the jaw; "long" falls to the upper chest, narrowing
    to a rounded end.

    It is a surface laid round the face: columns at angles round the head
    (the front 0, the sideburns at about ±95°), rows from the cheek line
    down. Each point sits outside the skin (a ray from the head's axis) by
    the beard's depth, thin at the cheek line and the sideburns, thickest
    at the chin; below the jaw the beard keeps the jaw's fullness instead of
    following the throat in. Locks are ridged into the surface. Aim part.
    """
    from mathutils.bvhtree import BVHTree

    u = H / 1.98
    longb = length == "long"
    skin = {i for i, b in enumerate(bones) if b}
    polys = [list(p.vertices) for p in body.data.polygons if all(v in skin for v in p.vertices)]
    bvh = BVHTree.FromPolygons(rest, polys)

    head = [rest[i] for i, b in enumerate(bones) if b == "head"]
    mid = [p for p in head if abs(p.x) < 0.012 * u]
    tip = min(mid, key=lambda p: p.y)  # the nose
    c, sx, sy = girth(head, tip.z, dz=0.006 * u)
    face = [p for p in head if p.y < c.y - sy * 0.3]
    jaw_z = min(p.z for p in face)
    lobe = human.bone_point(arm, "head") + Vector((0.074 * u, 0.004, -0.012 * u))
    th_ear = math.atan2(lobe.x - c.x, -(lobe.y - c.y))
    th_max = th_ear - math.radians(7)
    th_m = math.atan2(0.026 * u, c.y - tip.y)  # the corners of the mouth

    z_side = lobe.z + 0.04 * u  # the sideburn meets the hair at the top of the ear
    z_corner = tip.z - 0.042 * u
    z_lowlip = tip.z - 0.068 * u  # under the lower lip: the mouth shows
    drop = (0.17 if longb else 0.032) * u  # below the chin
    z_side_bot = lobe.z - (0.045 if longb else 0.03) * u

    def ss(t):
        t = max(0.0, min(1.0, t))
        return t * t * (3 - 2 * t)

    def ray(z, th, far):
        """The skin out from the head's axis: the nearest surface, or with `far` the outermost (past the
        mouth's inside and the lips)."""
        o = Vector((c.x, c.y, z))
        d = Vector((math.sin(th), -math.cos(th), 0.0))
        best, start = None, 0.0
        while start < 0.16 * u:
            hit, _n, _i, dist = bvh.ray_cast(o + d * start, d, 0.16 * u - start)
            if hit is None:
                break
            best = start + dist
            if not far:
                break
            start = best + 1e-4
        return o, d, best

    chest = torso_points(rest, bones, {"spine_03", "spine_02", "neck_01", "clavicle"})
    cols, rows = 49, 30
    grid = []
    for j in range(cols):
        th0 = th_max * (2 * j / (cols - 1) - 1)
        a = abs(th0) / th_max
        if abs(th0) < th_m:
            z_top = z_lowlip + (z_corner - z_lowlip) * (abs(th0) / th_m) ** 2
        else:
            z_top = z_corner + (z_side - z_corner) * ((abs(th0) - th_m) / (th_max - th_m)) ** 0.85
        z_bot = (jaw_z - drop) + (z_side_bot - (jaw_z - drop)) * a ** (1.5 if longb else 2.0)
        z_bot -= (0.006 if longb else 0.003) * u * math.sin(7 * th0 + 1.3) * (1 - a)  # a ragged lower edge
        col, r_max, r_jaw = [], 0.0, 0.0
        for k in range(rows):
            s = k / (rows - 1)
            z = z_top + (z_bot - z_top) * s
            below = max(0.0, (jaw_z - z) / drop)  # 0 at the chin, 1 at the end
            th = th0 * (1 - (0.6 if longb else 0.15) * ss(below))  # the long beard narrows to its end
            o, d, dist = ray(z, th, far=z >= jaw_z)
            base = (0.022 if longb else 0.01) * u * (1 - a) + 0.006 * u * a
            depth = 0.0012 * u + base * ss((z_top - z) / (0.014 * u))  # thin at the cheek line
            if z >= jaw_z or r_max == 0.0:
                r = (dist if dist is not None else r_max) + depth
                r_max = max(r_max, r)
                r_jaw = r  # the last row on the face: the jawline
            else:
                # Below the jaw the beard hangs from it, keeping its fullness: not into the throat, nor out
                # over the shoulders where the ray runs on. A long beard falls from its fullest; a short one
                # tucks in under the jawline (from the cheekbone's width it stood out in a shelf).
                if longb:
                    hang = r_max * (1 - 0.18 * ss(below) ** 1.6)
                    r = max(min(dist, r_max) + depth if dist is not None else 0.0, hang)
                else:
                    hang = r_jaw * (1 - 0.35 * ss(below))
                    r = max(min(dist + depth, hang) if dist is not None else hang, hang * 0.8)
            r += 0.0018 * u * math.sin(31 * th + 2.0 * math.sin(z / u * 60)) * min(1.0, (z_top - z) / (0.02 * u))
            p = o + d * r
            if longb and z < jaw_z - 0.02 * u:  # over the chest, clear of the armour
                p.y = min(p.y, front_at(chest, p.x, z, dx=0.02 * u, dz=0.015 * u) - 0.04 * u)
            col.append(p)
        grid.append(col)

    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in col] for col in grid]
    for j in range(cols - 1):
        for k in range(rows - 1):
            bm.faces.new((vs[j][k], vs[j][k + 1], vs[j + 1][k + 1], vs[j + 1][k]))
    bm.normal_update()
    if sum(f.normal.dot(f.calc_center_median() - Vector((c.x, c.y, f.calc_center_median().z))) for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    obj = kit.mesh_object("beard", bm, mat, collection)
    sol = obj.modifiers.new("thick", "SOLIDIFY")
    sol.thickness, sol.offset = 0.006 * u, -1.0
    obj.modifiers.new("smooth", "SUBSURF").levels = 1
    human.skin_to_bone(obj, arm, "head")
    return obj


def tint_hair(obj, hexstr, amount=0.8):
    """Turn hair (MPFB's dark textures) toward a colour, keeping some of its strands' shading."""
    c = [int(hexstr[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    want = (*(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c), 1.0)
    for m in obj.data.materials:
        if not m or not m.use_nodes:
            continue
        nt = m.node_tree
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not bsdf:
            continue
        sock = bsdf.inputs["Base Color"]
        src = sock.links[0].from_socket if sock.links else None
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MIX"
        mix.inputs["Factor"].default_value = amount
        mix.inputs["B"].default_value = want
        if src:
            nt.links.new(src, mix.inputs["A"])
        else:
            mix.inputs["A"].default_value = sock.default_value
        nt.links.new(mix.outputs["Result"], sock)


# ── C10: Krishna's peacock feather ──────────────────────────────────────────
def peacock_feather(base, up, face, H, collection, length=0.22):
    """
    A peacock feather, the one Krishna wears in his crown (his alone):
    a pale quill rising along `up` from `base`, fringed its whole length
    with fine green-bronze barbs that spread widest round the eye near its
    tip, and the eye itself: a deep blue heart in turquoise, in green, in
    a ring of bronze-gold. The feather's face turns to `face` (the camera).
    Returns its parts (the caller skins them to the head).
    """
    u = H / 1.98
    up = Vector(up).normalized()
    face = Vector(face).normalized()
    side = up.cross(face).normalized()
    face = side.cross(up).normalized()  # square to the quill
    L = length * u
    out = []
    quill = kit.plain("feather_quill", (0.62, 0.55, 0.38), roughness=0.5)
    out.append(kit.rod("feather_quill", base, base + up * L * 0.86, 0.0016 * u, quill, collection, taper=0.4))

    eye_c = base + up * L * 0.8
    ra, rb = 0.046 * u, 0.058 * u  # the eye's outer ring: across, along
    # The barbs: fine strands from the quill, longest round the eye, curving up toward the tip.
    lines, radii = [], []
    n = 34
    for k in range(n):
        s = 0.12 + 0.88 * k / (n - 1)
        root = base + up * L * 0.86 * min(s, 0.98)
        dz = (s * L * 0.86 - L * 0.8) / rb
        reach = (ra * 1.45 * math.sqrt(max(0.0, 1 - min(1.0, dz * dz * 0.55))) if abs(dz) < 1.35 else 0.0) + 0.016 * u * (1 - s) + 0.01 * u
        for sgn in (1, -1):
            for j in range(2):  # two strands each side, a little apart
                lift = 0.25 + 0.2 * j
                pts = []
                for m in range(6):
                    t = m / 5
                    pts.append(root + side * sgn * reach * t + up * reach * lift * t * t + face * 0.0006 * u * j)
                lines.append(pts)
                radii.append([0.0012 * u * (1 - 0.8 * t) for t in (m / 5 for m in range(6))])
    barbs = kit.plain("feather_barbs", (0.08, 0.2, 0.05), metallic=0.35, roughness=0.4)
    out.append(tapered_tube("feather_barbs", lines, radii, barbs, collection))

    # The eye: filled ovals stacked toward the camera.
    for k, (sa, sb, col, off) in enumerate((
        (1.0, 1.0, (0.42, 0.26, 0.04), 0.0),      # bronze-gold
        (0.78, 0.8, (0.02, 0.2, 0.1), 0.0),       # green
        (0.56, 0.6, (0.0, 0.32, 0.4), -0.06),     # turquoise
        (0.34, 0.38, (0.01, 0.02, 0.3), -0.12),   # the deep blue heart, a little below the middle
    )):
        bm = bmesh.new()
        ring = []
        for i in range(32):
            a = 2 * math.pi * i / 32
            # An egg: fuller below, pointed a little toward the tip.
            r_along = rb * sb * (1.0 + 0.12 * math.sin(a))
            ring.append(bm.verts.new(eye_c + up * (r_along * math.sin(a) + off * rb) + side * ra * sa * math.cos(a) + face * (0.0012 * u * (k + 1))))
        bm.faces.new(ring)
        mat = kit.plain(f"feather_eye_{k}", col, metallic=0.3, roughness=0.3)
        o = kit.mesh_object(f"feather_eye_{k}", bm, mat, collection)
        o.modifiers.new("thick", "SOLIDIFY").thickness = 0.0006 * u
        out.append(o)
    return out
