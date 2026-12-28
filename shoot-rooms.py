"""Render every built room from the same three-quarter view, headless.

Run:  blender -b --factory-startup -P shoot-rooms.py -- <project dir>
Writes rooms-shots/<n>.png (480x480).
"""
import json
import os
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PROJ = argv[0].replace('\\', '/')
OUT = os.path.join(PROJ, 'rooms-shots')
os.makedirs(OUT, exist_ok=True)
MAN = json.load(open(os.path.join(PROJ, 'tiles', 'manifest.json'), encoding='utf-8'))
S = 20.48

for room in MAN['rooms']:
    n = room['n']
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(PROJ, 'rooms', f'{n}-room.glb'))
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 32
    sc.cycles.use_denoising = True
    sc.render.resolution_x = 480
    sc.render.resolution_y = 480
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    sc.view_settings.exposure = 0.75

    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.03, 0.04, 0.055, 1.0)
    bg.inputs[1].default_value = 1.0
    sc.world = world

    sun_d = bpy.data.lights.new('sun', 'SUN')
    sun_d.energy = 4.6
    sun_d.angle = 0.06
    sun = bpy.data.objects.new('sun', sun_d)
    sc.collection.objects.link(sun)
    sun.rotation_euler = (0.72, 0.0, 0.62)

    fill_d = bpy.data.lights.new('fill', 'SUN')
    fill_d.energy = 1.1
    fill_d.color = (0.62, 0.78, 1.0)
    fill = bpy.data.objects.new('fill', fill_d)
    sc.collection.objects.link(fill)
    fill.rotation_euler = (1.05, 0.0, -2.3)

    # a warm lamp over the middle of the room, so the stone reads as lit from
    # inside and the walls throw shadows across the floor
    lamp_d = bpy.data.lights.new('lamp', 'POINT')
    lamp_d.energy = 900.0
    lamp_d.color = (1.0, 0.72, 0.45)
    lamp_d.shadow_soft_size = 0.6
    lamp = bpy.data.objects.new('lamp', lamp_d)
    sc.collection.objects.link(lamp)
    lamp.location = (0.0, 2.4, 0.0)

    cam_d = bpy.data.cameras.new('cam')
    cam_d.lens = 34
    cam = bpy.data.objects.new('cam', cam_d)
    sc.collection.objects.link(cam)
    sc.camera = cam
    loc = Vector((S * 0.30, -S * 0.94, S * 0.66))
    tgt = Vector((0.0, 0.0, 0.85))
    cam.location = loc
    cam.rotation_euler = (tgt - loc).to_track_quat('-Z', 'Y').to_euler()

    sc.render.filepath = os.path.join(OUT, f'{n}.png')
    bpy.ops.render.render(write_still=True)
    print('shot', n, room['name'])
