"""Blender side: turns sculpted parts into meshes and hair, lights them like the shop, renders a transparent cut-out."""
import math
import bpy
import numpy as np

W, H = 832, 1024
UNIT = 57 * 3.2          # pixels per unit at full size (the frame is 260 x 320 "sill" units, 3.2 px each)
CENTER_Z = -1.06


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def node_mat(name, build):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes.get('Principled BSDF')
    build(nt, b)
    return m


def principled(name, rough=0.6, metal=0.0, coat=0.0, sheen=0.0, sss=0.0, spec=0.5, bump=None, color=None, alpha=1.0, emit=0.0, trans=0.0, uneven=0.0, fibre=0.0):
    """A material that takes its colour from the vertex colour 'col' unless given one. bump: (scale, strength, kind)."""
    def build(nt, b):
        if color is None:
            a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'col'
            nt.links.new(a.outputs['Color'], b.inputs['Base Color'])
            if emit:
                nt.links.new(a.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = emit
        else:
            b.inputs['Base Color'].default_value = (*color, 1)
        b.inputs['Roughness'].default_value = rough
        b.inputs['Metallic'].default_value = metal
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = 0.15
        b.inputs['Sheen Weight'].default_value = sheen
        b.inputs['Sheen Roughness'].default_value = 0.4
        b.inputs['Specular IOR Level'].default_value = spec
        b.inputs['Alpha'].default_value = alpha
        b.inputs['Transmission Weight'].default_value = trans
        if sss:
            b.inputs['Subsurface Weight'].default_value = sss
            b.inputs['Subsurface Radius'].default_value = (1.0, 0.36, 0.2)
            b.inputs['Subsurface Scale'].default_value = 0.09
        if uneven or fibre:
            tc = nt.nodes.new('ShaderNodeTexCoord'); t = nt.nodes.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 7 if uneven else 85; t.inputs['Detail'].default_value = 5
            nt.links.new(tc.outputs['Object'], t.inputs['Vector']); r = nt.nodes.new('ShaderNodeMapRange'); nt.links.new(t.outputs[0], r.inputs[0]); r.inputs[1].default_value = 0.3; r.inputs[2].default_value = 0.7
            if uneven:
                r.inputs[3].default_value = rough - uneven; r.inputs[4].default_value = rough + uneven; nt.links.new(r.outputs[0], b.inputs['Roughness'])
            elif color is None:
                r.inputs[3].default_value = 1 - fibre; r.inputs[4].default_value = 1 + fibre
                m = nt.nodes.new('ShaderNodeVectorMath'); m.operation = 'SCALE'; nt.links.new(a.outputs['Color'], m.inputs[0]); nt.links.new(r.outputs[0], m.inputs['Scale']); nt.links.new(m.outputs[0], b.inputs['Base Color'])
        if bump:
            sc, st, kind = bump
            tc = nt.nodes.new('ShaderNodeTexCoord')
            if kind == 'weave':
                t = nt.nodes.new('ShaderNodeTexMagic'); t.inputs['Scale'].default_value = sc; t.turbulence_depth = 1
            else:
                t = nt.nodes.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = sc; t.inputs['Detail'].default_value = 3
            nt.links.new(tc.outputs['Object'], t.inputs['Vector'])
            bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = st; bp.inputs['Distance'].default_value = 0.02
            nt.links.new(t.outputs[0], bp.inputs['Height'])
            nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
    return node_mat(name, build)


def hair_mat(name, color, rough=0.32, shine=0.35, vary=0.35):
    """Soft, slightly glossy strands: colour varies strand to strand and lightens to the tip."""
    def build(nt, b):
        info = nt.nodes.new('ShaderNodeHairInfo')
        ramp = nt.nodes.new('ShaderNodeMapRange')
        ramp.inputs['To Min'].default_value = 1 - vary; ramp.inputs['To Max'].default_value = 1 + vary
        nt.links.new(info.outputs['Random'], ramp.inputs['Value'])
        mul = nt.nodes.new('ShaderNodeVectorMath'); mul.operation = 'SCALE'; mul.inputs[0].default_value = color
        nt.links.new(ramp.outputs[0], mul.inputs['Scale'])
        nt.links.new(mul.outputs[0], b.inputs['Base Color'])
        b.inputs['Roughness'].default_value = rough
        b.inputs['Specular IOR Level'].default_value = shine
        b.inputs['Anisotropic'].default_value = 0.6
    return node_mat(name, build)


def add_mesh(name, verts, faces, mat, col=None, parent=None):
    me = bpy.data.meshes.new(name)
    n, m = len(verts), len(faces)
    if n == 0:
        return None
    k = faces.shape[1]
    me.vertices.add(n); me.vertices.foreach_set('co', np.asarray(verts, np.float32).ravel())
    me.loops.add(m * k); me.loops.foreach_set('vertex_index', np.asarray(faces, np.int32).ravel())
    me.polygons.add(m); me.polygons.foreach_set('loop_start', np.arange(0, m * k, k, dtype=np.int32))
    me.update(calc_edges=True); me.validate()
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    if col is not None:
        a = me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT')
        c = np.ones((n, 4), np.float32); c[:, :3] = col
        a.data.foreach_set('color', c.ravel())
    ob = bpy.data.objects.new(name, me)
    ob.data.materials.append(mat)
    bpy.context.scene.collection.objects.link(ob)
    if parent:
        ob.parent = parent
    return ob


def add_hair(name, paths, radius, mat, parent=None):
    """paths: (strands, points, 3); radius: (strands, points) or (points,)."""
    s, n, _ = paths.shape
    if s == 0:
        return None
    c = bpy.data.hair_curves.new(name)
    c.add_curves([n] * s)
    c.position_data.foreach_set('vector', np.asarray(paths, np.float32).ravel())
    r = np.broadcast_to(radius, (s, n)).astype(np.float32)
    a = c.attributes.get('radius') or c.attributes.new('radius', 'FLOAT', 'POINT')
    a.data.foreach_set('value', r.ravel())
    ob = bpy.data.objects.new(name, c)
    c.materials.append(mat)
    bpy.context.scene.collection.objects.link(ob)
    if parent:
        ob.parent = parent
    return ob


def empty(name, loc=(0, 0, 0), rot=(0, 0, 0)):
    o = bpy.data.objects.new(name, None)
    o.location = loc; o.rotation_euler = [math.radians(a) for a in rot]
    bpy.context.scene.collection.objects.link(o)
    return o


def light(name, loc, target, size, power, color, shine=True):
    d = bpy.data.lights.new(name, 'AREA'); d.size = size; d.energy = power; d.color = color
    o = bpy.data.objects.new(name, d); o.location = loc
    from mathutils import Vector
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    o.visible_glossy = shine  # soft fills would show up as grey squares in the eyes
    bpy.context.scene.collection.objects.link(o)
    return o


def studio(scale=1.0, samples=48, crop=None):
    sc = bpy.context.scene
    cam = bpy.data.cameras.new('cam'); cam.type = 'PERSP'
    co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co
    dist = 17.0
    co.location = (0, -dist, CENTER_Z + 0.35); co.rotation_euler = (math.radians(90 - 1.2), 0, 0)
    cam.sensor_fit = 'VERTICAL'; cam.sensor_height = 24
    cam.lens = 24 * dist / (H / UNIT)
    # warm shop lamp from the upper left, cool street light behind on both edges, green-grey bounce from the counter
    light('key', (-3.6, -4.6, 3.6), (0, -0.4, -0.3), 1.3, 620, (1.0, 0.89, 0.75))
    light('fill', (4.5, -5.0, 0.2), (0, 0, -0.8), 5.0, 115, (0.66, 0.86, 0.95), False)
    light('rimR', (3.4, 2.8, 2.4), (0, 0, -0.4), 1.6, 520, (1.0, 0.72, 0.42))
    light('rimL', (-3.8, 3.0, 1.6), (0, 0, -0.6), 1.8, 260, (0.60, 0.85, 1.0))
    light('desk', (0.4, -3.4, -4.2), (0, -0.4, -1.2), 2.5, 40, (1.0, 0.66, 0.45), False)
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.30, 0.36, 0.38, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.45
    r = sc.render
    r.engine = 'CYCLES'; r.film_transparent = True
    r.resolution_x = int(W * scale); r.resolution_y = int(H * scale); r.resolution_percentage = 100
    c = sc.cycles
    c.device = 'CPU'; c.samples = samples; c.use_adaptive_sampling = True; c.adaptive_threshold = 0.03
    c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'
    c.max_bounces = 5; c.diffuse_bounces = 2; c.glossy_bounces = 2; c.transmission_bounces = 4; c.transparent_max_bounces = 8
    r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'
    for t in ('AgX', 'Filmic', 'Standard'):
        try:
            sc.view_settings.view_transform = t; break
        except TypeError:
            pass
    try:
        sc.view_settings.look = 'AgX - Base Contrast'
    except TypeError:
        pass


def shoot(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
