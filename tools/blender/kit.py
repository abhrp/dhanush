"""
Shared pieces for the art scripts: units, materials, mesh helpers and the
light rig sprites are rendered under.

Units: 1 BU = 100 world px (the game's logical px). The origin is on the
ground under the chariot's centre; +X is the facing direction, +Z up, and
the sprite camera looks along +Y (so -Y faces the viewer).
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

PX = 0.01  # one world px in BU


def px(x, y):
    """Game local px (y down, negative up) → Blender (x, z)."""
    return x * PX, -y * PX


# ── Materials ───────────────────────────────────────────────────────────────
def _principled(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m, m.node_tree.nodes["Principled BSDF"], m.node_tree


def plain(name, colour, metallic=0.0, roughness=0.6, sheen=0.0):
    m, p, _ = _principled(name)
    p.inputs["Base Color"].default_value = (*colour, 1)
    p.inputs["Metallic"].default_value = metallic
    p.inputs["Roughness"].default_value = roughness
    if sheen:
        p.inputs["Sheen Weight"].default_value = sheen
    return m


def gold(name="gold"):
    return plain(name, (1.0, 0.68, 0.26), metallic=1.0, roughness=0.28)


def bronze(name="bronze"):
    return plain(name, (0.62, 0.38, 0.2), metallic=1.0, roughness=0.42)


def wood(name="wood", colour=(0.22, 0.1, 0.045), grain_scale=3.0, roughness=0.45):
    """Polished hardwood: wave-texture grain broken by noise, with a little bump."""
    m, p, nt = _principled(name)
    n, l = nt.nodes, nt.links
    tc = n.new("ShaderNodeTexCoord")
    wave = n.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    wave.bands_direction = "X"
    wave.inputs["Scale"].default_value = grain_scale
    wave.inputs["Distortion"].default_value = 6.0
    wave.inputs["Detail"].default_value = 3.0
    l.new(tc.outputs["Object"], wave.inputs["Vector"])
    ramp = n.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (*[c * 0.82 for c in colour], 1)
    ramp.color_ramp.elements[1].color = (*[min(1, c * 1.12) for c in colour], 1)
    l.new(wave.outputs["Fac"], ramp.inputs["Fac"])
    l.new(ramp.outputs["Color"], p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = roughness
    bump = n.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.06
    l.new(wave.outputs["Fac"], bump.inputs["Height"])
    l.new(bump.outputs["Normal"], p.inputs["Normal"])
    return m


def cloth(name, colour, roughness=0.85):
    return plain(name, colour, roughness=roughness, sheen=0.4)


# ── Mesh helpers ────────────────────────────────────────────────────────────
def link(obj, collection):
    collection.objects.link(obj)
    return obj


def mesh_object(name, bm, mat, collection, smooth=True):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    obj.data.materials.append(mat)
    if smooth:
        for p in obj.data.polygons:
            p.use_smooth = True
    return link(obj, collection)


def bevel(obj, width, segments=2):
    mod = obj.modifiers.new("bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    return obj


def box(name, x0, z0, x1, z1, y0, y1, mat, collection, bevel_w=0.0):
    bm = bmesh.new()
    r = bmesh.ops.create_cube(bm, size=1)
    for v in r["verts"]:
        v.co.x = x0 + (v.co.x + 0.5) * (x1 - x0)
        v.co.y = y0 + (v.co.y + 0.5) * (y1 - y0)
        v.co.z = z0 + (v.co.z + 0.5) * (z1 - z0)
    obj = mesh_object(name, bm, mat, collection, smooth=False)
    return bevel(obj, bevel_w) if bevel_w else obj


def rod(name, a, b, radius, mat, collection, segments=12, taper=1.0):
    """A cylinder from point a to point b (Vectors), optionally tapering to `taper`×radius at b."""
    a, b = Vector(a), Vector(b)
    d = b - a
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segments, radius1=radius, radius2=radius * taper, depth=d.length)
    rot = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation((a + b) / 2) @ rot, verts=bm.verts)
    return mesh_object(name, bm, mat, collection)


def extrude_outline(name, points, y0, y1, mat, collection, bevel_w=0.0):
    """A flat shape from an outline in the XZ plane, extruded along Y from y0 to y1."""
    bm = bmesh.new()
    front = [bm.verts.new((x, y0, z)) for x, z in points]
    back = [bm.verts.new((x, y1, z)) for x, z in points]
    bm.faces.new(front)
    bm.faces.new(list(reversed(back)))
    n = len(points)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((front[i], front[j], back[j], back[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = mesh_object(name, bm, mat, collection, smooth=False)
    return bevel(obj, bevel_w) if bevel_w else obj


def ring(name, centre, r_out, r_in, y0, y1, mat, collection, segments=64):
    """A flat annulus in the XZ plane (a wheel rim), extruded along Y."""
    cx, cz = centre
    bm = bmesh.new()
    rings = []
    for y in (y0, y1):
        outer = [bm.verts.new((cx + r_out * math.cos(t), y, cz + r_out * math.sin(t))) for t in _angles(segments)]
        inner = [bm.verts.new((cx + r_in * math.cos(t), y, cz + r_in * math.sin(t))) for t in _angles(segments)]
        rings.append((outer, inner))
    (o0, i0), (o1, i1) = rings
    for k in range(segments):
        j = (k + 1) % segments
        bm.faces.new((o0[k], o0[j], i0[j], i0[k]))
        bm.faces.new((o1[k], i1[k], i1[j], o1[j]))
        bm.faces.new((o0[k], o1[k], o1[j], o0[j]))
        bm.faces.new((i0[k], i0[j], i1[j], i1[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_object(name, bm, mat, collection)


def _angles(n):
    return [2 * math.pi * k / n for k in range(n)]


def part(name, scene):
    """A collection holding one sprite part ("part.<name>"), rendered on its own."""
    c = bpy.data.collections.new(f"part.{name}")
    scene.collection.children.link(c)
    return c


def empty(name, location, collection):
    e = bpy.data.objects.new(name, None)
    e.location = location
    return link(e, collection)


# ── Light rig ───────────────────────────────────────────────────────────────
def neutral_rig(scene):
    """
    Even, neutral light for actor sprites (G4): a white sky, whose occlusion
    gives the soft contact shading, and a gentle frontal fill so forms still
    read. A camera-facing surface comes out close to its albedo; the game
    lights the sprites from their normal maps for each time of day
    (src/game/duel/render/lights.ts), so nothing here is warm or directional.
    """
    world = bpy.data.worlds.new("rig_neutral")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (1.0, 1.0, 1.0, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6
    d = bpy.data.lights.new("front", "SUN")
    d.energy = 1.2
    d.color = (1.0, 1.0, 1.0)
    d.angle = math.radians(60)
    o = bpy.data.objects.new("front", d)
    # From the camera side (Blender suns shine along -Z; 90° about X shines along +Y), a little above.
    o.rotation_euler = (math.radians(75), 0, 0)
    scene.collection.objects.link(o)


def actor_rig(scene):
    """The rig every actor set (archers, horses, ratha, charioteers) renders under."""
    neutral_rig(scene)


def dusk_rig(scene):
    """
    Dusk, symmetric so mirrored sprites stay right (until G4 lights sprites
    live from their normal maps): a soft rose fill from the camera side (the
    afterglow behind the viewer), warm sun rims from behind on both sides,
    and a dim violet sky.
    """
    world = bpy.data.worlds.new("rig_sky")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.07, 0.05, 0.08, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0

    def sun(name, energy, colour, rot, angle=8):
        d = bpy.data.lights.new(name, "SUN")
        d.energy = energy
        d.color = colour
        d.angle = math.radians(angle)
        o = bpy.data.objects.new(name, d)
        o.rotation_euler = rot
        scene.collection.objects.link(o)

    # Blender sun lamps shine along their -Z. Rotation (90°, 0, 0) shines along +Y: from the camera side.
    sun("fill", 1.3, (1.0, 0.74, 0.66), (math.radians(65), 0, math.radians(-12)), angle=30)
    sun("rim_left", 3.5, (1.0, 0.62, 0.32), (math.radians(-70), 0, math.radians(-60)))
    sun("rim_right", 3.5, (1.0, 0.62, 0.32), (math.radians(-70), 0, math.radians(60)))
    sun("top", 0.45, (0.85, 0.75, 0.9), (0, 0, 0), angle=40)


def strands(name, colour):
    """Hair for the modelled beard and knot: fine streaks of lighter and darker strands, combed downward."""
    m = cloth(name, colour, roughness=0.55)
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type, wave.bands_direction = "BANDS", "X"
    wave.inputs["Scale"].default_value = 60
    wave.inputs["Distortion"].default_value = 6
    wave.inputs["Detail"].default_value = 4
    ramp = nt.nodes.new("ShaderNodeMix")
    ramp.data_type = "RGBA"
    ramp.blend_type = "MULTIPLY"
    ramp.inputs["Factor"].default_value = 0.45
    ramp.inputs["A"].default_value = (*colour[:3], 1)
    nt.links.new(wave.outputs["Fac"], ramp.inputs["B"])
    nt.links.new(ramp.outputs["Result"], bsdf.inputs["Base Color"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.6
    nt.links.new(wave.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return m
