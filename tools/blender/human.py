"""
Helpers for people built with MPFB (MakeHuman for Blender; its CC0 system
assets): build a rigged human, tint its skin, split its body into sprite
layers, dress it, pose it by world-space rotations, and place it in the
game. Shared by archer.py and the charioteers.

MPFB must be installed in Blender (see GUIDE.md: art pipeline). A human is
built in MPFB's own space (facing -Y, feet on the ground, about 2 units
tall), dressed there, then the rig is turned, scaled and moved into the
game's space, everything else following it.
"""
import math

import addon_utils
import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector

import kit

MPFB = "bl_ext.user_default.mpfb"


def mpfb():
    if not addon_utils.check(MPFB)[1]:
        addon_utils.enable(MPFB, default_set=True)
    try:
        from bl_ext.user_default.mpfb.services.humanservice import HumanService
    except ImportError as e:
        raise SystemExit("MPFB is not installed in Blender: see GUIDE.md (art pipeline)") from e
    return HumanService


def make_human(phenotype, skin, hair=None, eyebrows="eyebrow001", rig="game_engine", targets=None):
    """A rigged human from MPFB's system assets. Returns (body, rig, {asset: object})."""
    HumanService = mpfb()
    info = HumanService._create_default_human_info_dict()
    info["phenotype"] = phenotype
    info["rig"] = rig
    # Face and body shaping beyond the phenotype: [{"target": "chin-width-incr", "value": 0.4}, ...]
    info["targets"] = list(targets or [])
    info["eyes"] = "low-poly/low-poly.mhclo"
    info["eyebrows"] = f"{eyebrows}/{eyebrows}.mhclo" if eyebrows else ""
    info["eyelashes"] = ""
    info["hair"] = f"{hair}/{hair}.mhclo" if hair else ""
    info["skin_mhmat"] = f"{skin}/{skin}.mhmat"
    info["skin_material_type"] = "ENHANCED_SSS"
    info["alternative_materials"] = {}
    settings = HumanService.get_default_deserialization_settings()
    body = HumanService.deserialize_from_dict(info, settings)
    arm = body.parent
    extras = {o.name.split(".", 1)[1]: o for o in bpy.data.objects if o.parent == arm and o != body}
    return body, arm, extras


def tint_images(obj, hsv=(0.5, 1.0, 1.0), tint=None, tint_amount=0.0, match="diffuse"):
    """Recolour an MPFB material's colour texture: hue/saturation/value, then a mix toward a tint."""
    for mat in obj.data.materials:
        trees = [mat.node_tree] + [n.node_tree for n in mat.node_tree.nodes if n.type == "GROUP" and n.node_tree]
        for nt in trees:
            for node in list(nt.nodes):
                if node.type != "TEX_IMAGE" or not node.image or match not in node.image.name.lower():
                    continue
                links = [l for l in nt.links if l.from_node == node and l.from_socket.name == "Color"]
                h = nt.nodes.new("ShaderNodeHueSaturation")
                h.inputs["Hue"].default_value, h.inputs["Saturation"].default_value, h.inputs["Value"].default_value = hsv
                nt.links.new(node.outputs["Color"], h.inputs["Color"])
                out = h.outputs["Color"]
                if tint is not None:
                    m = nt.nodes.new("ShaderNodeMix")
                    m.data_type, m.blend_type = "RGBA", "MULTIPLY"
                    m.inputs["Factor"].default_value = tint_amount
                    m.inputs[7].default_value = (*tint, 1)
                    nt.links.new(out, m.inputs[6])
                    out = m.outputs[2]
                for l in links:
                    nt.links.new(out, l.to_socket)


def rest_positions(obj):
    """Vertex positions with the shape keys (body shape) but no modifiers: index-aligned with obj.data."""
    saved = [(m, m.show_viewport) for m in obj.modifiers]
    for m, _ in saved:
        m.show_viewport = False
    deps = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(deps)
    me = ev.to_mesh()
    pos = [v.co.copy() for v in me.vertices]
    ev.to_mesh_clear()
    for m, shown in saved:
        m.show_viewport = shown
    return pos


def dominant_bones(obj, arm):
    """For each vertex, the bone weighting it most (or None)."""
    bones = set(arm.data.bones.keys())
    names = {g.index: g.name for g in obj.vertex_groups if g.name in bones}
    out = []
    for v in obj.data.vertices:
        best, w = None, 0.0
        for g in v.groups:
            if g.group in names and g.weight > w:
                best, w = names[g.group], g.weight
        out.append(best)
    return out


def weight_of(obj, v, names):
    idx = {g.index for g in obj.vertex_groups if g.name in names}
    return sum(g.weight for g in v.groups if g.group in idx)


def grow(obj, verts, rings=1):
    """The vertex set grown by `rings` edge rings."""
    nbr = {}
    for e in obj.data.edges:
        a, b = e.vertices
        nbr.setdefault(a, []).append(b)
        nbr.setdefault(b, []).append(a)
    out = set(verts)
    for _ in range(rings):
        out |= {n for v in out for n in nbr.get(v, ())}
    return out


def vertex_group(obj, name, verts):
    g = obj.vertex_groups.get(name) or obj.vertex_groups.new(name=name)
    g.add(list(verts), 1.0, "REPLACE")
    return g


def layer(body, name, group, collection=None):
    """A copy of the body (same mesh, same rig) showing only `group`'s vertices: one sprite layer."""
    o = body.copy()
    o.name = name
    for c in body.users_collection:
        c.objects.link(o)
    m = o.modifiers.new("layer", "MASK")
    m.vertex_group = group
    m.threshold = 0.5
    # Mask before any subdivision, after the rig.
    arm_at = next((i for i, x in enumerate(o.modifiers) if x.type == "ARMATURE"), 0)
    o.modifiers.move(len(o.modifiers) - 1, arm_at + 1)
    return o


def shell(body, name, group, offset, thickness, mat):
    """A garment or armour: a layer of the body pushed out along its normals, with thickness."""
    o = layer(body, name, group)
    d = o.modifiers.new("out", "DISPLACE")
    d.direction, d.mid_level, d.strength = "NORMAL", 0.0, offset
    s = o.modifiers.new("thick", "SOLIDIFY")
    s.thickness, s.offset = thickness, 1.0
    for slot in o.material_slots:  # the mesh is shared with the body: materials go on the object
        slot.link = "OBJECT"
        slot.material = mat
    return o


def skin_to_bone(obj, arm, bone):
    """Make an object follow one bone wholly (parent to the rig, one vertex group, an armature modifier)."""
    obj.parent = arm
    obj.matrix_parent_inverse = arm.matrix_world.inverted()
    vertex_group(obj, bone, range(len(obj.data.vertices)))
    m = obj.modifiers.new("rig", "ARMATURE")
    m.object = arm
    return obj


def bone_point(arm, bone, t=0.0):
    """A point along a bone at rest (0 head, 1 tail), in MPFB space."""
    b = arm.data.bones[bone]
    return b.head_local.lerp(b.tail_local, t)


def lathe(name, profile, centre, sx, sy, mat, collection, segments=48):
    """A surface of revolution from (radius, height) pairs, scaled to an ellipse sx × sy around `centre`."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        ring = []
        for k in range(segments):
            a = 2 * math.pi * k / segments
            ring.append(bm.verts.new((centre.x + r * sx * math.cos(a), centre.y + r * sy * math.sin(a), centre.z + z)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for k in range(segments):
            bm.faces.new((a[k], a[(k + 1) % segments], b[(k + 1) % segments], b[k]))
    top = bm.verts.new((centre.x, centre.y, centre.z + profile[-1][1]))
    for k in range(segments):
        bm.faces.new((rings[-1][k], rings[-1][(k + 1) % segments], top))
    return kit.mesh_object(name, bm, mat, collection)


def torus(name, centre, major, minor, normal, mat, collection, sx=1.0, sy=1.0):
    bm = bmesh.new()
    segs, sides = 32, 8
    rows = []
    for i in range(segs):
        a = 2 * math.pi * i / segs
        c, s = math.cos(a), math.sin(a)
        row = []
        for j in range(sides):
            b = 2 * math.pi * j / sides
            r = major + minor * math.cos(b)
            row.append(bm.verts.new((r * c * sx, r * s * sy, minor * math.sin(b))))
        rows.append(row)
    for i in range(segs):
        for j in range(sides):
            a, b = rows[i], rows[(i + 1) % segs]
            bm.faces.new((a[j], b[j], b[(j + 1) % sides], a[(j + 1) % sides]))
    o = kit.mesh_object(name, bm, mat, collection)
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(Vector(normal).normalized())
    o.location = centre
    bpy.context.view_layer.update()
    o.data.transform(o.matrix_basis)
    o.matrix_basis = Matrix.Identity(4)
    return o


def place(arm, turn_deg, scale, anchor_bone, target):
    """Turn the rig about Z, scale it, and move it so `anchor_bone`'s head lands on `target` (game space)."""
    arm.rotation_mode = "XYZ"
    arm.rotation_euler = (0, 0, math.radians(turn_deg))
    arm.scale = (scale, scale, scale)
    arm.location = (0, 0, 0)
    bpy.context.view_layer.update()
    p = arm.matrix_world @ arm.data.bones[anchor_bone].head_local
    arm.location = Vector(target) - p
    bpy.context.view_layer.update()


def rotate_world(arm, bone, rot):
    """Pose a bone so it turns by the world rotation `rot` (a 3×3 matrix) from rest."""
    o = arm.matrix_world.to_3x3().normalized()
    m = o @ arm.data.bones[bone].matrix_local.to_3x3()
    pb = arm.pose.bones[bone]
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = (m.inverted() @ rot @ m).to_quaternion()


def world_rot(axis, degrees):
    return Quaternion(Vector(axis), math.radians(degrees)).to_matrix()


def curl(arm, prefix_side, degrees, thumb=None):
    """Close the fingers of one hand (side "l" or "r") about their own bending axis."""
    for b in arm.pose.bones:
        if b.name.endswith("_" + prefix_side) and b.name.split("_")[0] in {"index", "middle", "ring", "pinky", "thumb"}:
            d = thumb if b.name.startswith("thumb") and thumb is not None else degrees
            b.rotation_mode = "QUATERNION"
            b.rotation_quaternion = Quaternion((1, 0, 0), math.radians(d))


def ik(arm, bone, target, pole, pole_angle=0.0, chain=2):
    c = arm.pose.bones[bone].constraints.new("IK")
    c.target = target
    c.pole_target = pole
    c.pole_angle = pole_angle
    c.chain_count = chain
    return c


def key_pose(arm, frame, bones=None):
    for b in arm.pose.bones:
        if bones is None or b.name in bones:
            b.keyframe_insert("rotation_quaternion", frame=frame)


def cut_below(obj, z_world):
    """Delete what is below a world height, after posing (a geometry-nodes modifier, last in the stack)."""
    m = obj.matrix_world
    z_local = (z_world - m[2][3]) / m[2][2]  # the rig only turns about Z and scales evenly
    tree = bpy.data.node_groups.new(f"cut.{obj.name}", "GeometryNodeTree")
    tree.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    tree.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    n, l = tree.nodes, tree.links
    gi, go = n.new("NodeGroupInput"), n.new("NodeGroupOutput")
    pos, sep = n.new("GeometryNodeInputPosition"), n.new("ShaderNodeSeparateXYZ")
    cmp_ = n.new("FunctionNodeCompare")
    cmp_.data_type, cmp_.operation = "FLOAT", "LESS_THAN"
    cmp_.inputs[1].default_value = z_local
    delete = n.new("GeometryNodeDeleteGeometry")
    l.new(pos.outputs["Position"], sep.inputs["Vector"])
    l.new(sep.outputs["Z"], cmp_.inputs[0])
    l.new(gi.outputs[0], delete.inputs["Geometry"])
    l.new(cmp_.outputs["Result"], delete.inputs["Selection"])
    l.new(delete.outputs["Geometry"], go.inputs[0])
    mod = obj.modifiers.new("cut", "NODES")
    mod.node_group = tree
    return obj
