"""Blender 5.x. Run from the repository root with --background --python tools/cove-studio.py."""
import bpy, bmesh, math, random
from mathutils import Vector
from math import sin, cos, pi
from pathlib import Path

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
rng = random.Random(1123)
rand = rng.uniform
mat = bpy.data.materials.new('Gouache')
mat.use_nodes = True
nodes = mat.node_tree.nodes
bsdf = nodes.get('Principled BSDF')
bsdf.inputs['Roughness'].default_value = .86
attr = nodes.new('ShaderNodeVertexColor')
attr.layer_name = 'Paint'
mat.node_tree.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
out = Path.cwd() / 'public/island-models/cove'
out.mkdir(exist_ok=True)
gold, ivory, red, bark = 'ffb74d', 'fff1c8', 'e65542', '784438'


def begin():
    global bm, paint
    bm = bmesh.new()
    paint = bm.verts.layers.float_color.new('Paint')


def xyz(v):
    return Vector((v[0], -v[2], v[1]))


def colorize(verts, color, shade=0):
    rgb = [pow(int(color[i:i+2], 16)/255, 2.2) for i in (0,2,4)]
    for v in verts:
        factor = 1 + shade * v.co.z
        v[paint] = [min(1, a * factor) for a in rgb] + [1]


def blob(pt, size, color, level=1, rough=0):
    vs = bmesh.ops.create_icosphere(bm, subdivisions=level, radius=1)['verts']
    colorize(vs, color, .46)
    for v in vs:
        v.co *= rand(1-rough,1+rough)
        v.co = xyz(pt) + Vector((v.co.x*size[0],v.co.y*size[2],v.co.z*size[1]))


def branch(a,b,r,c=bark,tip=None):
    d = xyz(b)-xyz(a)
    vs = bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=r,
                               radius2=r if tip is None else tip, depth=d.length)['verts']
    colorize(vs,c)
    rot = d.to_track_quat('Z','Y')
    for v in vs:
        v.co = (xyz(a)+xyz(b))/2 + rot @ v.co


def finish(name, offset):
    geo = bpy.data.meshes.new(name)
    bm.to_mesh(geo)
    bm.free()
    geo.update()
    geo.color_attributes.active_color_index = geo.color_attributes.render_color_index = 0
    geo.materials.append(mat)
    for face in geo.polygons:
        face.use_smooth = True
    obj = bpy.data.objects.new(name,geo)
    bpy.context.collection.objects.link(obj)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(filepath=str(out/(name+'.glb')), use_selection=True,
        export_vertex_color='ACTIVE', export_animations=False, export_format='GLB')
    obj.location = xyz(offset)


def bloom(pt,r,c):
    x,y,z = pt
    for j in range(5):
        a = j*2*pi/5
        blob((x+r*cos(a),y+r*sin(a),z),(.83*r,.83*r,.54*r),c)
    blob((x,y,z+r*.45),(.68*r,)*3,gold)


def crown(x,y,z,r,pal):
    # Wind-shaped sprays of folded leaves break up the outline of each bough.
    blob((x,y,z),(r*.87,.49*r,r*.82),pal[0],2,.18)
    for j in range(12):
        a = j*2.4
        u = rand(.52,.84)*r if j < 8 else rand(.12,.45)*r
        h = y+r*(rand(-.16,.23) if j<8 else rand(.25,.45))
        px,pz = x+u*cos(a), z+u*sin(a)
        blob((px,h,pz),(.47*r,.31*r,.43*r),pal[1+j%2],1,.19)
        for k in range(15):
            b = 2.4*k+a
            length = rand(.14,.32)*r
            d = rand(.08,.42)*r
            p = Vector((px+d*cos(b),h+r*.26-d*.39,pz+d*sin(b)))
            f = Vector((cos(b),rand(-.35,.62),sin(b)))*length
            s = Vector((-sin(b),rand(-.23,.23),cos(b)))*length*.43
            vs = [bm.verts.new(xyz(v)) for v in (p,p+f*.45+s,p+f,p+f*.45-s,p+f*.46+Vector((0,length*.23,0)))]
            for l in range(4):
                bm.faces.new((vs[(l+1)%4],vs[l],vs[4]))
            colorize(vs,rng.choice(pal[1:] if j<8 else pal[2:]))


for i,(name,pal) in enumerate([
    ('broadleaf',['38584e','527966','779474','a8b587']),
    ('blossom',['955f67','bb7e82','da9c99','efc7b5']),
    ('bush',['395f57','567965','849a74','acb589'])]):
    begin()
    if i < 2:
        branch((0,-.12,0),(.13,1.55,0),.173,tip=.109)
        branch((.13,1.51,0),(-.12,2.85,.06),.119,tip=.05)
        for j in range(5):
            a=j*2.4
            branch((.04,.39,0),(.34*cos(a),-.04,.34*sin(a)),.094,tip=.038)
            end=(rand(.79,1.11)*cos(a),1.85+.21*j,.94*sin(a))
            elbow=(end[0]*.68,end[1]-.48,end[2]*.68)
            branch((.1-j*.035,1.06+.18*j,0),elbow,.088,tip=.061)
            branch(elbow,end,.063,tip=.038)
            crown(*end,rand(.66,.93),pal)
        crown(-.09,3.13,.05,1.03,pal)
    else:
        crown(0,.36,0,.87,pal)
        for j in range(7):
            a=j*2.4
            bloom((.83*cos(a),.73+rand(-.2,.2),.83*sin(a)),.09,ivory if j%2 else 'ffd167')
    finish(name,(i*5,0,-6))

# Local +Z is the entrance. Dimensions match the landmark footprints in island units.
for i,(name,c,edge,depth) in enumerate([
    ('Pearl','ff948d','64c4c3',3.1), ('Pepper','e94731','ffbd36',2.8),
    ('Ink','247e83','ff9965',3.05), ('Sakura','ca5484','ffc188',3.05),
    ('Tide','2387a1','f78846',3.2), ('Starlight','454480','f1be5e',3.5)]):
    begin()
    for side in [-1,1]:
        x = side*(2.04 if i!=3 else 1.83)
        z = depth-[.72,.25,.58,.12,.62,.88][i]
        height = [1.33,1.83,1.62,2.13,1.6,1.92][i]
        branch((x,0,z),(x,height,z),.078,bark)
        branch((x,.02,z),(x,.3,z),.18,'b99476',.13)
        for t in [height-.41,height+.03]:
            branch((x,t,z),(x,t+.075,z),.235,c,.195)
        blob((x,height-.15,z),(.2,.29,.2),'ffcd62',2)
        blob((x,height+.14,z),(.091,.114,.091),gold,2)
        if i in (1,2,4):
            for k in range(3):
                x0=x+side*.23
                branch((x0,height-.25*k,z),(x0,height-.25*(k+1),z),.13,c if k!=1 else edge)
            branch((x,height,z),(x0+side*.14,height,z),.04,bark)
        if i == 5:
            for k in range(4):
                a=k*pi/2
                branch((x,height+.21,z),(x+.29*cos(a),height+.21+.29*sin(a),z),.087,gold,.004)
        for j in range(2 if i==0 and side<0 else 5):
            u=x+side*(j*.34-.35)
            w=z+.23-.085*j
            h = rand(.22,.42)
            blob((u,h*.48,w),(.35,h*.7,.34),rng.choice(['456757','708356','81926f']),2,.15)
            for k in range(6):
                a=k*2.4
                leaf=(u+.21*cos(a),h*.84,w+.22*sin(a))
                blob(leaf,(.15,.13,.14),rng.choice(['658568','8c9e6c','53755f']),1,.14)
                if k in (0,1,3):
                    bloom((leaf[0],h+rand(.02,.18),leaf[2]+.07),rand(.038,.085),[ivory,c,edge][(j+k)%3])
    finish(name,(i%3*9,0,i//3*6))

bpy.ops.wm.save_as_mainfile(filepath=str(Path.cwd()/'art/island/CoveStudio.blend'),compress=True)
