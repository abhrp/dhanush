"""
Flipbooks for the astras: Mantaflow gas sims rendered frame by frame.

  blender -b --factory-startup -P tools/blender/flipbooks.py -- <renders dir> [--only fireball] [--samples 32]

Each sim is rendered in up to two passes per frame:

  <name>_fire_NN   the flames' light alone, on black: stored with alpha =
                   its brightest channel and colour divided by it, so the
                   game adds it (blend "add") and gets the light back
  <name>_smoke_NN  the smoke alone, white and lit from above, with alpha:
                   the game tints it for the time of day

  fireball   Agneyastra's burst: a ball of fire that rolls up into a
             mushroom of smoke (fire and smoke)
  flame      a steady fire, looping: burning ground, the burning
             arrowhead, Garuda's body (fire only)
  smoke      a column of smoke rising (smoke)
  dust       a sheet of dust thrown sideways (smoke, white: tinted)
  mist       spray and mist, thin and quick (smoke, white: tinted)

And one still, modelled rather than simulated:

  naga_head  Nagastra's serpent: a hooded cobra's head, mighty and divine
             (deep green scales edged in gold, gold eyes), facing +X and
             rolled toward the camera so the hood shows; the pivot is
             where the neck meets the body the game draws

Cells are square, CELL px, the emitter's foot at the pivot (centre of
the cell's width, PIVOT_Y down). pack.json names each animation.
"""
import json
import math
import os
import shutil
import sys
import time

import bpy
import numpy as np

argv = sys.argv[sys.argv.index("--") + 1 :]
OUT = argv[0]
ONLY = argv[argv.index("--only") + 1] if "--only" in argv else None
SAMPLES = int(argv[argv.index("--samples") + 1]) if "--samples" in argv else 32

CELL = 256
# The camera frames VIEW m of the sim; the domain's floor sits FLOOR m below the frame's centre.
VIEW = 2.8
FLOOR = 1.2
PIVOT_Y = round(CELL * (0.5 + (FLOOR - 0.2) / VIEW))  # the emitter's foot

# name: emitter, flow, timing, look. frames: (first, last, step) rendered; fps: playback.
SIMS = {
    "fireball": {
        "flow": "BOTH", "radius": 0.32, "z": 0.3, "fuel": 2.2, "density": 0.9, "temperature": 1.1,
        "velocity": (0.0, 0.0, 0.0), "normal": 4.5, "stop": 12,
        "burn": 0.32, "dissolve": 45, "vorticity": 0.25, "flame_vorticity": 0.9,
        "frames": (2, 48, 2), "fps": 18, "loop": False, "passes": ("fire", "smoke"), "glow": 7.0,
    },
    "flame": {
        "flow": "FIRE", "radius": 0.3, "z": 0.2, "fuel": 1.1, "density": 0.0, "temperature": 1.1,
        "velocity": (0.0, 0.0, 0.35), "normal": 0.3, "stop": None, "shape": "disc", "noise": True,
        "burn": 0.8, "dissolve": 20, "vorticity": 0.5, "flame_vorticity": 1.6, "fade": (-0.2, 0.12),
        "frames": (40, 70, 2), "fps": 15, "loop": True, "passes": ("fire",), "glow": 6.0,
    },
    "smoke": {
        "flow": "SMOKE", "radius": 0.2, "z": 0.2, "fuel": 0.0, "density": 1.0, "temperature": 1.0,
        "velocity": (0.0, 0.0, 0.8), "normal": 0.3, "stop": None, "shape": "disc", "noise": True,
        "burn": 0.5, "dissolve": 35, "vorticity": 0.7, "flame_vorticity": 0.5,
        "frames": (30, 76, 2), "fps": 12, "loop": False, "passes": ("smoke",),
    },
    "dust": {
        "flow": "SMOKE", "radius": 0.28, "z": 0.15, "fuel": 0.0, "density": 0.7, "temperature": 0.0,
        "velocity": (3.0, 0.0, 0.4), "normal": 0.0, "stop": 10, "x": -0.9,
        "burn": 0.5, "dissolve": 30, "vorticity": 0.4, "flame_vorticity": 0.5,
        "frames": (2, 40, 2), "fps": 16, "loop": False, "passes": ("smoke",),
    },
    "mist": {
        "flow": "SMOKE", "radius": 0.35, "z": 0.25, "fuel": 0.0, "density": 1.3, "temperature": 1.0,
        "velocity": (0.0, 0.0, 1.5), "normal": 3.5, "stop": 6,
        "burn": 0.5, "dissolve": 25, "vorticity": 0.5, "flame_vorticity": 0.5,
        "frames": (2, 32, 2), "fps": 18, "loop": False, "passes": ("smoke",),
    },
}


def fire_material(glow, fade=None):
    """fade: (from, to) heights, as fractions of the domain, over which the flames die away."""
    mat = bpy.data.materials.new("fire")
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    pv = nt.nodes.new("ShaderNodeVolumePrincipled")
    nt.links.new(pv.outputs[0], out.inputs["Volume"])
    pv.inputs["Density"].default_value = 0.0
    flame = nt.nodes.new("ShaderNodeAttribute")
    flame.attribute_name = "flame"
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    r = ramp.color_ramp
    r.elements[0].position, r.elements[0].color = 0.0, (0, 0, 0, 1)
    r.elements[1].position, r.elements[1].color = 1.0, (1.0, 0.93, 0.7, 1)
    for p, c in ((0.12, (0.3, 0.03, 0.0, 1)), (0.35, (0.9, 0.25, 0.02, 1)), (0.65, (1.0, 0.62, 0.16, 1))):
        e = r.elements.new(p)
        e.color = c
    if fade:
        # Die away with height, the height broken up by rising noise into tongues of flame.
        coords = nt.nodes.new("ShaderNodeTexCoord")
        xyz = nt.nodes.new("ShaderNodeSeparateXYZ")
        nt.links.new(coords.outputs["Generated"], xyz.inputs[0])
        stretch = nt.nodes.new("ShaderNodeVectorMath")
        stretch.operation = "MULTIPLY"
        stretch.inputs[1].default_value = (7.0, 7.0, 2.2)
        nt.links.new(coords.outputs["Generated"], stretch.inputs[0])
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.name = "tongues"
        noise.noise_dimensions = "4D"
        noise.inputs["Scale"].default_value = 1.0
        noise.inputs["Detail"].default_value = 3.0
        nt.links.new(stretch.outputs[0], noise.inputs["Vector"])
        tongue = nt.nodes.new("ShaderNodeMath")
        tongue.operation = "MULTIPLY_ADD"  # z - 0.5 * noise
        tongue.inputs[1].default_value = -0.5
        nt.links.new(noise.outputs["Fac"], tongue.inputs[0])
        nt.links.new(xyz.outputs["Z"], tongue.inputs[2])
        falloff = nt.nodes.new("ShaderNodeMapRange")
        falloff.inputs["From Min"].default_value, falloff.inputs["From Max"].default_value = fade
        falloff.inputs["To Min"].default_value, falloff.inputs["To Max"].default_value = 1.0, 0.0
        nt.links.new(tongue.outputs[0], falloff.inputs["Value"])
        mul = nt.nodes.new("ShaderNodeMath")
        mul.operation = "MULTIPLY"
        nt.links.new(flame.outputs["Fac"], mul.inputs[0])
        nt.links.new(falloff.outputs[0], mul.inputs[1])
        nt.links.new(mul.outputs[0], ramp.inputs[0])
    else:
        nt.links.new(flame.outputs["Fac"], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], pv.inputs["Emission Color"])
    pv.inputs["Emission Strength"].default_value = glow
    return mat


def smoke_material():
    mat = bpy.data.materials.new("smoke")
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    pv = nt.nodes.new("ShaderNodeVolumePrincipled")
    nt.links.new(pv.outputs[0], out.inputs["Volume"])
    pv.inputs["Density"].default_value = 8.0
    pv.inputs["Color"].default_value = (0.85, 0.85, 0.85, 1)
    return mat


def additive(path):
    """Fire on black → colour / max channel, alpha = max channel (straight alpha)."""
    img = bpy.data.images.load(path)
    px = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)
    a = px[:, :3].max(axis=1)
    keep = a > 1e-4
    px[keep, :3] /= a[keep, None]
    px[~keep, :3] = 0
    px[:, 3] = np.clip(a, 0, 1)
    img.pixels[:] = px.ravel()
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def naga_head():
    """The divine cobra's hooded head (a still), its neck at the cell's centre."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = SAMPLES * 2
    sc.cycles.device = "GPU"
    sc.render.resolution_x = sc.render.resolution_y = CELL
    sc.render.film_transparent = True
    sc.view_settings.view_transform = "Standard"
    sc.render.image_settings.color_mode = "RGBA"

    mat = bpy.data.materials.new("scales")
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    coords = nt.nodes.new("ShaderNodeTexCoord")
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.inputs["Scale"].default_value = 38
    nt.links.new(coords.outputs["Object"], vor.inputs["Vector"])
    edge = nt.nodes.new("ShaderNodeValToRGB")  # scale edges gold, faces deep green
    edge.color_ramp.elements[0].position, edge.color_ramp.elements[0].color = 0.0, (0.004, 0.035, 0.015, 1)
    edge.color_ramp.elements[1].position, edge.color_ramp.elements[1].color = 0.62, (0.012, 0.11, 0.045, 1)
    rim = edge.color_ramp.elements.new(0.9)
    rim.color = (0.55, 0.38, 0.06, 1)
    nt.links.new(vor.outputs["Distance"], edge.inputs[0])
    nt.links.new(edge.outputs[0], bsdf.inputs["Base Color"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.35
    nt.links.new(vor.outputs["Distance"], bump.inputs["Height"])
    nt.links.new(bump.outputs[0], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.35
    bsdf.inputs["Metallic"].default_value = 0.25
    # A divine sheen: gold light at the grazing edges.
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.2
    sheen = nt.nodes.new("ShaderNodeMath")
    sheen.operation = "POWER"
    sheen.inputs[1].default_value = 3.0
    nt.links.new(lw.outputs["Facing"], sheen.inputs[0])
    nt.links.new(sheen.outputs[0], bsdf.inputs["Emission Strength"])
    bsdf.inputs["Emission Color"].default_value = (1.0, 0.75, 0.25, 1)

    eye_mat = bpy.data.materials.new("eye")
    eb = eye_mat.node_tree.nodes["Principled BSDF"]
    eb.inputs["Base Color"].default_value = (1.0, 0.72, 0.1, 1)
    eb.inputs["Emission Color"].default_value = (1.0, 0.7, 0.15, 1)
    eb.inputs["Emission Strength"].default_value = 3.0
    eb.inputs["Roughness"].default_value = 0.1

    parts = []

    def blob(loc, scale, m=mat, segments=48, shape=None):
        """An ellipsoid; `shape(x, y, z)` (unit-sphere coords) reshapes each vertex before scaling."""
        bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=segments // 2, location=loc)
        o = bpy.context.object
        if shape:
            for v in o.data.vertices:
                v.co = shape(*v.co)
        o.scale = scale
        bpy.ops.object.shade_smooth()
        o.data.materials.append(m)
        parts.append(o)
        return o

    # Spine along +X; dorsal +Z; the hood spread laterally (Y), flat dorsoventrally.
    def hood(x, y, z):
        # A spade: widest just behind the head (x ≈ 0.35), narrowing to the neck, rounded at the front.
        w = 0.45 + 0.55 * math.exp(-((x - 0.35) ** 2) / 0.35)
        return (x, y * w, z * (0.6 + 0.4 * w))

    def head(x, y, z):
        # Flat-topped, broad at the jaw, tapering to a blunt snout.
        taper = 1.0 - 0.35 * max(0.0, x)
        return (x, y * taper, (z * 0.65 if z > 0 else z) * taper)

    blob((-0.03, 0, -0.005), (0.17, 0.17, 0.03), shape=hood)
    blob((0.17, 0, 0.012), (0.12, 0.06, 0.042), shape=head)
    for y in (-0.034, 0.034):
        blob((0.19, y, 0.03), (0.014, 0.012, 0.012), eye_mat, 16)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.04, depth=0.22, location=(-0.12, 0, 0), rotation=(0, math.pi / 2, 0))
    neck = bpy.context.object
    neck.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    parts.append(neck)
    # Roll so the hood's face turns toward the camera (at -Y), and raise the head a little.
    root = bpy.data.objects.new("root", None)
    sc.collection.objects.link(root)
    for o in parts:
        o.parent = root
    root.rotation_euler = (math.radians(62), math.radians(-12), 0)
    # The neck's end (where the game's body joins) at the origin, the cell's centre.
    root.location = (0.23 * math.cos(math.radians(12)), 0, -0.23 * math.sin(math.radians(12)))

    cam = bpy.data.cameras.new("cam")
    cam.type = "ORTHO"
    cam.ortho_scale = 1.1
    co = bpy.data.objects.new("cam", cam)
    sc.collection.objects.link(co)
    sc.camera = co
    co.location = (0, -3, 0)
    co.rotation_euler = (math.pi / 2, 0, 0)
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = 3.5
    so = bpy.data.objects.new("sun", sun)
    sc.collection.objects.link(so)
    so.rotation_euler = (0.7, -0.3, 0.4)
    world = bpy.data.worlds.new("w")
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.25
    sc.render.filepath = os.path.join(OUT, "naga_head.png")
    bpy.ops.render.render(write_still=True)


def run(name, P):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = SAMPLES
    sc.cycles.device = "GPU"
    sc.render.resolution_x = sc.render.resolution_y = CELL
    sc.view_settings.view_transform = "Standard"
    sc.render.image_settings.color_mode = "RGBA"
    first, last, step = P["frames"]
    sc.frame_start, sc.frame_end = 1, last

    side = VIEW / 2
    bpy.ops.mesh.primitive_cube_add(size=2)
    dom = bpy.context.object
    dom.scale = (side, side, side)
    dom.location = (0, 0, side)
    m = dom.modifiers.new("fluid", "FLUID")
    m.fluid_type = "DOMAIN"
    d = m.domain_settings
    d.domain_type = "GAS"
    d.resolution_max = 96
    d.cache_type = "ALL"
    # Baked whole before rendering (a replay cache restarts whenever the domain's material is swapped).
    cache = os.path.join(OUT, "cache", name)
    shutil.rmtree(cache, ignore_errors=True)
    d.cache_directory = cache
    d.use_dissolve_smoke = True
    d.dissolve_speed = P["dissolve"]
    d.burning_rate = P["burn"]
    d.flame_smoke = 1.0
    d.flame_vorticity = P["flame_vorticity"]
    d.vorticity = P["vorticity"]
    d.alpha, d.beta = 0.6, 1.4
    if P.get("noise"):
        d.use_noise = True
        d.noise_scale = 2
        d.noise_strength = 1.2
    for side_name in ("top", "front", "back", "left", "right"):
        setattr(d, f"use_collision_border_{side_name}", False)

    if P.get("shape") == "disc":
        bpy.ops.mesh.primitive_cylinder_add(radius=P["radius"], depth=0.08, location=(P.get("x", 0), 0, P["z"]))
    else:
        bpy.ops.mesh.primitive_uv_sphere_add(radius=P["radius"], location=(P.get("x", 0), 0, P["z"]))
    fl = bpy.context.object
    fl.hide_render = True
    fm = fl.modifiers.new("fluid", "FLUID")
    fm.fluid_type = "FLOW"
    f = fm.flow_settings
    f.flow_type = P["flow"]
    f.flow_behavior = "INFLOW"
    f.flow_source = "MESH"
    f.surface_distance = 1.0
    if P["flow"] != "SMOKE":
        f.fuel_amount = P["fuel"]
    if P["flow"] != "FIRE":
        f.density = P["density"]
    f.temperature = P["temperature"]
    f.use_initial_velocity = True
    f.velocity_normal = P["normal"]
    f.velocity_coord = P["velocity"]
    if P["stop"]:
        attrs = [a for a, on in (("fuel_amount", P["flow"] != "SMOKE"), ("density", P["flow"] != "FIRE")) if on]
        for a in attrs:
            f.keyframe_insert(a, frame=P["stop"])
            setattr(f, a, 0.0)
            f.keyframe_insert(a, frame=P["stop"] + 1)

    fire, smoke = fire_material(P.get("glow", 6.0), P.get("fade")), smoke_material()
    dom.data.materials.append(fire)

    cam = bpy.data.cameras.new("cam")
    cam.type = "ORTHO"
    cam.ortho_scale = VIEW
    co = bpy.data.objects.new("cam", cam)
    sc.collection.objects.link(co)
    sc.camera = co
    co.location = (0, -6, FLOOR)
    co.rotation_euler = (math.pi / 2, 0, 0)
    sun = bpy.data.lights.new("sun", "SUN")
    so = bpy.data.objects.new("sun", sun)
    sc.collection.objects.link(so)
    so.rotation_euler = (0.9, -0.5, 0)
    world = bpy.data.worlds.new("w")
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (1, 1, 1, 1)

    d.cache_frame_start, d.cache_frame_end = 1, last
    with bpy.context.temp_override(scene=sc, object=dom, active_object=dom, selected_objects=[dom]):
        bpy.ops.fluid.bake_all()

    n = 0
    for fr in range(first, last + 1, step):
        sc.frame_set(fr)
        tongues = fire.node_tree.nodes.get("tongues")
        if tongues:
            tongues.inputs["W"].default_value = fr * 0.09  # the noise rises and churns
        if "fire" in P["passes"]:
            dom.data.materials[0] = fire
            sc.render.film_transparent = False
            bg.inputs["Strength"].default_value = 0.0
            sun.energy = 0.0
            path = os.path.join(OUT, f"{name}_fire_{n:02d}.png")
            sc.render.filepath = path
            bpy.ops.render.render(write_still=True)
            additive(path)
        if "smoke" in P["passes"]:
            dom.data.materials[0] = smoke
            sc.render.film_transparent = True
            bg.inputs["Strength"].default_value = 0.5
            sun.energy = 3.0
            sc.render.filepath = os.path.join(OUT, f"{name}_smoke_{n:02d}.png")
            bpy.ops.render.render(write_still=True)
        n += 1
    return n


os.makedirs(OUT, exist_ok=True)
meta = {"scale": 1, "pivots": {"*": [CELL / 2, PIVOT_Y]}, "animations": {}}
meta_path = os.path.join(OUT, "pack.json")
if ONLY and os.path.exists(meta_path):
    with open(meta_path) as fh:
        meta = json.load(fh)
if not ONLY or ONLY == "naga_head":
    naga_head()
    meta["pivots"]["naga_head"] = [CELL / 2, CELL / 2]
    print("naga_head: rendered", flush=True)
for name, P in SIMS.items():
    if ONLY and name != ONLY:
        continue
    t = time.time()
    count = run(name, P)
    for p in P["passes"]:
        anim = f"{name}_{p}"
        meta["animations"][anim] = {"frames": f"{anim}_*", "fps": P["fps"], "loop": P["loop"]}
    print(f"{name}: {count} frames in {time.time() - t:.0f} s", flush=True)
with open(meta_path, "w") as fh:
    json.dump(meta, fh, indent=2)
