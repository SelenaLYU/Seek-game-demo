"""Build an editable, vertex-painted island in Blender. Run via build-island.mjs."""
import bpy
from math import sin, cos, pi, hypot
from pathlib import Path
import json
from random import Random

cache = Path.cwd() / 'node_modules/.cache/island-tools'
data = json.loads((cache / 'surface.json').read_text())
n, scale, sea = data['segments'], data['scale'], data['sea']
rng = Random(312)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
paint = bpy.data.materials.new('Wildflower coast')
paint.use_nodes = True
nodes = paint.node_tree.nodes
bsdf = nodes.get('Principled BSDF')
bsdf.inputs['Roughness'].default_value = 0.94
attribute = nodes.new('ShaderNodeVertexColor')
attribute.layer_name = 'Tint'
paint.node_tree.links.new(attribute.outputs['Color'], bsdf.inputs['Base Color'])


def make_mesh(name, coords, faces, colors, smooth):
    geo = bpy.data.meshes.new(name)
    geo.from_pydata(coords, [], faces)
    geo.update()
    geo.materials.append(paint)
    if smooth:
        geo.polygons.foreach_set('use_smooth', [True] * len(geo.polygons))
    attr = geo.color_attributes.new(name='Tint', type='BYTE_COLOR', domain='POINT')
    for point, rgb in zip(attr.data, colors):
        point.color_srgb = (*[min(1, max(0, v / 255)) for v in rgb], 1)
    geo.color_attributes.active_color_index = geo.color_attributes.render_color_index = 0
    obj = bpy.data.objects.new(name, geo)
    bpy.context.collection.objects.link(obj)
    return obj


def mix(a, b, t):
    t = max(0, min(1, t))
    return tuple(p + (q - p) * t for p, q in zip(a, b))


def tint(c, k):
    return tuple(v * k for v in c)


# The last row is shared with the cliffs. No detached wall or open radial seam.
coords, colors = [], []
idx = data['indices']
faces = list(zip(idx[0::3], idx[1::3], idx[2::3]))
for x, y, z, edge, creek, trail in data['samples']:
    coords.append((x * scale, -z, y))
    w = sin(0.68*x + 0.47*z) * cos(0.83*z - 0.26*x) + 0.32*sin(1.7*x - 2.2*z)
    meadow = mix((105,146,117), (177,186,130), .49 + w*.33 + .14*sin(z))
    meadow = mix(meadow, (81,123,110), (y-3)*.11)
    stone = mix((111,122,131), (191,169,142), .55 + w*.25)
    sand = mix((208,174,137), (240,221,184), .58 + .35*w)
    c = mix(meadow, stone, 1-edge*.72 + w*.36)
    c = mix(c, sand, min((z-7)*.22, (2-y)*.62 + w*.28 + (z-15)*.065))
    c = mix(c, (173,150,113), (1.26-trail+w*.14)*2.5)
    c = mix(c, (231,206,163), (1.04-trail+w*.11)*2.6)
    c = mix(c, (80,123,103), (1.88-creek+w*.15)*1.45)
    c = mix(c, (190,211,188), (1.31-creek+w*.12)*3.5)
    c = mix(c, (76,147,156), (1.04-creek+w*.08)*3.1)
    c = mix(c, (129,189,182), (.65-creek)*1.4 + w*.15)
    colors.append(tint(c, 1 + .027*sin(4*x+z)*cos(z*5-x)))

rim = data['samples'][-n:]
for layer, drop in enumerate([0.19, 0.67, 1.13]):
    start = len(coords)
    for i, (x, y, z, *_) in enumerate(rim):
        a = 2*pi*i/n
        offset = (0.22 + drop * 0.94) * (1 + 0.33*sin(a*28) + 0.23*cos(a*43))
        h = y - (max(0, y-sea) + 0.32) * drop
        coords.append(((x+offset*sin(a))*scale, -z-offset*cos(a), h))
        c = mix((104, 110, 134), (211, 179, 143), 0.58+0.24*cos(a*34))
        colors.append(tint(c if z < 12 else (232, 200, 152), 1.0 - drop*0.23))
        j = start + i
        k = start + (i+1) % n
        faces.extend([(j-n, j, k), (j-n, k, k-n)])
land = make_mesh('TidalMeadow', coords, faces, colors, True)

# Broken shelves and tilted sandstone stacks emerge in groups, leaving the beach open.
coords, faces, colors = [], [], []
def stack(x, z, r, top, moss):
    sides = rng.randint(6, 9)
    yaw = rng.random() * 2*pi
    aspect = rng.uniform(0.54, 1.1)
    tilt = rng.uniform(-0.35, 0.35)
    base = rng.choice([(155, 151, 145), (154, 156, 170), (188, 167, 146), (133, 141, 153)])
    shape = [rng.uniform(0.82, 1.18) for _ in range(sides)]
    for layer, (height, width) in enumerate([(-0.44, 1.0), (0.33, 0.98), (0.84, 0.76), (1, 0.50)]):
        first = len(coords)
        for j in range(sides):
            a = yaw + 2*pi*j/sides
            size = r * width * shape[j] * rng.uniform(0.91, 1.09)
            h = sea + (top-sea) * (height + 0.085*cos(a) + rng.uniform(-0.046, 0.046))
            coords.append((x+size*cos(a)+height*r*tilt, -z+size*sin(a)*aspect, h))
            color = mix(base, (243, 218, 172), height * 0.53)
            if moss and layer == 3:
                color = (151, 182, 98)
            colors.append(tint(color, rng.uniform(0.90, 1.04) * (0.77 + height*0.25)))
            if layer:
                p, q = first+j, first+(j+1) % sides
                faces.append((p-sides, q-sides, q, p))
    faces.append(tuple(range(first, first+sides)))


for i, (x, y, z, _, creek, trail) in enumerate(rim):
    a = 2*pi*i/n
    if creek < 2 or trail < 3 or (x < -15 and z > 15):
        continue
    promontory = sin(8*a+0.4) + 0.4*sin(19*a)
    if rng.random() > (0.18 if z > 11 else 0.46) + promontory * 0.17:
        continue
    size = rng.uniform(0.62, 1.65)
    top = max(sea+size*0.72, y+rng.uniform(-0.58, 0.8))
    stack(x*scale+sin(a)*0.72, z+cos(a)*0.72, size, top, top > 0.6 and rng.random() < 0.36)
    for _ in range(rng.randint(1, 3)):
        h = rng.uniform(0.14, 0.78)
        stack(x*scale+sin(a)*2.2+rng.uniform(-1,1), z+cos(a)*2.2+rng.uniform(-1,1), h*1.36, sea+h, False)
make_mesh('WeatheredLedges', coords, faces, colors, False)

coords, faces, colors = [], [], []
for x, z, size in [(-11,26,1.6), (0,21,0.78), (24,22,1.3), (35,11,1.8), (-38,5,1.8), (-31,-22,2.2), (36,-19,1.6), (3,-32,1.5)]:
    for j in range(8):
        r = size if not j else size*rng.uniform(0.16, 0.76)
        stack(x+rng.uniform(-1.5,1.5)*size, z+rng.uniform(-0.8,0.8)*size, r, sea+r*1.16, False)
make_mesh('OuterReefs', coords, faces, colors, False)

# Grow small fans on meadow edges. Each blade shares its root with a terrain vertex.
coords, faces, colors = [], [], []
for i, (x, y, z, edge, creek, trail) in enumerate(data['samples']):
    if i < n or edge < .65 or (z > 12 and y < 1.2):
        continue
    if creek < .79:
        if rng.random() < .075:
            k = len(coords)
            r = rng.uniform(.06,.22)
            for dx,dz in [(-r,0),(0,r*.25),(r,0),(0,-r*.25)]:
                coords.append((x*scale+dx,-z-dz,y+.018))
                colors.append((201,229,215))
            faces.append((k,k+1,k+2,k+3))
        continue
    if trail < 1.09 or creek < 1.1:
        continue
    chance = .21 if trail < 1.76 or creek < 2.15 else .028
    if rng.random() > chance * min(1,hypot(x,z)/10):
        continue
    h = rng.uniform(.06,.17)
    for j in range(7):
        a = j*2.4 + x
        k = len(coords)
        r = h*rng.uniform(.54,1.38)
        dx,dz = cos(a)*r,sin(a)*r
        u,v = x*scale+dx*.57,-z+dz*.57
        coords.extend([(u-dz*.1,v+dx*.1,y-.02),(u+dz*.1,v-dx*.1,y-.02),
                       (u+dx*.22-dz*.11,v+dz*.22+dx*.11,y+r*.62),
                       (u+dx*.22+dz*.11,v+dz*.22-dx*.11,y+r*.62),
                       (u+dx*.85,v+dz*.85,y+r)])
        colors.extend([(122,151,108),(123,153,105),(154,179,123),(156,174,126),
                       rng.choice([(192,205,147),(215,208,156),(164,186,135)])])
        faces.extend([(k,k+1,k+3,k+2),(k+2,k+3,k+4)])
make_mesh('MeadowFringe', coords, faces, colors, False)

bpy.context.view_layer.objects.active = land
for area in bpy.context.screen.areas:
    if area.type == 'VIEW_3D':
        view = area.spaces.active
        view.shading.color_type = 'VERTEX'
        view.overlay.show_overlays = False
        view.region_3d.view_distance = 102
        view.region_3d.view_rotation = (0.89, 0.456, 0, 0)
bpy.ops.wm.save_as_mainfile(filepath=str(Path.cwd() / 'art/island/MemoryCove.blend'), compress=True)
bpy.ops.export_scene.gltf(filepath=str(cache / 'coast.glb'), export_format='GLB',
                          export_vertex_color='ACTIVE', export_yup=True, export_animations=False)
