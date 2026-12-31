# Blender script: export simple vanity GLB models.
import math
import os
import sys

import bpy

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
OUT = os.path.join(ROOT, "apps/web/public/vanity/specials/models")
os.makedirs(OUT, exist_ok=True)

ITEMS = [
    "midnight-coupe",
    "chrome-taxi",
    "rust-van",
    "gold-limo",
    "mini-kart",
    "night-scooter",
    "pickup-truck",
    "sports-bike",
    "hover-sedan",
    "armored-suv",
    "gold-rolex",
    "crystal-skull",
    "cursed-amulet",
    "floating-orb",
    "dragon-egg",
    "rubber-chicken",
    "whoopee-cushion",
    "party-dildo",
    "pixel-dust-jar",
    "neon-capsule",
    "glow-mushroom-vial",
    "disco-ball",
    "toy-rocket",
    "gold-bar",
    "lava-lamp",
]


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, color, metallic=0.2, rough=0.35):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = rough
    return m


def add_cube(loc, scale, material):
    bpy.ops.mesh.primitive_cube_add(location=loc)
    ob = bpy.context.active_object
    ob.scale = scale
    ob.data.materials.append(material)
    return ob


def add_uv(loc, scale, material):
    bpy.ops.mesh.primitive_uv_sphere_add(location=loc, segments=24, ring_count=16)
    ob = bpy.context.active_object
    ob.scale = scale
    ob.data.materials.append(material)
    return ob


def add_cyl(loc, scale, material, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(location=loc, vertices=24)
    ob = bpy.context.active_object
    ob.scale = scale
    ob.rotation_euler = rot
    ob.data.materials.append(material)
    return ob


def car(color):
    body = mat("body", color, 0.6, 0.25)
    dark = mat("dark", (0.05, 0.05, 0.05), 0.1, 0.4)
    glass = mat("glass", (0.3, 0.6, 0.8), 0.1, 0.05)
    add_cube((0, 0, 0.35), (1.4, 0.6, 0.28), body)
    add_cube((0.1, 0, 0.68), (0.7, 0.52, 0.22), glass)
    for x in (-0.85, 0.85):
        for y in (-0.55, 0.55):
            add_cyl((x, y, 0.18), (0.18, 0.18, 0.08), dark, (math.pi / 2, 0, 0))


def bike():
    metal = mat("metal", (0.7, 0.7, 0.75), 0.8, 0.2)
    rubber = mat("rubber", (0.05, 0.05, 0.05), 0.0, 0.6)
    add_cyl((-0.7, 0, 0.4), (0.4, 0.4, 0.06), rubber, (math.pi / 2, 0, 0))
    add_cyl((0.7, 0, 0.4), (0.4, 0.4, 0.06), rubber, (math.pi / 2, 0, 0))
    add_cube((0, 0, 0.7), (0.7, 0.08, 0.08), metal)


def watch():
    gold = mat("gold", (0.83, 0.69, 0.22), 1.0, 0.18)
    face = mat("face", (0.05, 0.05, 0.04), 0.2, 0.2)
    add_cyl((0, 0, 0), (0.7, 0.7, 0.08), gold)
    add_cyl((0, 0, 0.09), (0.52, 0.52, 0.03), face)
    add_cube((0, 0, -0.02), (0.18, 0.9, 0.05), gold)


def skull():
    bone = mat("bone", (0.7, 0.9, 1.0), 0.1, 0.15)
    add_uv((0, 0, 0.2), (0.55, 0.5, 0.6), bone)
    add_cube((0, 0, -0.35), (0.28, 0.22, 0.18), bone)


def dildo():
    pink = mat("pink", (0.86, 0.35, 0.55), 0.05, 0.4)
    add_cyl((0, 0, 0.2), (0.18, 0.18, 0.7), pink)
    add_uv((0, 0, 0.95), (0.22, 0.22, 0.22), pink)
    add_uv((0, 0, -0.55), (0.32, 0.32, 0.16), pink)


def orb():
    glow = mat("glow", (0.4, 0.2, 1.0), 0.2, 0.05)
    add_uv((0, 0, 0.4), (0.55, 0.55, 0.55), glow)


def jar():
    glass = mat("glass", (0.3, 0.9, 0.7), 0.0, 0.05)
    lid = mat("lid", (0.2, 0.2, 0.2), 0.6, 0.3)
    add_cyl((0, 0, 0.2), (0.4, 0.4, 0.5), glass)
    add_cyl((0, 0, 0.75), (0.42, 0.42, 0.08), lid)


def rocket():
    body = mat("body", (0.9, 0.9, 0.92), 0.4, 0.3)
    nose = mat("nose", (0.9, 0.2, 0.15), 0.3, 0.3)
    add_cyl((0, 0, 0.2), (0.25, 0.25, 0.7), body)
    add_uv((0, 0, 0.95), (0.25, 0.25, 0.3), nose)


def goldbar():
    gold = mat("gold", (0.9, 0.75, 0.2), 1.0, 0.2)
    add_cube((0, 0, 0.2), (0.8, 0.35, 0.18), gold)


def lamp():
    glass = mat("glass", (0.9, 0.3, 0.1), 0.0, 0.1)
    base = mat("base", (0.15, 0.15, 0.15), 0.5, 0.3)
    add_cyl((0, 0, 0.1), (0.35, 0.35, 0.1), base)
    add_cyl((0, 0, 0.7), (0.28, 0.28, 0.55), glass)


def chicken():
    yellow = mat("y", (0.95, 0.8, 0.15), 0.0, 0.45)
    red = mat("r", (0.8, 0.1, 0.1), 0.0, 0.4)
    add_uv((0, 0, 0.35), (0.45, 0.35, 0.35), yellow)
    add_uv((0.4, 0, 0.6), (0.22, 0.2, 0.22), yellow)
    add_cube((0.62, 0, 0.58), (0.12, 0.05, 0.04), red)


def cushion():
    red = mat("r", (0.8, 0.15, 0.2), 0.0, 0.5)
    add_uv((0, 0, 0.2), (0.7, 0.7, 0.22), red)


def egg():
    shell = mat("s", (0.3, 0.7, 0.35), 0.2, 0.25)
    add_uv((0, 0, 0.45), (0.4, 0.4, 0.55), shell)


def amulet():
    gold = mat("g", (0.8, 0.65, 0.2), 0.9, 0.2)
    gem = mat("gem", (0.5, 0.1, 0.7), 0.2, 0.1)
    add_cyl((0, 0, 0.1), (0.45, 0.45, 0.06), gold)
    add_uv((0, 0, 0.2), (0.22, 0.22, 0.12), gem)


def disco():
    chrome = mat("c", (0.8, 0.85, 0.9), 1.0, 0.05)
    add_uv((0, 0, 0.5), (0.55, 0.55, 0.55), chrome)


def capsule():
    a = mat("a", (0.2, 0.9, 1.0), 0.1, 0.2)
    b = mat("b", (1.0, 0.2, 0.6), 0.1, 0.2)
    add_cyl((0, 0, 0.15), (0.22, 0.22, 0.28), a)
    add_uv((0, 0, 0.45), (0.22, 0.22, 0.22), b)
    add_uv((0, 0, -0.15), (0.22, 0.22, 0.22), a)


BUILDERS = {
    "midnight-coupe": lambda: car((0.08, 0.1, 0.18)),
    "chrome-taxi": lambda: car((0.95, 0.82, 0.15)),
    "rust-van": lambda: car((0.45, 0.22, 0.12)),
    "gold-limo": lambda: car((0.75, 0.62, 0.18)),
    "mini-kart": bike,
    "night-scooter": bike,
    "pickup-truck": lambda: car((0.2, 0.35, 0.2)),
    "sports-bike": bike,
    "hover-sedan": lambda: car((0.2, 0.6, 0.8)),
    "armored-suv": lambda: car((0.15, 0.16, 0.14)),
    "gold-rolex": watch,
    "crystal-skull": skull,
    "cursed-amulet": amulet,
    "floating-orb": orb,
    "dragon-egg": egg,
    "rubber-chicken": chicken,
    "whoopee-cushion": cushion,
    "party-dildo": dildo,
    "pixel-dust-jar": jar,
    "neon-capsule": capsule,
    "glow-mushroom-vial": jar,
    "disco-ball": disco,
    "toy-rocket": rocket,
    "gold-bar": goldbar,
    "lava-lamp": lamp,
}


def export(item_id: str):
    reset()
    BUILDERS[item_id]()
    path = os.path.join(OUT, f"{item_id}.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB")
    print("exported", path)


def main():
    wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else ITEMS
    for item_id in wanted:
        export(item_id)


if __name__ == "__main__":
    main()
