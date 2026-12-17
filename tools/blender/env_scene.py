"""
Kurukshetra at one time of day: the backdrop behind the duel, rendered as one image.

  blender -b --factory-startup -P tools/blender/env_scene.py -- <sources dir> <out dir> [--time dusk] [--samples 160] [--scale 2]

Sources (CC0, Poly Haven; fetched by tools/blender/env.ts): the time's
pure-sky HDRI at full size and at 1k (to find the sun), and
gravelly_sand_{diff,nor_gl,rough}_4k.jpg. Each time of day (PRESETS) sets
the sky, where its sun or moon sits (to match the game's light rigs in
src/game/duel/render/lights.ts), the haze, the fill light and the exposure.

Layout matches the game's stage (src/game/duel/layout.ts): 960×540 logical
px plus a 16 px margin on every side for camera shake, rendered at --scale
px per logical px. The horizon sits at y = 360 and the chariots stand on the
ground at y = 470, about 14 m from a camera 1.8 m high (≈ 60 px per metre
there). The sun is turned to sit between the chariots, just above the hills.

Distance haze is mixed into each material (ground, hills, armies), so no
volume or compositor is needed. Writes backdrop.png and pack.json.
"""
import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector, noise

argv = sys.argv[sys.argv.index("--") + 1 :]
SRC, OUT = argv[0], argv[1]


def opt(name, default):
    return type(default)(argv[argv.index(f"--{name}") + 1]) if f"--{name}" in argv else default


SAMPLES = opt("samples", 160)
SCALE = opt("scale", 2.0)
TIME = opt("time", "dusk")

# yaw: where the sun (the HDRI's brightest point) sits, in degrees right of
# straight ahead (180: behind the camera). haze: the colour distance fades
# to. glow: a soft sun from behind the camera (energy, colour) lighting the
# field. warm: the dust's tint. tint (optional): multiplies the sky (night: cools a
# light-polluted sky to moonlight).
PRESETS = {
    "dusk": {"sky": "belfast_sunset_puresky", "sky_res": "16k", "yaw": 0.0, "haze": (1.0, 0.56, 0.32),
             "glow": (1.6, (1.0, 0.72, 0.62)), "warm": (1.12, 0.86, 0.66), "exposure": -3.0},
    "dawn": {"sky": "kloppenheim_06_puresky", "sky_res": "8k", "yaw": -22.0, "haze": (0.86, 0.74, 0.66),
             "glow": (1.2, (0.86, 0.86, 0.98)), "warm": (1.05, 0.9, 0.78), "exposure": -2.0},
    "noon": {"sky": "kloofendal_48d_partly_cloudy_puresky", "sky_res": "8k", "yaw": 180.0, "haze": (0.78, 0.82, 0.9),
             "glow": (2.2, (1.0, 0.97, 0.92)), "warm": (1.1, 0.92, 0.76), "exposure": -1.6},
    "night": {"sky": "qwantani_night_puresky", "sky_res": "8k", "yaw": -18.0, "haze": (0.1, 0.12, 0.2),
              "glow": (0.12, (0.55, 0.65, 0.95)), "warm": (0.9, 0.9, 1.0), "exposure": -3.0,
              "tint": (0.55, 0.72, 1.25)},
    "storm": {"sky": "kloppenheim_07_puresky", "sky_res": "8k", "yaw": 0.0, "haze": (0.36, 0.38, 0.44),
              "glow": (0.5, (0.75, 0.8, 0.9)), "warm": (0.95, 0.9, 0.85), "exposure": -3.2},
}
P = PRESETS[TIME]

STAGE_W, STAGE_H, MARGIN = 960, 540, 16
HORIZON_Y, GROUND_Y = 360, 470
FRAME_W, FRAME_H = STAGE_W + 2 * MARGIN, STAGE_H + 2 * MARGIN
HFOV = math.radians(60)
F_PX = (FRAME_W / 2) / math.tan(HFOV / 2)  # focal length in logical px
CHARIOT_DIST = 14.3  # metres to where the chariots stand
CAM_H = (GROUND_Y - HORIZON_Y) * CHARIOT_DIST / F_PX  # ≈ 1.83 m
# Distance (m) to the screen rows where the wheels leave ruts (y = 472 and 482).
RUT_DEPTHS = [F_PX * CAM_H / (y - HORIZON_Y) for y in (472, 482)]

random.seed(7)
scene = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)


def screen_to_x(sx, dist):
    """World X at distance `dist` for a logical screen x (0..960)."""
    return (sx + MARGIN - FRAME_W / 2) / F_PX * dist


# ── Camera: level, horizon lowered to y = 360 by lens shift ────────────────
cam_data = bpy.data.cameras.new("cam")
cam_data.sensor_fit = "HORIZONTAL"
cam_data.angle = HFOV
cam_data.shift_y = ((HORIZON_Y + MARGIN) - FRAME_H / 2) / FRAME_W
cam_data.clip_start = 0.1
cam_data.clip_end = 30000
cam = bpy.data.objects.new("cam", cam_data)
scene.collection.objects.link(cam)
cam.location = (0, 0, CAM_H)
cam.rotation_euler = (math.pi / 2, 0, 0)  # looking along +Y
scene.camera = cam

# ── Sky: the HDRI, turned so the sun is straight ahead ─────────────────────
def find_sun(path):
    img = bpy.data.images.load(path)
    w, h = img.size
    px = img.pixels[:]
    best, bi = -1.0, 0
    for i in range(0, w * h):
        lum = px[i * 4] * 0.2126 + px[i * 4 + 1] * 0.7152 + px[i * 4 + 2] * 0.0722
        if lum > best:
            best, bi = lum, i
    col, row = bi % w, bi // w
    u, v = (col + 0.5) / w, (row + 0.5) / h
    bpy.data.images.remove(img)
    return u, v


u, v = find_sun(os.path.join(SRC, f"{P['sky']}_1k.hdr"))
# Cycles' equirectangular lookup: u = 0.5 - atan2(d.y, d.x) / 2π
sun_dir_angle = (0.5 - u) * 2 * math.pi
sun_elev = (v - 0.5) * math.pi
print(f"sun at u={u:.3f} v={v:.3f}: azimuth {math.degrees(sun_dir_angle):.1f}°, elevation {math.degrees(sun_elev):.1f}°")

world = bpy.data.worlds.new(TIME)
scene.world = world
world.use_nodes = True
wn = world.node_tree.nodes
wl = world.node_tree.links
wn.clear()
tc = wn.new("ShaderNodeTexCoord")
mp = wn.new("ShaderNodeMapping")
# Rotate lookups so the forward view (+Y, angle 90°) samples the sun's direction.
YAW = math.radians(opt("yaw", P["yaw"]))  # art direction: turn the sky (+ moves the sun right)
mp.inputs["Rotation"].default_value = (0, 0, sun_dir_angle - math.pi / 2 + YAW)
env = wn.new("ShaderNodeTexEnvironment")
env.image = bpy.data.images.load(os.path.join(SRC, f"{P['sky']}_{P['sky_res']}.hdr"))
bg = wn.new("ShaderNodeBackground")
bg.inputs["Strength"].default_value = 1.0
wout = wn.new("ShaderNodeOutputWorld")
wl.new(tc.outputs["Generated"], mp.inputs["Vector"])
wl.new(mp.outputs["Vector"], env.inputs["Vector"])
tint = wn.new("ShaderNodeMix")
tint.data_type = "RGBA"
tint.blend_type = "MULTIPLY"
tint.inputs["Factor"].default_value = 1.0
tint.inputs[7].default_value = (*P.get("tint", (1.0, 1.0, 1.0)), 1)
wl.new(env.outputs["Color"], tint.inputs[6])
wl.new(tint.outputs[2], bg.inputs["Color"])
wl.new(bg.outputs["Background"], wout.inputs["Surface"])

HAZE = P["haze"]


def hazy_material(name, build_surface, haze_dist, haze_strength=1.0):
    """A material whose surface fades into emitted haze with distance from the camera."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    n, l = nt.nodes, nt.links
    n.clear()
    out = n.new("ShaderNodeOutputMaterial")
    surface = build_surface(n, l)
    camd = n.new("ShaderNodeCameraData")
    # fac = 1 - exp(-dist / haze_dist)
    div = n.new("ShaderNodeMath")
    div.operation = "DIVIDE"
    div.inputs[1].default_value = -haze_dist
    ex = n.new("ShaderNodeMath")
    ex.operation = "EXPONENT"
    inv = n.new("ShaderNodeMath")
    inv.operation = "SUBTRACT"
    inv.inputs[0].default_value = 1.0
    l.new(camd.outputs["View Distance"], div.inputs[0])
    l.new(div.outputs[0], ex.inputs[0])
    l.new(ex.outputs[0], inv.inputs[1])
    em = n.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*HAZE, 1)
    em.inputs["Strength"].default_value = haze_strength
    mix = n.new("ShaderNodeMixShader")
    l.new(inv.outputs[0], mix.inputs["Fac"])
    l.new(surface, mix.inputs[1])
    l.new(em.outputs[0], mix.inputs[2])
    l.new(mix.outputs[0], out.inputs["Surface"])
    return m


# ── Ground: dusty gravelly sand, broken up at large scale ──────────────────
def ground_surface(n, l):
    geo = n.new("ShaderNodeNewGeometry")  # world position, in metres
    mp = n.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (0.42, 0.42, 0.42)  # one tile ≈ 2.4 m
    l.new(geo.outputs["Position"], mp.inputs["Vector"])

    def tex(file, colour):
        t = n.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(os.path.join(SRC, file))
        t.image.colorspace_settings.name = "sRGB" if colour else "Non-Color"
        l.new(mp.outputs["Vector"], t.inputs["Vector"])
        return t

    diff = tex("gravelly_sand_diff_4k.jpg", True)
    rough = tex("gravelly_sand_rough_4k.jpg", False)
    nor = tex("gravelly_sand_nor_gl_4k.jpg", False)
    nmap = n.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = 1.2
    l.new(nor.outputs["Color"], nmap.inputs["Color"])

    # Large-scale patches (trampled, darker, sandier) hide the tiling.
    big = n.new("ShaderNodeTexNoise")
    big.inputs["Scale"].default_value = 0.035
    big.inputs["Detail"].default_value = 4
    l.new(geo.outputs["Position"], big.inputs["Vector"])
    ramp = n.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.35
    ramp.color_ramp.elements[0].color = (0.55, 0.42, 0.33, 1)
    ramp.color_ramp.elements[1].position = 0.7
    ramp.color_ramp.elements[1].color = (1.15, 1.0, 0.86, 1)
    l.new(big.outputs["Fac"], ramp.inputs["Fac"])
    def multiply(a_out, b_out):
        m = n.new("ShaderNodeMix")
        m.data_type = "RGBA"
        m.blend_type = "MULTIPLY"
        m.inputs["Factor"].default_value = 1.0
        l.new(a_out, m.inputs[6])
        l.new(b_out, m.inputs[7])
        return m.outputs[2]

    # Clumps a few metres across: trampled and churned earth.
    mid = n.new("ShaderNodeTexNoise")
    mid.inputs["Scale"].default_value = 0.45
    mid.inputs["Detail"].default_value = 6
    mid.inputs["Roughness"].default_value = 0.65
    l.new(geo.outputs["Position"], mid.inputs["Vector"])
    mid_ramp = n.new("ShaderNodeValToRGB")
    mid_ramp.color_ramp.elements[0].position = 0.38
    mid_ramp.color_ramp.elements[0].color = (0.62, 0.5, 0.42, 1)
    mid_ramp.color_ramp.elements[1].position = 0.62
    mid_ramp.color_ramp.elements[1].color = (1.12, 1.02, 0.9, 1)
    l.new(mid.outputs["Fac"], mid_ramp.inputs["Fac"])

    # Wheel ruts along the chariots' track (y ≈ 472 and 482 on screen).
    sep = n.new("ShaderNodeSeparateXYZ")
    l.new(geo.outputs["Position"], sep.inputs[0])
    wob = n.new("ShaderNodeTexNoise")
    wob.inputs["Scale"].default_value = 0.08
    l.new(geo.outputs["Position"], wob.inputs["Vector"])
    ruts = None
    for depth in RUT_DEPTHS:
        d = n.new("ShaderNodeMath")
        d.operation = "SUBTRACT"
        d.inputs[1].default_value = depth + 0.0
        wobble = n.new("ShaderNodeMath")
        wobble.operation = "MULTIPLY_ADD"
        wobble.inputs[1].default_value = 0.5
        wobble.inputs[2].default_value = -0.25
        l.new(wob.outputs["Fac"], wobble.inputs[0])
        dd = n.new("ShaderNodeMath")
        dd.operation = "ADD"
        l.new(sep.outputs["Y"], d.inputs[0])
        l.new(d.outputs[0], dd.inputs[0])
        l.new(wobble.outputs[0], dd.inputs[1])
        a = n.new("ShaderNodeMath")
        a.operation = "ABSOLUTE"
        l.new(dd.outputs[0], a.inputs[0])
        band = n.new("ShaderNodeMapRange")
        band.inputs["From Min"].default_value = 0.12
        band.inputs["From Max"].default_value = 0.32
        band.inputs["To Min"].default_value = 0.72
        band.inputs["To Max"].default_value = 1.0
        l.new(a.outputs[0], band.inputs["Value"])
        if ruts is None:
            ruts = band.outputs[0]
        else:
            mn = n.new("ShaderNodeMath")
            mn.operation = "MINIMUM"
            l.new(ruts, mn.inputs[0])
            l.new(band.outputs[0], mn.inputs[1])
            ruts = mn.outputs[0]
    rut_rgb = n.new("ShaderNodeCombineColor")
    for k in ("Red", "Green", "Blue"):
        l.new(ruts, rut_rgb.inputs[k])

    base = multiply(multiply(multiply(diff.outputs["Color"], ramp.outputs["Color"]), mid_ramp.outputs["Color"]), rut_rgb.outputs[0])
    warm = n.new("ShaderNodeMix")
    warm.data_type = "RGBA"
    warm.blend_type = "MULTIPLY"
    warm.inputs["Factor"].default_value = 1.0
    warm.inputs[7].default_value = (*P["warm"], 1)  # sun-baked, reddish dust
    l.new(base, warm.inputs[6])

    bsdf = n.new("ShaderNodeBsdfPrincipled")
    l.new(warm.outputs[2], bsdf.inputs["Base Color"])
    l.new(rough.outputs["Color"], bsdf.inputs["Roughness"])
    l.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return bsdf.outputs[0]


bpy.ops.mesh.primitive_plane_add(size=1)
ground = bpy.context.object
ground.name = "ground"
ground.scale = (20000, 20000, 1)
ground.location = (0, 9990, 0)
ground.data.materials.append(hazy_material("ground", ground_surface, haze_dist=900, haze_strength=0.9))

# ── Hills: a low ridge a few kilometres off ─────────────────────────────────
def solid_surface(colour, roughness=0.95):
    def build(n, l):
        b = n.new("ShaderNodeBsdfPrincipled")
        b.inputs["Base Color"].default_value = (*colour, 1)
        b.inputs["Roughness"].default_value = roughness
        return b.outputs[0]

    return build


def ridge(name, dist, depth, height, seed, colour, haze_dist):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    nx, ny = 320, 6
    half = dist * 1.3
    verts = []
    for j in range(ny + 1):
        row = []
        y = dist + depth * j / ny
        for i in range(nx + 1):
            x = -half + 2 * half * i / nx
            p = Vector((x / 900 + seed, y / 900, 0))
            h = noise.fractal(p, 1.0, 2.0, 5) * 0.5 + 0.5
            ridge_line = max(0.0, h) * height * (0.35 + 0.65 * math.sin(math.pi * j / ny))
            row.append(bm.verts.new((x, y, ridge_line)))
        verts.append(row)
    for j in range(ny):
        for i in range(nx):
            bm.faces.new((verts[j][i], verts[j][i + 1], verts[j + 1][i + 1], verts[j + 1][i]))
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    obj.data.materials.append(hazy_material(name, solid_surface(colour), haze_dist=haze_dist, haze_strength=0.85))
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


ridge("hills_far", 6500, 1500, 420, 3.1, (0.10, 0.06, 0.07), haze_dist=9000)
ridge("hills_near", 3200, 800, 140, 9.7, (0.09, 0.06, 0.05), haze_dist=6000)

# ── Scatter: dry grass tufts and stones ────────────────────────────────────
# Tall things only behind the chariots' track: the backdrop is always drawn
# behind the sprites, so anything nearer the camera must stay flat.
straw = hazy_material("straw", solid_surface((0.58, 0.42, 0.22), 0.9), haze_dist=900, haze_strength=0.9)
stone = hazy_material("stone", solid_surface((0.32, 0.24, 0.18), 0.8), haze_dist=900, haze_strength=0.9)


def tuft_mesh():
    bm = bmesh.new()
    for _ in range(16):
        a = random.uniform(0, 2 * math.pi)
        lean = random.uniform(0.15, 0.55)
        h = random.uniform(0.55, 1.0)
        w = 0.02
        base = Vector((math.cos(a) * 0.03, math.sin(a) * 0.03, 0))
        tip = base + Vector((math.cos(a) * lean * h, math.sin(a) * lean * h, h))
        side = Vector((-math.sin(a), math.cos(a), 0)) * w
        bm.faces.new([bm.verts.new(base - side), bm.verts.new(base + side), bm.verts.new(tip)])
    me = bpy.data.meshes.new("tuft")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(straw)
    return me


def stone_mesh():
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0)
    for v in bm.verts:
        v.co *= random.uniform(0.75, 1.2)
        v.co.z *= 0.45
    me = bpy.data.meshes.new("stone")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(stone)
    return me


scatter_col = bpy.data.collections.new("scatter")
tufts = [bpy.data.objects.new(f"tuft{i}", tuft_mesh()) for i in range(4)]
stones = [bpy.data.objects.new(f"stone{i}", stone_mesh()) for i in range(4)]
for o in tufts + stones:
    scatter_col.objects.link(o)


def scatter(objs, count, y0, y1, size):
    """Instance `objs` at random over a strip of the field (world Y from y0 to y1)."""
    for _ in range(count):
        y = y0 + (y1 - y0) * random.random() ** 1.6
        x = screen_to_x(random.uniform(-40, STAGE_W + 40), y)
        o = bpy.data.objects.new("s", random.choice(objs).data)
        o.location = (x, y, 0)
        o.rotation_euler = (0, 0, random.uniform(0, 2 * math.pi))
        k = size * random.uniform(0.5, 1.4)
        o.scale = (k, k, k)
        scene.collection.objects.link(o)


scatter(tufts, 1400, 16.5, 120, 0.34)
scatter(stones, 320, 16.5, 120, 0.08)
scatter(stones, 90, 6, 16, 0.04)  # flat pebbles in front of the chariots

# ── The armies, watching from either flank ─────────────────────────────────
army_mat = hazy_material("army", solid_surface((0.035, 0.028, 0.03), 0.8), haze_dist=520, haze_strength=0.85)
banner_mats = [
    hazy_material(f"banner{i}", solid_surface(c, 0.7), haze_dist=520, haze_strength=0.85)
    for i, c in enumerate([(0.35, 0.05, 0.03), (0.55, 0.32, 0.04), (0.12, 0.10, 0.25), (0.5, 0.42, 0.3)])
]


def add_box(bm, cx, cy, z0, w, d, h):
    r = bmesh.ops.create_cube(bm, size=1)
    for v in r["verts"]:
        v.co.x = cx + v.co.x * w
        v.co.y = cy + v.co.y * d
        v.co.z = z0 + (v.co.z + 0.5) * h


def soldier(bm, x, y, s):
    add_box(bm, x, y, 0, 0.32 * s, 0.25 * s, 0.85 * s)  # legs
    add_box(bm, x, y, 0.85 * s, 0.46 * s, 0.3 * s, 0.65 * s)  # torso
    add_box(bm, x, y, 1.5 * s, 0.22 * s, 0.22 * s, 0.24 * s)  # head
    if random.random() < 0.7:
        add_box(bm, x + 0.28 * s, y, 0.2 * s, 0.04, 0.04, 2.6 * s)  # spear
    if random.random() < 0.25:
        add_box(bm, x - 0.3 * s, y, 0.8 * s, 0.08, 0.5 * s, 0.6 * s)  # shield


def elephant(bm, x, y, facing):
    add_box(bm, x, y, 1.1, 3.0, 1.4, 1.6)  # body
    for dx in (-1.1, 1.0):
        for dy in (-0.45, 0.45):
            add_box(bm, x + dx, y + dy, 0, 0.45, 0.45, 1.2)
    add_box(bm, x + facing * 1.7, y, 1.5, 0.9, 1.0, 1.2)  # head
    add_box(bm, x + facing * 2.1, y, 0.4, 0.22, 0.22, 1.2)  # trunk
    add_box(bm, x, y, 2.7, 1.4, 1.2, 0.9)  # howdah


def army(name, sx0, sx1, facing):
    """Ranks in loose clusters (divisions), thinning toward the middle of the field."""
    bm = bmesh.new()
    flags = bmesh.new()
    inner = sx1 if facing > 0 else sx0  # the edge nearest the duel
    clusters = []
    for _ in range(7):
        cx = random.uniform(sx0, sx1)
        near = abs(cx - inner) / (sx1 - sx0)  # 0 at the inner edge, 1 at the outer
        clusters.append((cx, random.uniform(25, 70), random.uniform(160, 380), int(60 + 160 * near)))

    def spot(c):
        cx, spread, dist, _ = c
        d = dist + random.gauss(0, 30)
        return screen_to_x(cx + random.gauss(0, spread), d), d

    for c in clusters:
        for _ in range(c[3]):
            x, d = spot(c)
            soldier(bm, x, d, random.uniform(0.85, 1.12))
    for _ in range(8):
        x, d = spot(random.choice(clusters))
        elephant(bm, x, d + 20, facing)
    for _ in range(22):
        x, dist = spot(random.choice(clusters))
        add_box(bm, x, dist, 0, 0.08, 0.08, 6.5)  # staff
        add_box(flags, x + facing * 0.7, dist, 5.1, 1.4, 0.05, 1.0)  # flag
    for nm, b, mats in ((name, bm, [army_mat]), (name + "_flags", flags, banner_mats)):
        mesh = bpy.data.meshes.new(nm)
        b.to_mesh(mesh)
        b.free()
        obj = bpy.data.objects.new(nm, mesh)
        scene.collection.objects.link(obj)
        for m in mats:
            obj.data.materials.append(m)
        if len(mats) > 1:
            for p in obj.data.polygons:
                p.material_index = (p.index // 6) % len(mats)


army("pandavas", -10, 330, 1)  # Arjuna's side (left)
army("kauravas", 630, 970, -1)

# ── Fill: the sky behind the camera lights the field softly ──
glow = bpy.data.lights.new("afterglow", "SUN")
glow.energy = P["glow"][0]
glow.color = P["glow"][1]
glow.angle = math.radians(20)
glow_obj = bpy.data.objects.new("afterglow", glow)
scene.collection.objects.link(glow_obj)
glow_obj.rotation_euler = (math.radians(-80), 0, math.radians(18))  # low, from behind the camera

# ── Render ─────────────────────────────────────────────────────────────────
r = scene.render
r.engine = "CYCLES"
r.resolution_x = round(FRAME_W * SCALE)
r.resolution_y = round(FRAME_H * SCALE)
r.resolution_percentage = 100
r.film_transparent = False
r.image_settings.file_format = "PNG"
r.image_settings.color_mode = "RGB"
r.image_settings.color_depth = "8"
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.view_settings.exposure = opt("exposure", P["exposure"])
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    scene.cycles.device = "GPU"
except Exception as e:  # no GPU: CPU is fine, only slower
    print("Cycles on CPU:", e)

os.makedirs(OUT, exist_ok=True)
r.filepath = os.path.join(OUT, "backdrop.png")
bpy.ops.render.render(write_still=True)

# The packer's pivot is the stage origin: the frame's top-left is (-margin, -margin).
meta = {"scale": SCALE, "pivots": {"*": [MARGIN * SCALE, MARGIN * SCALE]}}
# Where the sun (or moon) is on the frame, for the game's god rays: its direction after the
# sky's turn, through the camera (horizon at HORIZON_Y; the camera looks along +Y).
d = (math.sin(YAW) * math.cos(sun_elev), math.cos(YAW) * math.cos(sun_elev), math.sin(sun_elev))
if d[1] > 0.05:
    fx = FRAME_W / 2 + F_PX * d[0] / d[1]
    fy = HORIZON_Y + MARGIN - F_PX * d[2] / d[1]
    meta["anchors"] = {"backdrop": {"sun": [round(fx * SCALE, 1), round(fy * SCALE, 1)]}}
    print(f"sun on the frame at ({fx:.0f}, {fy:.0f}) logical px")
with open(os.path.join(OUT, "pack.json"), "w") as f:
    json.dump(meta, f, indent=2)
print("wrote", r.filepath)
