"""Build one real 3D room per tile, in Blender, from tiles/manifest.json.

Run:  "D:/Blender 5.2/blender.exe" -b --factory-startup -P build-rooms.py -- <project dir>

What it makes, per room:
  * a floor carved into stone terraces: every cell is a flat slab at one of four
    levels, joined by vertical risers, so the relief is real geometry with crisp
    steps and pits. The slabs are textured with the real paving map, not the
    painted plate: no painted floor, props or glow is drawn on the floor
  * four walls whose thickness is the manifest's painted wall band *capped* so a
    doorway is never at the end of a long tunnel
  * a stone reveal under every doorway, exactly as deep as its wall

Exports rooms/<n>-room.glb and rooms/index.json (measured facts, cross-checked by
the page against the manifest).
"""

import bpy
import json
import math
import os
import sys
import time

import numpy as np
from mathutils.bvhtree import BVHTree

# --------------------------------------------------------------- parameters ---
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PROJ = argv[0] if argv else os.getcwd()
ONLY = {int(a) for a in argv[1:]} if len(argv) > 1 else set()

EDGES = ('N', 'E', 'S', 'W')
SCALE = 2              # rooms are drawn at twice the tile's own scale
ART = 0.01             # 1 art px = 0.01 m at the tile's own scale
DOOR_H = 2.30          # not in the art; held so a 2.3 m door reads as a door
H = 3.20               # wall height, also not in the art
CELL = 0.30            # one paving stone, metres
REGION = 2             # cells per terrace block: the carving is chunky, not contoury
JOINT = 0.015          # half-width of the joint between two paving stones
JOINT_D = 0.03         # how deep that joint is cut
STEP = 0.22            # riser height per level
LEVELS = (-2, -1, 0, 1)
PIT, DIP, RISE = -2, -1, 1

with open(os.path.join(PROJ, 'tiles', 'manifest.json'), 'r', encoding='utf-8') as f:
    MAN = json.load(f)

S_PX = MAN['tile']['width']
M = ART * SCALE                       # metres per art px in this scene
S = S_PX * M                          # room side, metres
DOOR_W = MAN['tile']['doorwayWidth'] * ART
CAP = DOOR_W / 2.0                    # passage is one door-width deep in total


def depth_px(room, e):
    return room['doorways'][e]['depth']


def depth_m(room, e):
    return depth_px(room, e) * M


def reveal(room, e):
    """Wall thickness: the painted band, capped so the passage stays door-shaped."""
    return min(depth_m(room, e), CAP)


def wall_rot(e):
    return {'N': 0.0, 'S': math.pi, 'E': math.pi / 2.0, 'W': -math.pi / 2.0}[e]


def wall_xz(e, a, d):
    """World (x, z) of a point on edge e: a along the edge, d into the room."""
    if e == 'N':
        return (-S / 2 + a, -S / 2 + d)
    if e == 'S':
        return (-S / 2 + a, S / 2 - d)
    if e == 'W':
        return (-S / 2 + d, -S / 2 + a)
    return (S / 2 - d, -S / 2 + a)


# ------------------------------------------------------------- mesh building ---
SHADE = 1.0            # vertex-colour multiplier for the face being built
AUTO_UV = False        # props: map each face in metres by its own normal
TEX_TILE = 0.85        # metres per texture tile on auto-mapped faces


class MeshBuilder:
    def __init__(self):
        self.verts = []
        self.faces = []
        self.uvs = []
        self.mats = []
        self.shade = []
        self._index = {}

    def vid(self, x, y, z):
        key = (round(x, 5), round(y, 5), round(z, 5))
        i = self._index.get(key)
        if i is None:
            i = len(self.verts)
            self._index[key] = i
            self.verts.append((x, y, z))
        return i

    def quad(self, pts, want, uv, mat):
        if AUTO_UV:                             # world-scale UVs from the face normal
            ax = max(range(3), key=lambda k: abs(want[k]))
            if ax == 1:
                uv = [(p[0] / TEX_TILE, p[2] / TEX_TILE) for p in pts]
            elif ax == 0:
                uv = [(p[2] / TEX_TILE, p[1] / TEX_TILE) for p in pts]
            else:
                uv = [(p[0] / TEX_TILE, p[1] / TEX_TILE) for p in pts]
        elif len({(round(u[0], 4), round(u[1], 4)) for u in uv}) < 3:
            # no useful UVs on this face: give it metric ones so normal-map
            # tangents can be computed for the whole mesh
            uv = [(p[0] * 0.9 + p[2] * 0.4, p[1] * 0.9 + p[2] * 0.2) for p in pts]
        a = np.subtract(pts[1], pts[0])
        b = np.subtract(pts[2], pts[0])
        n = np.cross(a, b)
        if float(np.dot(n, want)) < 0:          # keep every face facing out
            pts = list(reversed(pts))
            uv = list(reversed(uv))
        self.faces.append(tuple(self.vid(*p) for p in pts))
        self.uvs.append(uv)
        self.mats.append(mat)
        sh = SHADE
        if AUTO_UV:                             # baked occlusion: darker near the floor
            y = sum(p[1] for p in pts) / len(pts) - PROP_Y
            sh *= 0.68 + 0.32 * max(0.0, min(1.0, y / 1.1))
        self.shade.append(sh)

    poly = quad                                  # quads, lids, anything convex

    def box(self, x0, x1, y0, y1, z0, z1, mat, uvfn):
        # eight corners, six quads, each with its own in-plane parameters
        def uv(along, up):
            return uvfn(along, up)

        def P(x, y, z):
            return (x, y, z)

        sx, sy, sz = x1 - x0, y1 - y0, z1 - z0
        # -x / +x
        self.quad([P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0)], (-1, 0, 0),
                  [uv(0, 0), uv(sz, 0), uv(sz, sy), uv(0, sy)], mat)
        self.quad([P(x1, y0, z1), P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1)], (1, 0, 0),
                  [uv(0, 0), uv(sz, 0), uv(sz, sy), uv(0, sy)], mat)
        # -y / +y
        self.quad([P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)], (0, -1, 0),
                  [uv(0, 0), uv(sx, 0), uv(sx, sz), uv(0, sz)], mat)
        self.quad([P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0), P(x0, y1, z0)], (0, 1, 0),
                  [uv(0, 0), uv(sx, 0), uv(sx, sz), uv(0, sz)], mat)
        # -z / +z
        self.quad([P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0), P(x1, y0, z0)], (0, 0, -1),
                  [uv(0, 0), uv(0, sy), uv(sx, sy), uv(sx, 0)], mat)
        self.quad([P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1), P(x0, y0, z1)], (0, 0, 1),
                  [uv(0, 0), uv(0, sy), uv(sx, sy), uv(sx, 0)], mat)


# ------------------------------------------------------------- baked AO ---
AO_RAYS = 12            # rays per vertex
AO_MAXD = 2.4           # metres: how far a surface can shade another
AO_FLOOR = 0.24         # darkest a fully blocked corner can go


def bake_vertex_ao(verts, faces):
    """Ray-traced ambient occlusion, baked into the vertex colours.

    Every vertex shoots a cosine-weighted fan of rays into the hemisphere
    above its own normal, against the room's own triangles. A corner, a niche,
    the foot of a wall or the floor under a crate sees many hits and goes
    dark; an open wall face or a floor slab sees none. Returns 0..1 per vertex.
    """
    nv = len(verts)
    V = np.asarray(verts, dtype=np.float64)
    N = np.zeros((nv, 3), dtype=np.float64)
    for f in faces:                              # area-weighted vertex normals
        p0 = V[f[0]]
        n = np.zeros(3)
        for i in range(1, len(f) - 1):
            n += np.cross(V[f[i]] - p0, V[f[i + 1]] - p0)
        for i in f:
            N[i] += n
    ln = np.linalg.norm(N, axis=1)
    ln[ln < 1e-12] = 1.0
    N /= ln[:, None]
    bvh = BVHTree.FromPolygons(verts, [tuple(f) for f in faces], all_triangles=False, epsilon=0.0)
    K = AO_RAYS
    idx = np.arange(K) + 0.5
    z = 1.0 - idx / K * 0.96                    # cosine fan, off the tangent plane
    r = np.sqrt(np.maximum(0.0, 1.0 - z * z))
    phi = idx * 2.399963229728653
    hemi = np.stack([r * np.cos(phi), r * np.sin(phi), z], axis=1)
    wsum = float(hemi[:, 2].sum())
    ao = np.ones(nv, dtype=np.float64)
    for i in range(nv):
        nx, ny, nz = N[i]
        if abs(nx) + abs(ny) + abs(nz) < 1e-6:
            continue
        ref = (0.0, 0.0, 1.0) if abs(nz) < 0.9 else (1.0, 0.0, 0.0)
        t = np.cross((nx, ny, nz), ref)
        t /= np.linalg.norm(t)
        b = np.cross((nx, ny, nz), t)
        ang = (i * 0.61803398875 % 1.0) * math.tau      # turn the fan per vertex
        ca, sa = math.cos(ang), math.sin(ang)
        u = t * ca + b * sa
        v = -t * sa + b * ca
        o = (V[i, 0] + nx * 0.035, V[i, 1] + ny * 0.035, V[i, 2] + nz * 0.035)
        occ = 0.0
        for k in range(K):
            hx, hy, hz = hemi[k]
            hit = bvh.ray_cast(o, (u[0] * hx + v[0] * hy + nx * hz,
                                   u[1] * hx + v[1] * hy + ny * hz,
                                   u[2] * hx + v[2] * hy + nz * hz), AO_MAXD)
            if hit[0] is not None:
                occ += hz * (1.0 - 0.55 * min(1.0, hit[3] / AO_MAXD))
        ao[i] = max(0.0, 1.0 - occ / wsum)
    return ao


def to_object(name, mb, mats):
    me = bpy.data.meshes.new(name)
    me.from_pydata(mb.verts, [], mb.faces)
    me.update()
    uv = me.uv_layers.new(name='UVMap')
    for poly, quad_uv in zip(me.polygons, mb.uvs):
        for k in range(poly.loop_total):
            uv.data[poly.loop_start + k].uv = quad_uv[k]
    me.polygons.foreach_set('material_index', mb.mats)
    for m in mats:
        me.materials.append(m)
    # per-face shade as a vertex colour: pits go dark, raised stone goes light,
    # and baked ambient occlusion darkens corners, wall feet, niches and the
    # floor that sits under a crate, so the depth reads in the web viewer as
    # well as in a render
    t_ao = time.time()
    ao_v = bake_vertex_ao(mb.verts, mb.faces)
    col = me.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='CORNER')
    for pi, (poly, sh) in enumerate(zip(me.polygons, mb.shade)):
        f = mb.faces[pi]
        for k in range(poly.loop_total):
            a = ao_v[f[k]]
            cval = sh * (AO_FLOOR + (1.0 - AO_FLOOR) * (a ** 1.15))
            col.data[poly.loop_start + k].color = (cval, cval, cval, 1.0)
    if os.environ.get('ROOM_DEBUG'):
        print(f"AO {name}: {len(mb.verts)} verts in {time.time() - t_ao:.1f}s, mean {float(ao_v.mean()):.2f}")
    me.color_attributes.active_color_index = 0
    me.color_attributes.render_color_index = 0
    me.update()
    bad = me.validate(verbose=bool(os.environ.get('ROOM_DEBUG')))
    if bad:
        print(f"VALIDATE {name}: mesh was cleaned, {len(me.polygons)} faces remain")
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


# ------------------------------------------------------------ numpy helpers ---
def box_sum(a, r):
    p = np.pad(a.astype(np.float64), r, mode='edge')
    c = p.cumsum(0).cumsum(1)
    c = np.pad(c, ((1, 0), (1, 0)))
    h, w = a.shape
    k = 2 * r + 1
    return c[k:k + h, k:k + w] - c[0:h, k:k + w] - c[k:k + h, 0:w] + c[0:h, 0:w]


def bin_edges(n, count):
    e = np.linspace(0, n, count + 1).round().astype(int)
    e[0], e[-1] = 0, n
    for i in range(1, len(e)):
        if e[i] <= e[i - 1]:
            e[i] = min(n, e[i - 1] + 1)
    return e


def pool(a, ny, nx):
    ye, xe = bin_edges(a.shape[0], ny), bin_edges(a.shape[1], nx)
    r = np.add.reduceat(a, ye[:-1], axis=0) / np.maximum(1, np.diff(ye))[:, None]
    r = np.add.reduceat(r, xe[:-1], axis=1) / np.maximum(1, np.diff(xe))[None, :]
    return r


def components(mask):
    """Connected (4-neighbour) blobs of a boolean grid, as lists of (i, j)."""
    h, w = mask.shape
    seen = np.zeros_like(mask, dtype=bool)
    out = []
    for i in range(h):
        for j in range(w):
            if not mask[i, j] or seen[i, j]:
                continue
            stack = [(i, j)]
            seen[i, j] = True
            cells = []
            while stack:
                ci, cj = stack.pop()
                cells.append((ci, cj))
                for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ni, nj = ci + di, cj + dj
                    if 0 <= ni < h and 0 <= nj < w and mask[ni, nj] and not seen[ni, nj]:
                        seen[ni, nj] = True
                        stack.append((ni, nj))
            out.append(cells)
    return out


# ----------------------------------------------------------------- floor depth ---
# The depth of every floor, read off its plate. Brightness in the painting is
# light, not height, so the carving is not taken from tone: each room lists
# what its own picture shows as a hole or a liquid surface (cut down) and what
# it shows as a deck, dais or mound (stepped up). Shapes are in floor
# coordinates 0..1: u across the room, v down the plate. Everything not listed
# is flat paving at level 0.
#   pit / pitE   two steps down (-2), with one tread (-1) all round
#   dip          one step down (-1)
#   rise / riseE one step up (+1)
#   setE         a disc set to an exact level
DEPTH = {
    # two sewer pools, the flagstone crossing between them stays level
    17: [('pit', .15, .02, .72, .29), ('pit', .17, .61, .68, .97)],
    # flagstone floor: nothing is painted lower or higher
    18: [],
    # the muck channel between the broken stone banks
    19: [('pit', .29, .13, .71, .94)],
    # the stream runs in a channel between two stone banks
    21: [('pit', .29, .02, .71, .98)],
    # the carved square panel in the middle of the ice tiles
    22: [('dip', .27, .26, .72, .72)],
    # the forge: a bed of coals in a hearth pit
    23: [('pitE', .285, .29, .155, .165)],
    # plank floor: flat under the hides and the tables
    24: [],
    # three dug shafts and the pale rock pile at the south side
    25: [('pit', .05, .08, .32, .45), ('pit', .44, .27, .70, .51), ('pit', .76, .52, .95, .82),
         ('riseE', .50, .86, .27, .15)],
    # the two lava pools: the barred stone bridge between them stays level
    26: [('pit', .24, .02, .68, .36), ('pit', .24, .66, .68, .98)],
    # the lake, with its little tail at the south end
    27: [('pitE', .49, .46, .235, .355), ('pitE', .56, .83, .06, .05)],
    # the round wooden deck, the spiral stair well cut in it, its newel post,
    # and the stair up from the south doorway
    28: [('riseE', .50, .50, .335, .335), ('setE', .50, .47, .165, .165, 0),
         ('riseE', .49, .45, .055, .055), ('rise', .36, .80, .62, .96)],
    # the fallen rubble along the south side lies one step down
    29: [('dip', .02, .83, .98, .985)],
    # the pool, sunk into the stone floor
    31: [('pit', .27, .42, .72, .88)],
    # the nest mound, with two dark holes in it
    32: [('riseE', .48, .48, .24, .18), ('pitE', .37, .52, .05, .055),
         ('pitE', .51, .47, .05, .05)],
    # the altar dais at the north end
    33: [('rise', .21, .02, .79, .24)],
    # the trap grates are holes in the floor, the fire slots are one step down
    34: [('pit', .10, .18, .44, .29), ('pit', .55, .49, .87, .62), ('pit', .10, .83, .42, .97),
         ('dip', .08, .31, .45, .38), ('dip', .55, .31, .92, .38),
         ('dip', .08, .72, .45, .80), ('dip', .55, .72, .90, .80),
         ('dip', .55, .16, .88, .27), ('dip', .55, .82, .88, .96)],
}


def make_levels(room, nz, nx):
    """The carved floor of one room: the depth layout in DEPTH, on the cell grid."""
    lv = np.zeros((nz, nx), dtype=np.int16)
    U, V = np.meshgrid((np.arange(nx) + 0.5) / nx, (np.arange(nz) + 0.5) / nz)
    for sh in DEPTH.get(room['n'], []):
        kind = sh[0]
        if kind in ('pit', 'rise', 'dip'):
            _, u0, v0, u1, v1 = sh
            m = (U >= u0) & (U <= u1) & (V >= v0) & (V <= v1)
            L = {'pit': PIT, 'rise': RISE, 'dip': DIP}[kind]
        elif kind in ('pitE', 'riseE'):
            _, cu, cv, ru, rv = sh
            m = ((U - cu) / ru) ** 2 + ((V - cv) / rv) ** 2 <= 1.0
            L = PIT if kind == 'pitE' else RISE
        else:                                   # setE
            _, cu, cv, ru, rv, L = sh
            m = ((U - cu) / ru) ** 2 + ((V - cv) / rv) ** 2 <= 1.0
        lv[m] = L

    # a flat apron of paving along the walls, so no cut runs into a wall face
    lv[:2, :] = lv[-2:, :] = 0
    lv[:, :2] = lv[:, -2:] = 0

    # a flat landing inside every open doorway, so a door never opens over a
    # hole: door width across the edge, three stones into the room
    hw = max(1, int(round(DOOR_W / CELL / 2.0)))
    cx, cz = nx // 2, nz // 2
    for e in EDGES:
        if not room['doorways'][e]['open']:
            continue
        if e == 'N':
            lv[:3, cx - hw:cx + hw + 1] = 0
        elif e == 'S':
            lv[-3:, cx - hw:cx + hw + 1] = 0
        elif e == 'W':
            lv[cz - hw:cz + hw + 1, :3] = 0
        else:
            lv[cz - hw:cz + hw + 1, -3:] = 0

    # every pit gets a tread all the way round, so you step down into it twice
    # instead of dropping off one 0.44 m edge. On a raised deck the tread is the
    # deck's own edge, one step below it.
    pit = lv == PIT
    ring = np.zeros_like(pit)
    ring[1:-1, 1:-1] = pit[2:, 1:-1] | pit[:-2, 1:-1] | pit[1:-1, 2:] | pit[1:-1, :-2]
    ring &= ~pit
    lv[ring & (lv <= 0)] = DIP
    lv[ring & (lv > 0)] = 0
    return lv


# ------------------------------------------------------------------ materials ---
def wipe():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images):
        for item in list(coll):
            try:
                coll.remove(item)
            except RuntimeError:
                pass


TEXDIR = os.path.join(PROJ, 'rooms', 'tex')


def _tex_image(nt, mp, name, non_color=False):
    node = nt.nodes.new('ShaderNodeTexImage')
    node.image = bpy.data.images.load(os.path.join(TEXDIR, name), check_existing=True)
    if non_color:
        node.image.colorspace_settings.name = 'Non-Color'
    nt.links.new(mp.outputs['Vector'], node.inputs['Vector'])
    return node


def tex_material(name, base, normal=None, rough=None, uv_scale=(1.0, 1.0), metallic=0.0,
                 rough_default=0.85, normal_strength=1.0, alpha=None):
    """Image-textured material: base colour, normal map and roughness map."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (uv_scale[0], uv_scale[1], 1.0)
    nt.links.new(tc.outputs['UV'], mp.inputs['Vector'])
    col = _tex_image(nt, mp, base)
    nt.links.new(col.outputs['Color'], bsdf.inputs['Base Color'])
    if normal:
        nim = _tex_image(nt, mp, normal, True)
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = normal_strength
        nt.links.new(nim.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    if rough:
        rim = _tex_image(nt, mp, rough, True)
        try:
            sep = nt.nodes.new('ShaderNodeSeparateColor')
            nt.links.new(rim.outputs['Color'], sep.inputs['Color'])
            nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
        except Exception:
            nt.links.new(rim.outputs['Color'], bsdf.inputs['Roughness'])
    else:
        bsdf.inputs['Roughness'].default_value = rough_default
    bsdf.inputs['Metallic'].default_value = metallic
    if alpha is not None:
        al = _socket(bsdf, 'Alpha')
        if al is not None:
            al.default_value = alpha
        try:
            mat.blend_method = 'BLEND'
        except Exception:
            pass
    return mat


TRIM_BANDS = 4


def trim_uv(band, along_period=1.6, up_period=2.4):
    """UVs that hold one trim part inside its band of the shared trim sheet."""
    def f(along, up):
        t = max(0.0, min(1.0, up / up_period))
        return (along / along_period, (band + 0.05 + 0.90 * t) / TRIM_BANDS)
    return f


PROP_Y = 0.0          # height of the floor under the prop being built


def add_box_at(mb, cx, cz, w, d, y0, y1, rot, mat):
    """A box turned about its own centre, standing on y0."""
    y0 += PROP_Y
    y1 += PROP_Y
    co, si = math.cos(rot), math.sin(rot)

    def P(u, v, y):
        return (cx + u * co - v * si, y, cz + u * si + v * co)

    hw, hd = w / 2.0, d / 2.0
    bot = [P(-hw, -hd, y0), P(hw, -hd, y0), P(hw, hd, y0), P(-hw, hd, y0)]
    top = [P(-hw, -hd, y1), P(hw, -hd, y1), P(hw, hd, y1), P(-hw, hd, y1)]
    mb.poly(bot, (0, -1, 0), [(0, 0)] * 4, mat)
    mb.poly(top, (0, 1, 0), [(0, 0)] * 4, mat)
    for i in range(4):
        j = (i + 1) % 4
        a, b = bot[i], bot[j]
        A, B = top[i], top[j]
        mb.poly([a, b, B, A], ((a[0] + b[0]) / 2 - cx, 0, (a[2] + b[2]) / 2 - cz),
                [(0, 0)] * 4, mat)


def add_prism(mb, cx, cz, rings, sides, mat, rot=0.0):
    """rings is [(y, radius), ...] from the bottom up."""
    rings = [(y + PROP_Y, r) for y, r in rings]
    for k in range(len(rings) - 1):
        y0, r0 = rings[k]
        y1, r1 = rings[k + 1]
        for i in range(sides):
            a0 = rot + i * math.tau / sides
            a1 = rot + (i + 1) * math.tau / sides
            p0 = (cx + r0 * math.cos(a0), y0, cz + r0 * math.sin(a0))
            p1 = (cx + r0 * math.cos(a1), y0, cz + r0 * math.sin(a1))
            p2 = (cx + r1 * math.cos(a1), y1, cz + r1 * math.sin(a1))
            p3 = (cx + r1 * math.cos(a0), y1, cz + r1 * math.sin(a0))
            m = (a0 + a1) / 2.0
            mb.poly([p0, p1, p2, p3], (math.cos(m), 0, math.sin(m)), [(0, 0)] * 4, mat)
    y, r = rings[-1]
    lid = [(cx + r * math.cos(rot + i * math.tau / sides), y,
            cz + r * math.sin(rot + i * math.tau / sides)) for i in range(sides)]
    mb.poly(lid, (0, 1, 0), [(0, 0)] * sides, mat)


def add_rock(mb, cx, cz, r, h, mat, seed):
    """A faceted boulder: a seven-sided lump, wider than it is tall."""
    sides = 7
    rot = hashf(seed, 3) * math.tau
    ring, top = [], []
    for i in range(sides):
        a = rot + i * math.tau / sides
        ring.append((cx + r * (0.82 + 0.36 * hashf(seed, i, 1)) * math.cos(a), PROP_Y,
                     cz + r * (0.82 + 0.36 * hashf(seed, i, 1)) * math.sin(a)))
        top.append((cx + r * (0.5 + 0.28 * hashf(seed, i, 2)) * math.cos(a),
                    h * (0.72 + 0.5 * hashf(seed, i, 3)) + PROP_Y,
                    cz + r * (0.5 + 0.28 * hashf(seed, i, 2)) * math.sin(a)))
    for i in range(sides):
        j = (i + 1) % sides
        m = rot + (i + 0.5) * math.tau / sides
        mb.poly([ring[i], ring[j], top[j], top[i]], (math.cos(m), 0.35, math.sin(m)), [(0, 0)] * 4, mat)
    mb.poly(top, (0, 1, 0), [(0, 0)] * sides, mat)


# ------------------------------------------------------------- prop shaping ---
# Bevels, bars and rings: every prop is built from chamfered blocks, turned
# beams and ring hoops, so its silhouette catches the light instead of reading
# as a flat painted mat with boxes on it.
def add_bevel_box(mb, cx, cz, w, d, y0, y1, rot, mat, bev=0.025):
    """A box with every edge and corner chamfered, turned about its own centre."""
    y0 += PROP_Y
    y1 += PROP_Y
    b = max(1e-4, min(bev, w * 0.3, d * 0.3, (y1 - y0) * 0.3))
    hw, hd, X, Z = w / 2.0 - b, d / 2.0 - b, w / 2.0, d / 2.0
    co, si = math.cos(rot), math.sin(rot)
    ya, yb = y0 + b, y1 - b

    def P(x, y, z):
        return (cx + x * co - z * si, y, cz + x * si + z * co)

    def N(x, y, z):
        return (x * co - z * si, y, x * si + z * co)

    def q(pts, want):
        mb.poly(pts, want, [(0.0, 0.0)] * 4, mat)

    q([P(-hw, y1, -hd), P(hw, y1, -hd), P(hw, y1, hd), P(-hw, y1, hd)], N(0, 1, 0))
    q([P(-hw, y0, -hd), P(hw, y0, -hd), P(hw, y0, hd), P(-hw, y0, hd)], N(0, -1, 0))
    q([P(X, ya, -hd), P(X, ya, hd), P(X, yb, hd), P(X, yb, -hd)], N(1, 0, 0))
    q([P(-X, ya, -hd), P(-X, ya, hd), P(-X, yb, hd), P(-X, yb, -hd)], N(-1, 0, 0))
    q([P(-hw, ya, Z), P(hw, ya, Z), P(hw, yb, Z), P(-hw, yb, Z)], N(0, 0, 1))
    q([P(-hw, ya, -Z), P(hw, ya, -Z), P(hw, yb, -Z), P(-hw, yb, -Z)], N(0, 0, -1))
    for sx in (-1, 1):                               # chamfers on the x faces
        q([P(sx * X, yb, -hd), P(sx * X, yb, hd), P(sx * hw, y1, hd), P(sx * hw, y1, -hd)], N(sx, 1, 0))
        q([P(sx * X, ya, -hd), P(sx * X, ya, hd), P(sx * hw, y0, hd), P(sx * hw, y0, -hd)], N(sx, -1, 0))
    for sz in (-1, 1):                               # chamfers on the z faces
        q([P(-hw, yb, sz * Z), P(hw, yb, sz * Z), P(hw, y1, sz * hd), P(-hw, y1, sz * hd)], N(0, 1, sz))
        q([P(-hw, ya, sz * Z), P(hw, ya, sz * Z), P(hw, y0, sz * hd), P(-hw, y0, sz * hd)], N(0, -1, sz))
    for sx in (-1, 1):
        for sz in (-1, 1):
            q([P(sx * X, ya, sz * hd), P(sx * X, yb, sz * hd), P(sx * hw, yb, sz * Z), P(sx * hw, ya, sz * Z)],
              N(sx, 0, sz))                          # the four upright edges
            mb.poly([P(sx * X, yb, sz * hd), P(sx * hw, y1, sz * hd), P(sx * hw, yb, sz * Z)],
                    N(sx, 1, sz), [(0.0, 0.0)] * 3, mat)     # top corners
            mb.poly([P(sx * X, ya, sz * hd), P(sx * hw, y0, sz * hd), P(sx * hw, ya, sz * Z)],
                    N(sx, -1, sz), [(0.0, 0.0)] * 3, mat)    # bottom corners


def add_bar(mb, p0, p1, thick, mat):
    """A square bar between two points (struts, blades, poles, chain hooks)."""
    a = np.array([p0[0], p0[1] + PROP_Y, p0[2]], dtype=float)
    b = np.array([p1[0], p1[1] + PROP_Y, p1[2]], dtype=float)
    dv = b - a
    L = float(np.linalg.norm(dv))
    if L < 1e-6:
        return
    dv /= L
    ref = np.array([0.0, 1.0, 0.0]) if abs(dv[1]) < 0.92 else np.array([1.0, 0.0, 0.0])
    u = np.cross(dv, ref)
    u /= np.linalg.norm(u)
    v = np.cross(dv, u)
    h = thick / 2.0
    r0 = [a + u * h + v * h, a - u * h + v * h, a - u * h - v * h, a + u * h - v * h]
    r1 = [b + u * h + v * h, b - u * h + v * h, b - u * h - v * h, b + u * h - v * h]
    for i in range(4):
        j = (i + 1) % 4
        n = np.cross(r0[j] - r0[i], r1[i] - r0[i])
        mb.poly([tuple(r0[i]), tuple(r0[j]), tuple(r1[j]), tuple(r1[i])],
                tuple(float(x) for x in n), [(0.0, 0.0)] * 4, mat)
    mb.poly([tuple(p) for p in r0], tuple(float(x) for x in -dv), [(0.0, 0.0)] * 4, mat)
    mb.poly([tuple(p) for p in r1], tuple(float(x) for x in dv), [(0.0, 0.0)] * 4, mat)


def add_link(mb, cx, cy, cz, R, r, plane, mat, seg=8, sides=4, rot=0.0):
    """One chain link or iron hoop: a small torus in the xy, yz or xz plane."""
    y0 = cy + PROP_Y
    cr, sr = math.cos(rot), math.sin(rot)

    def P(a, b):
        ca, sa = math.cos(a), math.sin(a)
        cb, sb = math.cos(b), math.sin(b)
        fr, ft = R + r * cb, r * sb
        if plane == 'xy':
            X, Y, Z = cx + fr * ca, y0 + fr * sa, cz + ft
        elif plane == 'yz':
            X, Y, Z = cx + ft, y0 + fr * ca, cz + fr * sa
        else:
            X, Y, Z = cx + fr * ca, y0 + ft, cz + fr * sa
        if rot:
            dx, dz = X - cx, Z - cz
            X, Z = cx + dx * cr - dz * sr, cz + dx * sr + dz * cr
        return (X, Y, Z)

    for i in range(seg):
        a0, a1 = i * math.tau / seg, (i + 1) * math.tau / seg
        am = (a0 + a1) / 2.0
        for j in range(sides):
            b0, b1 = j * math.tau / sides, (j + 1) * math.tau / sides
            bm = (b0 + b1) / 2.0
            cb, sb = math.cos(bm), math.sin(bm)
            if plane == 'xy':
                want = (cb * math.cos(am), cb * math.sin(am), sb)
            elif plane == 'yz':
                want = (sb, cb * math.cos(am), cb * math.sin(am))
            else:
                want = (cb * math.cos(am), sb, cb * math.sin(am))
            mb.poly([P(a0, b0), P(a1, b0), P(a1, b1), P(a0, b1)], want, [(0.0, 0.0)] * 4, mat)


def add_chair(mb, cx_, cz_, rot_, mat_):
    co, si = math.cos(rot_), math.sin(rot_)

    def LP(x, z):
        return (cx_ + x * co - z * si, cz_ + x * si + z * co)

    add_bevel_box(mb, cx_, cz_, 0.42, 0.42, 0.42, 0.50, rot_, mat_, 0.02)        # seat
    for sx in (-1, 1):
        for sz in (-1, 1):
            px, pz = LP(0.16 * sx, 0.16 * sz)
            add_bevel_box(mb, px, pz, 0.055, 0.055, 0.0, 0.42, rot_, mat_, 0.012)
    for sx in (-1, 1):                                                           # back stiles
        px, pz = LP(0.18 * sx, -0.19)
        add_bevel_box(mb, px, pz, 0.055, 0.055, 0.50, 1.0, rot_, mat_, 0.012)
    for yy in (0.66, 0.86):                                                      # back slats
        px, pz = LP(0.0, -0.19)
        add_bevel_box(mb, px, pz, 0.42, 0.045, yy, yy + 0.10, rot_, mat_, 0.014)


def add_crate(mb, cx, cz, cw, cd, ch, rot, mi, iron, seed):
    """A boarded crate: beveled body, batten rails, iron corner straps and a lid."""
    co, si = math.cos(rot), math.sin(rot)
    add_bevel_box(mb, cx, cz, cw * 0.93, cd * 0.93, 0.02, ch - 0.03, rot, mi, 0.03)
    for k in range(3):
        yy = 0.10 + k * max(0.08, (ch - 0.36) / 2.0)
        add_bevel_box(mb, cx, cz, cw, cd, yy, yy + 0.07, rot, mi, 0.014)
    for sx in (-1, 1):
        for sz in (-1, 1):
            ox = (cw * 0.5 - 0.035) * sx * co - (cd * 0.5 - 0.035) * sz * si
            oz = (cw * 0.5 - 0.035) * sx * si + (cd * 0.5 - 0.035) * sz * co
            add_bevel_box(mb, cx + ox, cz + oz, 0.085, 0.085, 0.0, ch - 0.005, rot, iron, 0.014)
    add_bevel_box(mb, cx, cz, cw * 1.01, cd * 1.01, ch - 0.075, ch, rot, mi, 0.02)
    add_bevel_box(mb, cx, cz, cw * 0.48, cd * 1.02, ch - 0.065, ch + 0.012, rot, mi, 0.012)


CLOTH = {
    17: (0.20, 0.05, 0.04), 18: (0.17, 0.055, 0.04), 19: (0.12, 0.16, 0.09),
    21: (0.08, 0.16, 0.13), 22: (0.11, 0.19, 0.31), 23: (0.30, 0.10, 0.04),
    24: (0.36, 0.14, 0.07), 25: (0.24, 0.15, 0.06), 26: (0.34, 0.07, 0.03),
    27: (0.10, 0.14, 0.22), 28: (0.10, 0.20, 0.08), 29: (0.26, 0.10, 0.07),
    31: (0.10, 0.17, 0.27), 32: (0.20, 0.17, 0.10), 33: (0.34, 0.05, 0.05),
    34: (0.20, 0.10, 0.10),
}


def build_prop(mb, kind, wx, wz, rot, w, d, seed, mi, iron, flame, web, web_dir=(1, 1),
               crystal=0, jute=0, wax=0):
    """Geometry for one prop. Returns extra prop entries (a table's chairs)."""
    global PROP_Y
    extra = []
    co, si = math.cos(rot), math.sin(rot)

    def LP(x, z):
        return (wx + x * co - z * si, wz + x * si + z * co)

    if kind == 'brazier':
        for k in range(3):                                            # tripod feet
            a = rot + k * math.tau / 3.0
            add_bar(mb, (wx + 0.28 * math.cos(a), 0.01, wz + 0.28 * math.sin(a)),
                    (wx + 0.11 * math.cos(a), 0.44, wz + 0.11 * math.sin(a)), 0.05, iron)
        add_link(mb, wx, 0.44, wz, 0.15, 0.028, 'xz', iron, 12, 4)
        add_prism(mb, wx, wz, [(0.44, 0.12), (0.54, 0.27), (0.62, 0.35), (0.64, 0.36)], 14, iron, rot)
        add_link(mb, wx, 0.64, wz, 0.36, 0.032, 'xz', iron, 14, 4)
        base = PROP_Y
        PROP_Y = base + 0.47
        for k in range(8):                                            # coals
            a = rot + k * 2.4
            rr = 0.05 + 0.16 * hashf(seed, k, 9)
            add_rock(mb, wx + rr * math.cos(a), wz + rr * math.sin(a),
                     0.07 + 0.035 * hashf(seed, k, 10), 0.11 + 0.06 * hashf(seed, k, 11), flame, seed + k)
        PROP_Y = base
        add_prism(mb, wx, wz, [(0.66, 0.25), (0.86, 0.13), (1.02, 0.025)], 11, flame, rot)
    elif kind == 'statue':
        add_bevel_box(mb, wx, wz, 0.66, 0.66, 0.0, 0.16, rot, mi, 0.03)       # step
        add_bevel_box(mb, wx, wz, 0.56, 0.56, 0.16, 0.62, rot, mi, 0.03)      # plinth
        add_bevel_box(mb, wx, wz, 0.62, 0.62, 0.62, 0.70, rot, mi, 0.03)      # cap
        add_prism(mb, wx, wz, [(0.70, 0.24), (0.78, 0.27), (1.06, 0.22), (1.34, 0.18),
                               (1.50, 0.16)], 12, mi, rot)                       # robe
        add_bevel_box(mb, wx, wz, 0.44, 0.30, 1.44, 1.60, rot, mi, 0.045)     # shoulders
        add_prism(mb, wx, wz, [(1.58, 0.07), (1.64, 0.12), (1.76, 0.13), (1.86, 0.09),
                               (1.90, 0.03)], 10, mi, rot)                       # head
    elif kind == 'anvil':
        add_bevel_box(mb, wx, wz, 0.58, 0.50, 0.0, 0.34, rot, mi, 0.035)      # stump
        add_bevel_box(mb, wx, wz, 0.50, 0.36, 0.34, 0.44, rot, iron, 0.02)    # foot
        add_bevel_box(mb, wx, wz, 0.30, 0.24, 0.44, 0.72, rot, iron, 0.025)   # waist
        add_bevel_box(mb, wx, wz, 0.76, 0.34, 0.72, 0.90, rot, iron, 0.03)    # face slab
        hx, hz = LP(0.44, 0.0)
        add_bar(mb, (hx, 0.82, hz), (hx + 0.24 * co, 0.86, hz + 0.24 * si), 0.13, iron)   # horn
        hx, hz = LP(-0.42, 0.0)
        add_bevel_box(mb, hx, hz, 0.16, 0.28, 0.74, 0.88, rot, iron, 0.02)    # heel
    elif kind == 'pillar':
        add_bevel_box(mb, wx, wz, 0.70, 0.70, 0.0, 0.20, rot, mi, 0.035)
        add_link(mb, wx, 0.24, wz, 0.30, 0.045, 'xz', mi, 12, 4)
        add_bevel_box(mb, wx, wz, 0.48, 0.48, 0.20, H - 0.30, rot, mi, 0.035)
        add_link(mb, wx, H - 0.34, wz, 0.29, 0.045, 'xz', mi, 12, 4)
        add_bevel_box(mb, wx, wz, 0.66, 0.66, H - 0.30, H, rot, mi, 0.04)
    elif kind == 'shelf':
        sw = min(1.9, max(1.0, w * 0.9))
        for side in (-1, 1):
            px, pz = LP(sw * 0.5 * side, 0.0)
            add_bevel_box(mb, px, pz, 0.09, 0.36, 0.0, 1.64, rot, mi, 0.02)
        for sy in (0.04, 0.48, 0.92, 1.36):
            add_bevel_box(mb, wx, wz, sw, 0.36, sy, sy + 0.06, rot, mi, 0.016)
        px, pz = LP(0.0, -0.15)
        add_bevel_box(mb, px, pz, sw * 0.9, 0.04, 1.42, 1.60, rot, mi, 0.012)   # top rail
        for sidx, sy in enumerate((0.54, 0.98, 1.42)):                         # jars and boxes
            for k in range(3):
                if hashf(seed, sidx, k, 31) < 0.28:
                    continue
                lx = (k - 1) * sw * 0.28 + (hashf(seed, sidx, k, 32) - 0.5) * 0.08
                qx, qz = LP(lx, 0.02)
                if hashf(seed, sidx, k, 33) < 0.55:
                    rr = 0.045 + 0.02 * hashf(seed, sidx, k, 34)
                    hh = 0.13 + 0.12 * hashf(seed, sidx, k, 35)
                    add_prism(mb, qx, qz, [(sy, rr), (sy + hh * 0.68, rr), (sy + hh, rr * 0.42),
                                           (sy + hh + 0.03, rr * 0.32)], 8, mi, rot)
                else:
                    bx_ = 0.13 + 0.08 * hashf(seed, sidx, k, 36)
                    add_bevel_box(mb, qx, qz, bx_, bx_ * 0.8, sy, sy + bx_ * 0.9, rot + 0.25 * k, mi, 0.018)
    elif kind == 'table':
        tw, td = max(0.9, min(1.7, w * 0.85)), max(0.6, min(0.95, d * 0.85))
        add_bevel_box(mb, wx, wz, tw, td, 0.70, 0.78, rot, mi, 0.022)             # top
        add_bevel_box(mb, wx, wz, tw * 0.82, td * 0.70, 0.60, 0.70, rot, mi, 0.012)   # apron
        for sx in (-1, 1):
            for sz in (-1, 1):
                px, pz = LP(tw * 0.42 * sx, td * 0.40 * sz)
                add_bevel_box(mb, px, pz, 0.09, 0.09, 0.0, 0.70, rot, mi, 0.016)
        q0, q1 = LP(0.0, td * 0.40), LP(0.0, -td * 0.40)
        add_bar(mb, (q0[0], 0.20, q0[1]), (q1[0], 0.20, q1[1]), 0.045, mi)        # stretcher
        for side in (-1, 1):                                                      # two chairs
            cx2, cz2 = LP(side * (tw * 0.5 + 0.24), 0.0)
            add_chair(mb, cx2, cz2, rot + side * math.pi / 2.0, mi)
            extra.append({'kind': 'chair', 'x': round(cx2, 3), 'z': round(cz2, 3),
                          'w': 0.4, 'd': 0.4, 'cells': 0, 'hx': 0.25, 'hz': 0.25})
    elif kind == 'chest':
        cwid, cdep = max(0.7, min(1.0, w * 0.85)), max(0.45, min(0.62, d * 0.85))
        add_bevel_box(mb, wx, wz, cwid, cdep, 0.0, 0.34, rot, mi, 0.03)
        add_bevel_box(mb, wx, wz, cwid * 0.99, cdep * 0.99, 0.34, 0.44, rot, mi, 0.03)
        add_bevel_box(mb, wx, wz, cwid * 0.90, cdep * 0.86, 0.44, 0.51, rot, mi, 0.03)
        add_bevel_box(mb, wx, wz, cwid * 0.72, cdep * 0.62, 0.51, 0.56, rot, mi, 0.03)
        for s in (-0.30, 0.30):
            px, pz = LP(cwid * s, 0.0)
            add_bevel_box(mb, px, pz, 0.075, cdep * 1.07, 0.0, 0.455, rot, iron, 0.014)
            add_bevel_box(mb, px, pz, 0.075, cdep * 0.95, 0.455, 0.56, rot, iron, 0.014)
        px, pz = LP(0.0, cdep * 0.52)
        add_bevel_box(mb, px, pz, 0.15, 0.055, 0.22, 0.40, rot, iron, 0.014)      # lock plate
        px, pz = LP(0.0, -cdep * 0.54)
        add_bevel_box(mb, px, pz, 0.12, 0.04, 0.12, 0.22, rot, iron, 0.012)       # hinge strap
    elif kind == 'stool':
        add_prism(mb, wx, wz, [(0.40, 0.15), (0.43, 0.19), (0.48, 0.19), (0.50, 0.16)], 10, mi, rot)
        for k in range(3):
            a = rot + k * math.tau / 3.0
            add_bar(mb, (wx + 0.20 * math.cos(a), 0.0, wz + 0.20 * math.sin(a)),
                    (wx + 0.11 * math.cos(a), 0.42, wz + 0.11 * math.sin(a)), 0.055, mi)
        add_link(mb, wx, 0.20, wz, 0.15, 0.02, 'xz', mi, 10, 4)
    elif kind == 'bench':
        lw, ld = min(2.4, max(0.9, w * 0.92)), min(0.62, max(0.32, d * 0.92))
        for k in (-1, 0, 1):                                                   # three seat planks
            px, pz = LP(0.0, k * ld * 0.33)
            add_bevel_box(mb, px, pz, lw, ld * 0.28, 0.34, 0.44, rot, mi, 0.016)
        add_bevel_box(mb, wx, wz, lw * 0.84, ld * 0.74, 0.26, 0.34, rot, mi, 0.014)   # rail
        for side in (-1, 1):                                                   # two slab legs
            px, pz = LP(lw * 0.42 * side, 0.0)
            add_bevel_box(mb, px, pz, 0.14, ld * 0.86, 0.0, 0.30, rot, mi, 0.02)
    elif kind == 'barrel':
        r = max(0.24, min(0.44, 0.45 * min(w, d) + 0.12))
        add_prism(mb, wx, wz, [(0.0, r * 0.80), (0.04, r * 0.88), (0.14, r * 0.99), (0.32, r * 1.05),
                               (0.52, r * 1.02), (0.72, r * 0.95), (0.86, r * 0.87), (0.89, r * 0.80)],
                  14, mi, rot)
        add_prism(mb, wx, wz, [(0.82, r * 0.72), (0.86, r * 0.80)], 14, mi, rot)      # recessed lid
        for hy, rr in ((0.11, 1.01), (0.44, 1.06), (0.77, 0.96)):                     # iron hoops
            add_prism(mb, wx, wz, [(hy - 0.035, r * rr), (hy, r * rr * 1.02), (hy + 0.035, r * rr)],
                      14, iron, rot)
        px, pz = LP(r * 0.5, 0.0)
        add_bevel_box(mb, px, pz, 0.06, 0.06, 0.48, 0.56, rot, iron, 0.014)           # tap
    elif kind == 'boulder':
        add_rock(mb, wx, wz, min(1.15, max(0.3, 0.55 * min(w, d))),
                 min(1.25, max(0.4, 0.45 * min(w, d) + 0.25)), mi, seed)
    elif kind == 'rubble':
        for k in range(4):
            a = rot + k * math.tau / 4.0
            rr = 0.20 + 0.10 * hashf(seed, k, 5)
            add_rock(mb, wx + 0.26 * math.cos(a), wz + 0.26 * math.sin(a),
                     rr, 0.14 + 0.06 * hashf(seed, k, 6), mi, seed + k)
    elif kind == 'crate':
        cwid = max(0.44, min(1.05, w * 0.8))
        cdep = max(0.44, min(1.05, d * 0.8))
        add_crate(mb, wx, wz, cwid, cdep, 0.64, rot, mi, iron, seed)
    elif kind == 'cratestack':
        s = 0.64
        add_crate(mb, *LP(-0.38, 0.22), s, s * 0.9, s * 1.02, rot + 0.06, mi, iron, seed)
        add_crate(mb, *LP(0.38, 0.14), s * 0.92, s * 0.86, s * 0.90, rot - 0.14, mi, iron, seed + 5)
        add_crate(mb, *LP(-0.04, -0.32), s * 0.82, s * 0.80, s * 0.76, rot + 0.5, mi, iron, seed + 9)
        base = PROP_Y
        PROP_Y = base + s * 0.90 * 0.98
        add_crate(mb, *LP(0.36, 0.08), s * 0.72, s * 0.70, s * 0.68, rot + 0.32, mi, iron, seed + 13)
        PROP_Y = base
    elif kind == 'weaponrack':
        rw = min(1.9, max(1.2, w))
        for side in (-1, 1):                                                   # uprights
            px, pz = LP(rw * 0.5 * side, 0.0)
            add_bevel_box(mb, px, pz, 0.10, 0.10, 0.0, 1.90, rot, mi, 0.02)
            add_bevel_box(mb, px, pz, 0.12, 0.56, 0.0, 0.08, rot, mi, 0.018)   # foot
        add_bevel_box(mb, wx, wz, rw * 0.94, 0.07, 1.60, 1.71, rot, mi, 0.016)  # top rail
        add_bevel_box(mb, wx, wz, rw * 0.94, 0.07, 0.46, 0.54, rot, mi, 0.016)  # mid rail
        add_bevel_box(mb, wx, wz, rw, 0.46, 0.10, 0.17, rot, mi, 0.018)         # bottom shelf
        for k in (-0.34, -0.13, 0.08, 0.29):                                    # iron hooks
            px, pz = LP(k * rw, -0.085)
            add_bevel_box(mb, px, pz, 0.04, 0.15, 1.52, 1.61, rot, iron, 0.01)

        def blade(x, y0, y1, z0, z1, thick, mat_):
            a, b = LP(x, z0), LP(x, z1)
            add_bar(mb, (a[0], y0, a[1]), (b[0], y1, b[1]), thick, mat_)

        for (x, wp_) in ((-0.40, 'sword'), (-0.17, 'axe'), (0.07, 'sword'), (0.31, 'spear')):
            gx, gz = LP(x, 0.205)
            if wp_ == 'sword':
                blade(x, 0.74, 1.80, 0.20, -0.02, 0.055, iron)
                blade(x, 1.80, 1.95, -0.02, -0.045, 0.036, iron)
                add_bevel_box(mb, gx, gz, 0.27, 0.06, 0.68, 0.75, rot, iron, 0.016)   # guard
                add_bevel_box(mb, gx, gz, 0.07, 0.07, 0.42, 0.68, rot, mi, 0.016)     # grip
                add_bevel_box(mb, gx, gz, 0.10, 0.10, 0.36, 0.44, rot, iron, 0.02)    # pommel
            elif wp_ == 'axe':
                blade(x, 0.14, 1.70, 0.23, -0.02, 0.05, mi)
                ax, az = LP(x + 0.10, 0.03)
                add_bevel_box(mb, ax, az, 0.26, 0.04, 1.34, 1.62, rot, iron, 0.022)
                ax, az = LP(x + 0.22, 0.03)
                add_bevel_box(mb, ax, az, 0.09, 0.025, 1.32, 1.64, rot, iron, 0.012)
            else:
                blade(x, 0.10, 1.92, 0.22, -0.03, 0.042, mi)
                blade(x, 1.92, 2.14, -0.03, -0.05, 0.075, iron)
                add_bevel_box(mb, gx, gz, 0.10, 0.05, 1.88, 1.94, rot, iron, 0.012)
    elif kind == 'cauldron':
        for k in range(3):                                            # three legs
            a = rot + k * math.tau / 3.0 + 0.4
            add_bar(mb, (wx + 0.26 * math.cos(a), 0.0, wz + 0.26 * math.sin(a)),
                    (wx + 0.14 * math.cos(a), 0.26, wz + 0.14 * math.sin(a)), 0.055, iron)
        add_prism(mb, wx, wz, [(0.20, 0.20), (0.28, 0.30), (0.46, 0.345), (0.60, 0.32),
                               (0.64, 0.35), (0.66, 0.34)], 14, iron, rot)
        add_link(mb, wx, 0.65, wz, 0.335, 0.028, 'xz', iron, 14, 4)      # rim hoop
        add_prism(mb, wx, wz, [(0.60, 0.30), (0.625, 0.30)], 14, crystal if crystal else flame, rot)   # brew
        for k in range(4):                                            # bubbles of glow
            a = rot + k * 1.57
            add_rock(mb, wx + 0.14 * math.cos(a), wz + 0.14 * math.sin(a), 0.035, 0.07, flame, seed + k)
        add_link(mb, wx, 0.80, wz, 0.19, 0.022, 'xy', iron, 12, 4)       # bail handle
    elif kind == 'urn':
        add_prism(mb, wx, wz, [(0.0, 0.13), (0.04, 0.155), (0.16, 0.17), (0.30, 0.245),
                               (0.46, 0.265), (0.60, 0.17), (0.66, 0.105), (0.70, 0.10),
                               (0.73, 0.14), (0.78, 0.15)], 12, mi, rot)
        add_prism(mb, wx, wz, [(0.78, 0.145), (0.82, 0.075), (0.86, 0.035)], 12, mi, rot)   # lid
        for sx in (-1, 1):
            hx, hz = LP(0.22 * sx, 0.0)
            add_link(mb, hx, 0.50, hz, 0.075, 0.02, 'xy', mi, 10, 4, rot)   # side handle
        px, pz = LP(0.0, 0.25)
        add_bevel_box(mb, px, pz, 0.16, 0.03, 0.26, 0.44, rot, iron, 0.012)   # maker's band
    elif kind == 'sack':
        add_prism(mb, wx, wz, [(0.0, 0.25), (0.09, 0.29), (0.26, 0.27), (0.38, 0.20),
                               (0.44, 0.10), (0.47, 0.075), (0.51, 0.115), (0.55, 0.13)],
                  10, jute if jute else mi, rot)
        add_link(mb, wx, 0.46, wz, 0.095, 0.024, 'xz', jute if jute else mi, 10, 4)   # tie rope
        for sx in (-1, 1):                                           # folded ears
            px, pz = LP(0.21 * sx, 0.06)
            add_bevel_box(mb, px, pz, 0.07, 0.24, 0.0, 0.07, rot + 0.2 * sx, jute if jute else mi, 0.02)
    elif kind == 'bucket':
        add_prism(mb, wx, wz, [(0.0, 0.13), (0.025, 0.145), (0.29, 0.175), (0.315, 0.175)], 12, mi, rot)
        add_prism(mb, wx, wz, [(0.28, 0.155), (0.30, 0.155)], 12, crystal if crystal else mi, rot)   # water
        for hy, rr in ((0.08, 0.155), (0.24, 0.177)):
            add_link(mb, wx, hy, wz, rr, 0.014, 'xz', iron, 12, 4)    # hoops
        add_link(mb, wx, 0.30, wz, 0.185, 0.014, 'xy', iron, 10, 4, rot)   # handle arch
    elif kind == 'timbers':
        for layer, cnt, yy in ((0, 3, 0.075), (1, 2, 0.225), (2, 1, 0.375)):
            for i in range(cnt):
                off = (i - (cnt - 1) / 2.0) * 0.155
                px, pz = LP(0.0, off)
                a = LP(-0.56 + 0.05 * hashf(seed, layer, i, 3), off)
                b = LP(0.56 - 0.05 * hashf(seed, layer, i, 4), off)
                add_bar(mb, (a[0], yy, a[1]), (b[0], yy, b[1]), 0.14, mi)
        for sy in (0.075, 0.225, 0.375):                             # iron strap round the stack
            for sx in (-0.34, 0.34):
                px, pz = LP(sx, 0.0)
                add_bevel_box(mb, px, pz, 0.045, 0.50, sy - 0.075, sy + 0.075, rot, iron, 0.01)
    elif kind == 'cart':
        add_bevel_box(mb, wx, wz, 1.0, 0.60, 0.28, 0.36, rot, mi, 0.025)        # floor
        for sz in (-1, 1):
            px, pz = LP(0.0, 0.27 * sz)
            add_bevel_box(mb, px, pz, 1.0, 0.065, 0.36, 0.72, rot, mi, 0.02)
        for sx in (-1, 1):
            px, pz = LP(0.47 * sx, 0.0)
            add_bevel_box(mb, px, pz, 0.065, 0.56, 0.36, 0.72, rot, mi, 0.02)
        for sx in (-0.34, 0.0, 0.34):                                 # iron bands
            for sz in (-1, 1):
                px, pz = LP(sx, 0.305 * sz)
                add_bevel_box(mb, px, pz, 0.07, 0.03, 0.34, 0.73, rot, iron, 0.012)
        for k in range(5):                                            # ore heap
            ox, oz = LP((k - 2) * 0.15, (hashf(seed, k, 6) - 0.5) * 0.30)
            add_rock(mb, ox, oz, 0.10 + 0.03 * hashf(seed, k, 7), 0.15 + 0.06 * hashf(seed, k, 8), mi, seed + k)
        for sx in (-0.32, 0.32):                                      # axles
            a, b = LP(sx, -0.36), LP(sx, 0.36)
            add_bar(mb, (a[0], 0.16, a[1]), (b[0], 0.16, b[1]), 0.045, iron)
        for sx in (-0.32, 0.32):
            for sz in (-1, 1):
                px, pz = LP(sx, 0.345 * sz)
                add_link(mb, px, 0.17, pz, 0.155, 0.036, 'xy', iron, 12, 4, rot)   # wheel
        px, pz = LP(0.50, 0.0)
        add_bevel_box(mb, px, pz, 0.05, 0.05, 0.50, 0.80, rot, iron, 0.012)   # push bar
    elif kind == 'altar':
        add_bevel_box(mb, wx, wz, 1.52, 0.88, 0.0, 0.14, rot, mi, 0.03)        # step
        add_bevel_box(mb, wx, wz, 1.24, 0.64, 0.14, 0.84, rot, mi, 0.035)      # body
        add_bevel_box(mb, wx, wz, 1.56, 0.86, 0.84, 0.98, rot, mi, 0.03)       # top slab
        for sz in (-1, 1):
            px, pz = LP(0.0, 0.44 * sz)
            add_bevel_box(mb, px, pz, 0.46, 0.035, 0.26, 0.985, rot, iron, 0.012)   # runner
        for sx in (-0.50, 0.50):                                       # candles
            px, pz = LP(sx, 0.16)
            add_prism(mb, px, pz, [(0.98, 0.06), (1.02, 0.06), (1.05, 0.035)], 10, iron, rot)
            add_prism(mb, px, pz, [(1.04, 0.032), (1.20 + 0.05 * hashf(seed, int(sx * 10), 2), 0.028)], 8, wax, rot)
            add_prism(mb, px, pz, [(1.20 + 0.05 * hashf(seed, int(sx * 10), 2), 0.02),
                                   (1.30 + 0.05 * hashf(seed, int(sx * 10), 2), 0.004)], 8, flame, rot)
        px, pz = LP(0.0, -0.10)
        add_prism(mb, px, pz, [(0.98, 0.09), (1.06, 0.12), (1.14, 0.09), (1.22, 0.10)], 10, iron, rot)   # bowl
    elif kind == 'candlestand':
        add_prism(mb, wx, wz, [(0.0, 0.19), (0.04, 0.20), (0.09, 0.075)], 10, iron, rot)   # foot
        add_prism(mb, wx, wz, [(0.09, 0.035), (0.60, 0.028)], 8, iron, rot)                # stem
        a, b = LP(-0.30, 0.0), LP(0.30, 0.0)
        add_bar(mb, (a[0], 1.00, a[1]), (b[0], 1.00, b[1]), 0.04, iron)                    # arm
        add_link(mb, wx, 1.08, wz, 0.075, 0.02, 'xz', iron, 10, 4)                        # drip cup
        for k, lx in enumerate((-0.30, 0.0, 0.30)):
            px, pz = LP(lx, 0.0)
            yy = 1.00 if lx else 1.12
            add_prism(mb, px, pz, [(yy - 0.02, 0.055), (yy + 0.04, 0.062)], 10, iron, rot)
            hh = 0.16 + 0.09 * hashf(seed, k, 12)
            add_prism(mb, px, pz, [(yy + 0.04, 0.028), (yy + 0.04 + hh, 0.024)], 8, wax, rot)
            add_prism(mb, px, pz, [(yy + 0.04 + hh, 0.018), (yy + 0.12 + hh, 0.004)], 8, flame, rot)
    elif kind == 'mushroom':
        for k in range(6):
            a = rot + k * 2.1
            rr = 0.05 + 0.24 * hashf(seed, k, 13)
            hh = 0.16 + 0.32 * hashf(seed, k, 14)
            px, pz = wx + rr * math.cos(a), wz + rr * math.sin(a)
            add_prism(mb, px, pz, [(0.0, 0.05), (hh * 0.55, 0.038), (hh, 0.032)], 7, wax, rot)
            cr = 0.09 + 0.09 * hashf(seed, k, 15)
            add_prism(mb, px, pz, [(hh - 0.05, cr * 0.35), (hh, cr), (hh + 0.04, cr * 0.8),
                                   (hh + 0.07, cr * 0.25)], 10, jute if jute else mi, rot)
    elif kind == 'crystal':
        for k in range(7):
            a = rot + k * 1.7
            rr = 0.03 + 0.20 * hashf(seed, k, 16)
            hh = 0.36 + 0.62 * hashf(seed, k, 17)
            r0 = 0.07 + 0.06 * hashf(seed, k, 18)
            px, pz = wx + rr * math.cos(a), wz + rr * math.sin(a)
            lean = 0.06 + 0.14 * hashf(seed, k, 19)
            bx, bz = px + lean * math.cos(a), pz + lean * math.sin(a)
            add_prism(mb, px, pz, [(0.0, r0 * 0.8), (0.06, r0)], 6, crystal, rot + k)
            add_prism(mb, bx, bz, [(0.06, r0 * 0.85), (hh * 0.62, r0 * 0.8), (hh, r0 * 0.08)], 6, crystal, rot + k)
    elif kind == 'bones':
        add_rock(mb, wx - 0.05, wz - 0.04, 0.115, 0.17, mi, seed)          # skull
        for k in range(6):                                             # loose long bones
            a = rot + k * 1.15
            rr = 0.08 + 0.18 * hashf(seed, k, 21)
            px, pz = wx + rr * math.cos(a), wz + rr * math.sin(a)
            dx, dz = 0.14 * math.cos(a + 0.6), 0.14 * math.sin(a + 0.6)
            add_bar(mb, (px - dx, 0.035 + 0.03 * (k % 2), pz - dz), (px + dx, 0.035 + 0.03 * (k % 2), pz + dz),
                    0.036, mi)
        for k in range(3):                                             # rib arcs
            px, pz = wx + 0.16 * math.cos(rot + k * 0.5), wz + 0.16 * math.sin(rot + k * 0.5)
            add_link(mb, px, 0.04, pz, 0.09, 0.018, 'xy', mi, 8, 4, rot + k * 0.5)
    elif kind == 'shield':
        pl = 'xy' if abs(co) > 0.5 else 'yz'
        add_bevel_box(mb, wx, wz, 0.64, 0.075, 1.26, 1.94, rot, mi, 0.025)     # board
        add_link(mb, wx, 1.60, wz, 0.335, 0.038, 'xy' if pl == 'xy' else 'yz', iron, 14, 4, rot)   # rim
        add_link(mb, wx, 1.60, wz, 0.10, 0.06, 'xy' if pl == 'xy' else 'yz', iron, 10, 4, rot)     # boss
        px, pz = LP(0.0, 0.02 if pl == 'xy' else 0.0)
        add_bevel_box(mb, px, pz, 0.085, 0.095, 1.30, 1.90, rot, iron, 0.014)  # iron spine
        px, pz = LP(0.0, 0.0)
        add_bevel_box(mb, px, pz, 0.64, 0.095, 1.54, 1.66, rot, iron, 0.014)   # iron cross band
    elif kind == 'tree':
        add_prism(mb, wx, wz, [(0.0, 0.32), (0.25, 0.27), (0.9, 0.23), (1.8, 0.18), (2.5, 0.14),
                               (2.9, 0.09)], 10, mi, rot)
        for k in range(5):                                             # root feet
            a = rot + k * 1.26
            add_bar(mb, (wx + 0.50 * math.cos(a), 0.10, wz + 0.50 * math.sin(a)),
                    (wx + 0.14 * math.cos(a), 0.42, wz + 0.14 * math.sin(a)), 0.12, mi)
        for k in range(5):                                             # bare boughs
            a = rot + k * 1.26 + 0.4
            l0 = 1.9 + 0.5 * hashf(seed, k, 22)
            x1, z1 = wx + 0.10 * math.cos(a), wz + 0.10 * math.sin(a)
            x2, z2 = x1 + (0.75 + 0.35 * hashf(seed, k, 23)) * math.cos(a), z1 + (0.75 + 0.35 * hashf(seed, k, 23)) * math.sin(a)
            add_bar(mb, (x1, l0, z1), (x2, l0 + 0.75, z2), 0.085, mi)
            add_bar(mb, (x2, l0 + 0.75, z2), (x2 + 0.42 * math.cos(a + 0.7), l0 + 1.20, z2 + 0.42 * math.sin(a + 0.7)),
                    0.05, mi)
            add_bar(mb, (x2, l0 + 0.75, z2), (x2 + 0.38 * math.cos(a - 0.8), l0 + 1.12, z2 + 0.38 * math.sin(a - 0.8)),
                    0.05, mi)
    elif kind == 'ropecoil':
        for k, (rr, yy) in enumerate(((0.24, 0.055), (0.20, 0.135), (0.15, 0.21))):
            add_link(mb, wx + 0.02 * k, yy, wz - 0.01 * k, rr, 0.052, 'xz', jute if jute else mi, 14, 5)
        px, pz = LP(0.26, 0.10)
        add_prism(mb, px, pz, [(0.0, 0.05), (0.06, 0.062), (0.12, 0.04)], 8, jute if jute else mi, rot)   # loose coil
    elif kind == 'trough':
        for sx in (-0.50, 0.50):
            px, pz = LP(sx, 0.0)
            add_bevel_box(mb, px, pz, 0.11, 0.58, 0.0, 0.30, rot, mi, 0.02)    # legs
        add_bevel_box(mb, wx, wz, 1.30, 0.58, 0.30, 0.37, rot, mi, 0.022)       # floor
        for sz in (-1, 1):
            px, pz = LP(0.0, 0.255 * sz)
            add_bevel_box(mb, px, pz, 1.30, 0.07, 0.37, 0.62, rot, mi, 0.02)
        for sx in (-1, 1):
            px, pz = LP(0.615 * sx, 0.0)
            add_bevel_box(mb, px, pz, 0.07, 0.56, 0.37, 0.62, rot, mi, 0.02)
        add_bevel_box(mb, wx, wz, 1.16, 0.44, 0.50, 0.52, rot, crystal if crystal else mi, 0.0)   # water
        for sx in (-0.5, 0.5):
            px, pz = LP(sx, 0.0)
            add_bevel_box(mb, px, pz, 0.055, 0.60, 0.40, 0.50, rot, iron, 0.01)   # iron straps
    elif kind == 'chains':
        top = H - 0.02
        for k in (-1, 1):                                                      # two hanging chains
            lx = k * 0.32
            cx_, cz_ = LP(lx, 0.0)
            add_bevel_box(mb, cx_, cz_, 0.17, 0.17, top - 0.08, top, rot, iron, 0.02)
            add_link(mb, cx_, top - 0.11, cz_, 0.085, 0.024, 'xz', iron, 10, 4)     # swivel eye
            n = 9 + int(3 * hashf(seed, k, 4))
            y = top - 0.17
            for i in range(n):
                add_link(mb, cx_, y - 0.066, cz_, 0.062, 0.018,
                         'xy' if i % 2 == 0 else 'yz', iron, 8, 4)
                y -= 0.112
            add_link(mb, cx_, y - 0.03, cz_, 0.062, 0.02, 'yz', iron, 8, 4)       # lower eye
            qx, qz = LP(lx + 0.09, 0.0)
            add_bar(mb, (cx_, y - 0.08, cz_), (qx, y - 0.20, qz), 0.036, iron)    # hook
    elif kind == 'cobweb':
        sx, sz = web_dir
        cx0 = wx - sx * 0.62
        cz0 = wz - sz * 0.62
        topy = H - 0.10
        reach, drop = 1.32, 1.05
        apex = (cx0 + sx * 0.03, topy, cz0 + sz * 0.03)
        ths = [i * (math.pi / 2) / 8 for i in range(9)]

        def edge(th):
            return (cx0 + sx * 0.05 + sx * reach * math.cos(th),
                    topy - drop * (math.sin(2.0 * th) ** 0.75),
                    cz0 + sz * 0.05 + sz * reach * math.sin(th))

        for th in ths[:8]:                                                    # radial threads
            add_bar(mb, apex, edge(th), 0.017, web)
        for rr in (0.38, 0.68, 0.92):                                         # arcs across them
            prev = None
            for th in ths:
                p = edge(th)
                q = (apex[0] + (p[0] - apex[0]) * rr, apex[1] + (p[1] - apex[1]) * rr,
                     apex[2] + (p[2] - apex[2]) * rr)
                if prev is not None:
                    add_bar(mb, prev, q, 0.015, web)
                prev = q
    elif kind == 'banner':
        top = min(2.98, H - 0.25)                  # hangs under the coping of any wall
        dy = top - 2.98
        bw = 0.88
        p0, p1 = LP(-bw * 0.62, 0.0), LP(bw * 0.62, 0.0)
        add_bar(mb, (p0[0], top, p0[1]), (p1[0], top, p1[1]), 0.05, iron)      # rod
        for ax in (-bw * 0.64, bw * 0.64):                                    # finials
            qx, qz = LP(ax, 0.0)
            add_bevel_box(mb, qx, qz, 0.09, 0.09, top - 0.045, top + 0.05, rot, iron, 0.02)
        for (ox, y0, y1) in ((-0.29, 1.48, 2.93), (0.0, 1.26, 2.93), (0.29, 1.48, 2.93)):
            qx, qz = LP(ox, 0.055)
            add_bevel_box(mb, qx, qz, 0.28, 0.035, y0 + dy, y1 + dy, rot, mi, 0.012)    # cloth panels
        qx, qz = LP(0.0, 0.075)
        add_bevel_box(mb, qx, qz, bw * 0.92, 0.022, 2.62 + dy, 2.69 + dy, rot, iron, 0.008)   # trim band
        add_bevel_box(mb, qx, qz, 0.20, 0.024, 1.92 + dy, 2.26 + dy, rot, iron, 0.03)         # emblem
    return extra


def prop_kind(room, cells, fill, w, d):
    """What the painted thing is, from its footprint and the room it is in."""
    name = room['name'].lower()
    aspect = max(w, d) / max(1e-6, min(w, d))
    if cells >= 22 and aspect <= 1.8 and fill >= 0.5:
        return 'pillar'
    if cells >= 20 and aspect >= 2.4:
        return 'shelf'
    if cells >= 14 and aspect <= 1.9 and fill >= 0.5:
        return 'table'
    if aspect >= 2.0 and cells >= 14:
        return 'bench'
    if cells >= 8 and fill >= 0.3 and any(k in name for k in ('cellar', 'guild', 'sewer', 'workshop')):
        return 'barrel'
    if 8 <= cells <= 20 and 1.1 <= aspect <= 2.4:
        return 'chest'
    if cells >= 6 and any(k in name for k in ('mining', 'nest', 'tree', 'ice')):
        return 'boulder'
    if cells >= 8:
        return 'crate'
    if aspect < 1.8 and any(k in name for k in ('guild', 'cellar', 'workshop', 'chapel', 'stream')):
        return 'stool'
    return 'rubble'


def hashf(*k):
    """Deterministic 0..1 hash, so a room rebuilt is the same room."""
    h = 2166136261
    for v in k:
        h = ((h ^ int(v)) * 16777619) & 0xFFFFFFFF
        h ^= h >> 13
    return h / 4294967296.0


def prop_tone(kind, rgb):
    """The paint says the colour, but a table is made of wood, not of paint."""
    wood = np.array([0.058, 0.032, 0.016])
    stone = np.array([0.052, 0.049, 0.045])
    woodish = ('table', 'shelf', 'bench', 'barrel', 'crate', 'chest', 'stool')
    base = np.asarray(rgb, dtype=float)
    if kind in woodish:
        out = base * 0.35 + wood * 0.65
    elif kind in ('boulder', 'pillar', 'rubble'):
        out = base * 0.5 + stone * 0.5
    else:
        out = base
    return tuple(min(0.8, max(0.012, float(v) * 0.85 + 0.005)) for v in out)


def _socket(node, *names):
    for n in names:
        if n in node.inputs:
            return node.inputs[n]
    return None


def emissive_material(name, rgb, strength):
    """A lit thing: coals and flames glow on their own."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*rgb, 1.0)
    bsdf.inputs['Roughness'].default_value = 0.7
    col = _socket(bsdf, 'Emission Color', 'Emission')
    if col is not None:
        col.default_value = (*rgb, 1.0)
    st = _socket(bsdf, 'Emission Strength')
    if st is not None:
        st.default_value = strength
    return mat


def plain_material(name, rgb, rough):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*rgb, 1.0)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = 0.0
    return mat


# --------------------------------------------------------------------- build ---
TUNE = {'q_ex': 0.95, 'ex_k': 1.7, 'close': 1,
        # an object is a compact thing, not a sheet of floor pattern: a room is
        # 65 cells wide, so cap a prop at 12 cells (3.6 m) long, 3 cells (0.9 m)
        # thin, 8..60 cells of paint, and at least 30% of its box filled
        'min_cells': 8, 'max_cells': 60, 'max_side': 12, 'min_side': 3,
        'min_fill': 0.30, 'min_diff': 0.02, 'wall_margin': 3}


def dilate(m, r):
    out = m.copy()
    for _ in range(r):
        g = out.copy()
        for dz, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            g |= np.roll(np.roll(out, dz, 0), dx, 1)
        out = g
    return out


def erode(m, r):
    return ~dilate(~m, r)


def hole_mask(room, nz, nx):
    """Cells the floor layout cuts down: pits, pools, channels, dips."""
    U, V = np.meshgrid((np.arange(nx) + 0.5) / nx, (np.arange(nz) + 0.5) / nz)
    m = np.zeros((nz, nx), dtype=bool)
    for sh in DEPTH.get(room['n'], []):
        kind = sh[0]
        if kind in ('pit', 'dip'):
            _, u0, v0, u1, v1 = sh
            m |= (U >= u0) & (U <= u1) & (V >= v0) & (V <= v1)
        elif kind == 'pitE':
            _, cu, cv, ru, rv = sh
            m |= ((U - cu) / ru) ** 2 + ((V - cv) / rv) ** 2 <= 1.0
    return m


def read_props(room, lum, crop_rgb, levels, nz, nx, cw, chh, dN, dE, dS, dW):
    """Find the things painted on the floor of a plate.

    Detection does not look at the carved floor at all. A prop is drawn as a
    closed dark outline round a filled shape, so take the strongest edges on
    the plate, close the ring across its own inside, and read the filled
    shape. The same rule reads a flat room and a carved room. The carved
    levels are used only after a prop is found, to stand it on the stone
    under its middle.
    """
    soft = box_sum(lum, 1) / box_sum(np.ones_like(lum), 1)
    d_row, d_col = np.gradient(soft)
    energy = np.hypot(d_row, d_col)
    ex = pool(energy[dN:S_PX - dS, dW:S_PX - dE], nz, nx)
    tint = np.stack([pool(crop_rgb[..., c], nz, nx) for c in range(3)], axis=-1)

    inside = np.ones((nz, nx), dtype=bool)
    wm = int(TUNE['wall_margin'])
    for edge in range(wm):                 # clear of the walls and the doorways
        inside[edge, :] = inside[-1 - edge, :] = False
        inside[:, edge] = inside[:, -1 - edge] = False
    # a thing painted inside a hole the floor layout cuts out (water, lava,
    # muck, a grate, a carved panel) is the surface of that hole, not a prop
    inside &= ~dilate(hole_mask(room, nz, nx), 1)
    walkable = inside

    busy = inside & (ex > max(float(np.quantile(ex[inside], TUNE['q_ex'])),
                              float(np.median(ex[inside])) * TUNE['ex_k']))
    r = int(TUNE['close'])
    closed = erode(dilate(busy, r), r) & inside

    found = []
    for cells in components(closed):
        if not TUNE['min_cells'] <= len(cells) <= TUNE['max_cells']:
            continue
        # fire is bright and saturated: that is a flame painted on the floor,
        # not a thing standing on it. Red-hot coals and lava are the same: a
        # glow lying in the floor, not an object.
        rgb_med = np.median([tint[i, j] for i, j in cells], axis=0)
        if rgb_med.max() > 0.82 and (rgb_med.max() - rgb_med.min()) / max(1e-6, rgb_med.max()) > 0.45:
            continue
        if rgb_med[0] > 0.5 and rgb_med[0] > 1.8 * max(rgb_med[1], rgb_med[2]):
            continue
        rows = [c[0] for c in cells]
        cols = [c[1] for c in cells]
        bh, bw = max(rows) - min(rows) + 1, max(cols) - min(cols) + 1
        if max(bw, bh) > TUNE['max_side'] or min(bw, bh) < TUNE['min_side']:
            continue                    # too long, or a thin run of tiles/grout
        fill = len(cells) / float(bw * bh)
        if fill < TUNE['min_fill']:
            continue                    # scattered specks, not a solid object
        # the thing must be a different colour from the floor round it: a
        # stone-coloured lump on stone floor is a crack or a tile edge
        cs = set(cells)
        ring = set()
        for (i, j) in cells:
            for di in range(-3, 4):
                for dj in range(-3, 4):
                    if max(abs(di), abs(dj)) == 3:
                        p = (i + di, j + dj)
                        if 0 <= p[0] < nz and 0 <= p[1] < nx and p not in cs:
                            ring.add(p)
        if ring:
            sur = np.median([tint[i, j] for i, j in ring], axis=0)
            if float(np.sqrt(((rgb_med - sur) ** 2).sum())) < TUNE['min_diff']:
                continue
        busy_f = float(np.mean([busy[i, j] for i, j in cells]))
        found.append({
            'cells': len(cells), 'bw': bw, 'bh': bh, 'fill': fill,
            'busy': busy_f,
            'exm': float(np.mean([ex[i, j] for i, j in cells])),
            'cx': (min(cols) + max(cols) + 1) / 2.0,
            'cz': (min(rows) + max(rows) + 1) / 2.0,
            'score': float(np.mean([ex[i, j] for i, j in cells])),
            # the median of the painted blob, not its edges: a mean follows
            # the highlight rim and turns every prop a washed-out cream
            'rgb': rgb_med,
            # the terrace under the middle of the blob, so the prop sits on
            # that stone whatever the rest of the blob crosses
            'level': int(levels[int(np.median(rows)), int(np.median(cols))]),
        })
    for b in found:
        b['kind'] = prop_kind(room, b['cells'], b['fill'], b['bw'] * cw, b['bh'] * chh)
    found.sort(key=lambda b: -b['score'])
    # no room becomes a yard sale: a couple of small things, a few of a kind
    sites, tally = [], {}
    for b in found:
        if len(sites) >= 9:
            break
        cap = 3 if b['kind'] in ('rubble', 'stool', 'chair', 'crate') else 4
        if tally.get(b['kind'], 0) >= cap:
            continue
        if any((b['cx'] - s['cx']) ** 2 + (b['cz'] - s['cz']) ** 2 < 30.0 for s in sites):
            continue
        tally[b['kind']] = tally.get(b['kind'], 0) + 1
        sites.append(b)
    return sites, walkable


# ---- hand corrections read off each plate at 1024 px -------------------------
# The auto pass finds painted blobs by their edges. These tables fix what it
# still gets wrong, judged by eye against the plate. u, v are floor coordinates
# (0..1: u across, v down the plate), the same space DEPTH uses.
#   PLATE_REJECT[n] = [(u, v), ...]           floor paint, not a standing object
#   PLATE_FIX[n]    = [(u, v, kind), ...]     a real painted object, better named
#   PLATE_ADD[n]    = [(kind, u, v, w, d, rot_deg), ...]   painted, but missed
# ---- per-room theme, read off each plate ------------------------------------
# Each room gets a wall height, torch tint, some closed edges (a solid wall
# where the plate has a door it should not have) and wall piers (buttresses and
# low ledge blocks that push into the room and break the square plan).
#   inset[e]  = metres the closed wall is made thicker, pushing its face into
#               the room (different room sizes and shapes, same outer footprint)
#   alcoves   = (edge, along, half width, decor kind): a paved niche cut back
#               into that thick wall, with trim jambs and a lintel
#   plan      = decor for the room, in its theme: wall items (banner, chains,
#               weaponrack) or floor items (barrel, crate, cratestack, boulder,
#               chest, statue, anvil, brazier), added until the room is dressed
THEME = {
    17: {'name': 'sewer',   'h': 2.95, 'closed': ['S'],      'tint': (0.72, 0.92, 0.82), 'piers': 2,
         'inset': {'S': 0.95}, 'alcoves': [('S', -2.95, 1.15, 'barrel')],
         'plan': ['chains', 'barrel', 'cratestack', 'mushroom', 'ropecoil', 'bucket', 'chains', 'banner',
                  'sack', 'urn', 'shield', 'crystal', 'mushroom', 'timbers']},
    18: {'name': 'cellar',  'h': 3.35, 'closed': ['W'],      'tint': (1.00, 0.80, 0.55), 'piers': 1,
         'inset': {'W': 1.40}, 'alcoves': [('W', 2.95, 1.25, 'cratestack'), ('W', -2.95, 1.15, 'barrel')],
         'plan': ['barrel', 'sack', 'sack', 'cratestack', 'urn', 'timbers', 'bucket', 'banner', 'barrel',
                  'shield', 'cauldron', 'urn', 'candlestand']},
    19: {'name': 'sewer',   'h': 2.75, 'closed': ['E'],      'tint': (0.68, 0.90, 0.78), 'piers': 3,
         'inset': {'E': 1.00}, 'alcoves': [('E', 2.95, 1.10, 'barrel'), ('E', -2.95, 1.10, 'crate')],
         'plan': ['chains', 'barrel', 'mushroom', 'cratestack', 'bucket', 'ropecoil', 'chains', 'banner',
                  'crystal', 'sack', 'shield', 'cauldron', 'urn']},
    21: {'name': 'stream',  'h': 3.10, 'closed': ['E'],      'tint': (0.74, 0.95, 0.86), 'piers': 2,
         'inset': {'E': 0.85}, 'alcoves': [('E', -2.95, 1.10, 'barrel')],
         'plan': ['barrel', 'cratestack', 'trough', 'bucket', 'ropecoil', 'mushroom', 'chains', 'banner',
                  'boulder', 'sack', 'crystal', 'urn', 'shield']},
    22: {'name': 'ice',     'h': 3.90, 'closed': ['N'],      'tint': (0.62, 0.82, 1.00), 'piers': 2,
         'inset': {'N': 1.45}, 'alcoves': [('N', 2.95, 1.20, 'cratestack'), ('N', -2.95, 1.15, 'boulder')],
         'plan': ['crystal', 'boulder', 'crystal', 'cratestack', 'banner', 'chains', 'trough', 'sack',
                  'crystal', 'shield', 'bucket', 'boulder', 'urn']},
    23: {'name': 'forge',   'h': 3.55, 'closed': ['N'],      'tint': (1.00, 0.62, 0.36), 'piers': 1,
         'inset': {'N': 1.25}, 'alcoves': [('N', 2.95, 1.20, 'anvil'), ('N', -2.95, 1.10, 'barrel')],
         'plan': ['anvil', 'cauldron', 'weaponrack', 'timbers', 'cratestack', 'bucket', 'chains', 'shield',
                  'barrel', 'cart', 'candlestand', 'shield', 'timbers']},
    24: {'name': 'guild',   'h': 3.80, 'closed': ['E'],      'tint': (1.00, 0.84, 0.62), 'piers': 1,
         'inset': {'E': 0.90}, 'alcoves': [('E', 2.95, 1.15, 'chest')],
         'plan': ['chest', 'sack', 'cratestack', 'cauldron', 'banner', 'shield', 'urn', 'candlestand',
                  'chains', 'candlestand', 'table', 'barrel', 'shield', 'urn']},
    25: {'name': 'mine',    'h': 2.60, 'closed': ['W', 'S'], 'tint': (1.00, 0.82, 0.58), 'piers': 3,
         'inset': {'W': 1.10, 'S': 0.70}, 'alcoves': [('W', -2.95, 1.10, 'barrel'), ('S', 2.95, 1.10, 'boulder')],
         'plan': ['cratestack', 'cart', 'timbers', 'boulder', 'bucket', 'chains', 'weaponrack', 'crystal',
                  'cauldron', 'timbers', 'candlestand', 'sack', 'bucket']},
    26: {'name': 'lava',    'h': 3.05, 'closed': ['E'],      'tint': (1.00, 0.46, 0.22), 'piers': 2,
         'inset': {'E': 0.95}, 'alcoves': [('E', -2.95, 1.10, 'brazier')],
         'plan': ['brazier', 'cauldron', 'boulder', 'chains', 'cratestack', 'crystal', 'bones', 'banner',
                  'crystal', 'brazier', 'shield', 'timbers', 'candlestand']},
    27: {'name': 'lake',    'h': 2.90, 'closed': ['E'],      'tint': (0.66, 0.86, 1.00), 'piers': 2,
         'inset': {'E': 1.10}, 'alcoves': [('E', 2.95, 1.15, 'barrel')],
         'plan': ['barrel', 'cratestack', 'trough', 'ropecoil', 'chains', 'banner', 'boulder', 'bucket',
                  'sack', 'mushroom', 'crystal', 'urn', 'shield']},
    28: {'name': 'tree',    'h': 3.40, 'closed': ['W'],      'tint': (0.86, 0.98, 0.66), 'piers': 1,
         'inset': {'W': 1.00}, 'alcoves': [('W', 2.95, 1.10, 'barrel')],
         'plan': ['tree', 'mushroom', 'mushroom', 'boulder', 'sack', 'cratestack', 'barrel', 'banner',
                  'chains', 'trough', 'ropecoil', 'crystal', 'tree', 'urn']},
    29: {'name': 'chamber', 'h': 4.30, 'closed': ['S'],      'tint': (0.96, 0.80, 0.62), 'piers': 3,
         'inset': {'S': 1.20}, 'alcoves': [('S', -2.95, 1.20, 'statue'), ('S', 2.95, 1.20, 'brazier')],
         'plan': ['statue', 'candlestand', 'banner', 'shield', 'chains', 'cratestack', 'brazier', 'urn',
                  'altar', 'candlestand', 'shield', 'sack', 'cauldron']},
    31: {'name': 'pool',    'h': 3.30, 'closed': ['N'],      'tint': (0.66, 0.88, 1.00), 'piers': 2,
         'inset': {'N': 0.90}, 'alcoves': [('N', -2.95, 1.10, 'statue')],
         'plan': ['statue', 'candlestand', 'urn', 'cratestack', 'chains', 'banner', 'bucket', 'ropecoil',
                  'crystal', 'sack', 'barrel', 'cauldron', 'shield']},
    32: {'name': 'nest',    'h': 2.75, 'closed': ['W'],      'tint': (0.82, 0.92, 0.60), 'piers': 3,
         'inset': {'W': 1.20}, 'alcoves': [('W', 2.95, 1.15, 'boulder'), ('W', -2.95, 1.10, 'boulder')],
         'plan': ['bones', 'bones', 'mushroom', 'boulder', 'cratestack', 'chains', 'banner', 'sack',
                  'timbers', 'mushroom', 'ropecoil', 'bones', 'trough']},
    33: {'name': 'chapel',  'h': 4.70, 'closed': ['S'],      'tint': (1.00, 0.82, 0.60), 'piers': 2,
         'inset': {'S': 1.40}, 'alcoves': [('S', -2.95, 1.25, 'statue'), ('S', 2.95, 1.25, 'statue')],
         'plan': ['altar', 'statue', 'candlestand', 'banner', 'candlestand', 'brazier', 'chains', 'shield',
                  'cratestack', 'urn', 'banner', 'candlestand', 'shield']},
    34: {'name': 'trap',    'h': 3.00, 'closed': ['E'],      'tint': (1.00, 0.70, 0.50), 'piers': 2,
         'inset': {'E': 0.85}, 'alcoves': [('E', 2.95, 1.10, 'crate'), ('E', -2.95, 1.10, 'barrel')],
         'plan': ['chains', 'cart', 'cratestack', 'weaponrack', 'banner', 'brazier', 'shield', 'bones',
                  'cauldron', 'timbers', 'shield', 'bones', 'bucket']},
}


def make_piers(room, alcoves=()):
    """Wall piers for one room: thick buttresses and low ledge blocks standing
    against the wall face. Deterministic, so a rebuilt room is the same room."""
    th = THEME.get(room['n'], {})
    k = int(th.get('piers', 0))
    if k <= 0:
        return []
    n = room['n']
    edges = sorted(EDGES, key=lambda e: hashf(n, ord(e), 41))
    bays = sorted((2.95, -2.95, 7.15, -7.15), key=lambda a: hashf(n, int(abs(a) * 10), 43))
    out, used = [], []
    for i in range(k):
        e = edges[i % 4]
        half = 0.78 + 0.42 * hashf(n, i, 51)
        depth = 0.52 + 0.42 * hashf(n, i, 47)
        hf = 1.0 if (i == 0 or hashf(n, i, 53) > 0.55) else (0.30 + 0.10 * hashf(n, i, 59))
        for along in bays:
            if any(ue == e and abs(ua - along) < 2.4 for (ue, ua) in used):
                continue
            if abs(abs(along) - 5.4) < 1.2:            # wall torches hang here
                continue
            if any(ac['e'] == e and abs(along - ac['along']) < half + ac['half'] + 0.35
                   for ac in alcoves):                 # the alcove bay stays open
                continue
            out.append({'e': e, 'along': along, 'half': round(half, 3),
                        'depth': round(depth, 3), 'hf': hf})
            used.append((e, along))
            break
    return out


PLATE_REJECT = {
    # step edges and shadow, not furniture
    17: [(0.877, 0.908), (0.092, 0.915)],
    # rubble banks and ledges round the muck channel
    19: [(0.908, 0.877), (0.069, 0.662), (0.085, 0.869), (0.231, 0.223)],
    # stream bank stones
    21: [(0.092, 0.531), (0.885, 0.277)],
    # darker ice tiles in the frozen floor
    22: [(0.085, 0.231), (0.915, 0.177)],
    # the tool block on the east side is a rack, not a pillar
    23: [(0.631, 0.162)],
    # floor edge at the south-west corner
    24: [(0.315, 0.923), (0.077, 0.923)],
    # the cart rails and the spiral stair, not a bench and a pillar
    25: [(0.392, 0.185), (0.815, 0.462)],
    # lake shore stones and duckboards
    27: [(0.069, 0.900), (0.700, 0.815)],
    # rubble at the foot of the east wall and the alcove statue
    29: [(0.800, 0.323), (0.346, 0.123)],
    # the stone bollard at the pool's west side
    31: [(0.208, 0.400)],
    # the bones on the nest, a rock at the west wall
    32: [(0.454, 0.200), (0.492, 0.685), (0.585, 0.208), (0.238, 0.446)],
    # pews and candle stands taken for loose furniture (the pews are added below)
    33: [(0.846, 0.869), (0.246, 0.608), (0.200, 0.469), (0.831, 0.477)],
    # the grating across the middle of the floor
    34: [(0.477, 0.685)],
}
PLATE_FIX = {
    # the bottle shelves along the east wall of the guild hall
    24: [(0.692, 0.215, 'shelf'), (0.754, 0.515, 'shelf')],
}
PLATE_ADD = {
    # the two rows of barrels on the cellar floor, and shelving on both walls
    18: [('barrel', .445, .30, .95, .95, 0), ('barrel', .585, .30, .95, .95, 20),
         ('barrel', .445, .42, .95, .95, 40), ('barrel', .585, .42, .95, .95, 10),
         ('shelf', .035, .35, 2.0, .4, 0), ('shelf', .965, .35, 2.0, .4, 0)],
    # the tool rack on the workshop's east wall
    23: [('weaponrack', .82, .35, 1.6, .5, 0)],
    # the two chests in the guild hall
    24: [('chest', .52, .80, .95, .60, 0), ('chest', .80, .80, 1.0, .65, 0)],
    # crates by the mining site's north-east wall
    25: [('cratestack', .82, .14, 1.5, 1.1, 30)],
    # crates on the tree-house deck
    28: [('cratestack', .30, .70, 1.5, 1.1, 40)],
    # the eight pews of the chapel, four on each side of the carpet
    33: [('bench', .27, .50, 2.0, .46, 0), ('bench', .73, .50, 2.0, .46, 0),
         ('bench', .27, .60, 2.0, .46, 0), ('bench', .73, .60, 2.0, .46, 0),
         ('bench', .27, .70, 2.0, .46, 0), ('bench', .73, .70, 2.0, .46, 0),
         ('bench', .27, .80, 2.0, .46, 0), ('bench', .73, .80, 2.0, .46, 0)],
}
BASE_RGB = {'cauldron': (0.05, 0.045, 0.04), 'urn': (0.20, 0.11, 0.06), 'sack': (0.24, 0.19, 0.12),
            'bucket': (0.11, 0.07, 0.035), 'timbers': (0.11, 0.07, 0.035), 'cart': (0.10, 0.065, 0.035),
            'altar': (0.12, 0.11, 0.10), 'candlestand': (0.05, 0.045, 0.04), 'mushroom': (0.16, 0.15, 0.12),
            'crystal': (0.40, 0.55, 0.68), 'bones': (0.42, 0.39, 0.33), 'shield': (0.10, 0.065, 0.035),
            'tree': (0.09, 0.06, 0.035), 'ropecoil': (0.24, 0.19, 0.12), 'trough': (0.11, 0.07, 0.035),
            'barrel': (0.09, 0.05, 0.025), 'crate': (0.10, 0.06, 0.03), 'cratestack': (0.10, 0.06, 0.03),
            'chest': (0.10, 0.06, 0.035), 'shelf': (0.09, 0.055, 0.03), 'bench': (0.10, 0.06, 0.03),
            'table': (0.10, 0.06, 0.03), 'weaponrack': (0.10, 0.06, 0.03), 'chains': (0.03, 0.03, 0.03),
            'cobweb': (0.56, 0.58, 0.62), 'banner': (0.22, 0.08, 0.06), 'brazier': (0.05, 0.04, 0.035),
            'statue': (0.11, 0.11, 0.11), 'anvil': (0.05, 0.05, 0.05), 'crate': (0.10, 0.06, 0.03)}


def apply_plate(room, sites, levels, nz, nx):
    """Correct the auto detector against the plate: drop floor paint that was
    taken for an object, rename objects put in the wrong class, and add the
    painted things it missed or split apart."""
    n = room['n']
    rej = PLATE_REJECT.get(n, [])
    fix = PLATE_FIX.get(n, [])
    keep = []
    for b in sites:
        u, v = b['cx'] / nx, b['cz'] / nz
        if any((u - ru) ** 2 + (v - rv) ** 2 < 0.055 ** 2 for ru, rv in rej):
            continue
        for fu, fv, fk in fix:
            if (u - fu) ** 2 + (v - fv) ** 2 < 0.06 ** 2:
                b['kind'] = fk
        keep.append(b)
    for (kind, u, v, w, d, rdeg) in PLATE_ADD.get(n, []):
        ix = min(nx - 1, max(0, int(u * nx)))
        iz = min(nz - 1, max(0, int(v * nz)))
        keep.append({'kind': kind, 'cells': 0, 'bw': 0, 'bh': 0,
                     'cx': u * nx, 'cz': v * nz, 'w': w, 'd': d,
                     'rot': math.radians(rdeg),
                     'level': int(levels[iz, ix]),
                     'score': 0.0,
                     'rgb': np.array(BASE_RGB.get(kind, (0.09, 0.06, 0.04)))})
    return keep


def special_mask(room, nz, nx):
    """Stair wells and raised decks: the fallback brazier never goes there."""
    U, V = np.meshgrid((np.arange(nx) + 0.5) / nx, (np.arange(nz) + 0.5) / nz)
    m = np.zeros((nz, nx), dtype=bool)
    for sh in DEPTH.get(room['n'], []):
        if sh[0] in ('setE', 'riseE'):
            _, cu, cv, ru, rv = sh[:5]
            m |= ((U - cu) / ru) ** 2 + ((V - cv) / rv) ** 2 <= 1.0
    return m


LEVEL_SHADE = {-2: 0.50, -1: 0.72, 0: 1.0, 1: 1.15}
# what lies in the sunken pits: a real surface at the bottom of the hole
LIQUID = {17: 'water', 19: 'water', 21: 'water', 27: 'water', 31: 'water'}

# doorway lanes kept clear of furniture: a prop never stands in a doorway, or
# right in front of one, where it would block the passage between two rooms.
LANE_CLEAR = 1.6      # metres of clear floor in front of the wall face
LANE_MARGIN = 0.25    # extra clearance each side of the door opening


def prop_box(kind, w, d):
    """Half-extents of the built prop's footprint, matching build_room()."""
    if kind == 'brazier':
        return (0.38, 0.38)
    if kind == 'pillar':
        return (0.36, 0.36)
    if kind == 'shelf':
        return (min(1.9, max(1.0, w * 0.9)) / 2.0 + 0.05, 0.19)
    if kind == 'weaponrack':
        return (min(1.9, max(1.2, w)) / 2.0 + 0.07, 0.31)
    if kind == 'banner':
        return (0.50, 0.16)
    if kind == 'chains':
        return (0.42, 0.20)
    simple = {'cauldron': (0.36, 0.36), 'urn': (0.24, 0.24), 'sack': (0.31, 0.31), 'bucket': (0.20, 0.20),
              'timbers': (0.62, 0.42), 'cart': (0.62, 0.42), 'altar': (0.78, 0.45), 'candlestand': (0.33, 0.20),
              'mushroom': (0.36, 0.36), 'crystal': (0.40, 0.40), 'bones': (0.38, 0.38), 'shield': (0.34, 0.10),
              'tree': (0.58, 0.58), 'ropecoil': (0.31, 0.31), 'trough': (0.68, 0.34)}
    if kind in simple:
        return simple[kind]
    if kind == 'cobweb':
        return (0.64, 0.64)
    if kind == 'cratestack':
        return (0.74, 0.64)
    if kind == 'statue':
        return (0.34, 0.34)
    if kind == 'anvil':
        return (0.42, 0.30)
    if kind == 'table':
        tw, td = max(0.9, min(1.7, w * 0.85)), max(0.6, min(0.95, d * 0.85))
        return (tw / 2.0 + 0.46, max(td / 2.0, 0.22))      # with its two chairs
    if kind == 'chest':
        return (max(0.7, min(1.0, w * 0.85)) / 2.0 * 1.04, max(0.45, min(0.62, d * 0.85)) / 2.0 * 1.04)
    if kind == 'stool':
        return (0.2, 0.2)
    if kind == 'bench':
        return (min(2.4, max(0.9, w * 0.92)) / 2.0, min(0.62, max(0.32, d * 0.92)) / 2.0)
    if kind == 'barrel':
        rr = max(0.24, min(0.44, 0.45 * min(w, d) + 0.12)) * 1.06   # with its hoops
        return (rr, rr)
    if kind == 'boulder':
        rr = min(1.15, max(0.3, 0.55 * min(w, d)))
        return (rr, rr)
    if kind == 'rubble':
        return (0.5, 0.5)
    return (max(0.44, min(1.05, w * 0.8)) / 2.0 * 1.04, max(0.44, min(1.05, d * 0.8)) / 2.0 * 1.04)


def prop_aabb(kind, w, d, rot):
    """Axis-aligned half-extents of the turned prop's footprint."""
    hx, hz = prop_box(kind, w, d)
    c, s = abs(math.cos(rot)), abs(math.sin(rot))
    return (hx * c + hz * s, hx * s + hz * c)


def clear_doorway(room, wx, wz, ahx, ahz, lvl, levels, xs, zs, x0, x1, z0, z1, placed):
    """Slide a prop out of every doorway lane; return its new (wx, wz).

    A prop that would stand in a doorway, or in the clear strip in front of it,
    moves the shortest distance that clears the lane: sideways along the wall,
    or back into the room. It only moves onto floor at its own level.
    """
    nx, nz = len(xs) - 1, len(zs) - 1
    cwid, cdpt = (x1 - x0) / nx, (z1 - z0) / nz

    def level_at(px_, pz_):
        ix = min(nx - 1, max(0, int((px_ - x0) / cwid)))
        iz = min(nz - 1, max(0, int((pz_ - z0) / cdpt)))
        return int(levels[iz, ix])

    def ok(x, z):
        if x - ahx < x0 + 0.02 or x + ahx > x1 - 0.02 or z - ahz < z0 + 0.02 or z + ahz > z1 - 0.02:
            return False
        for (dx, dz) in ((0, 0), (ahx, ahz), (ahx, -ahz), (-ahx, ahz), (-ahx, -ahz),
                         (ahx, 0), (-ahx, 0), (0, ahz), (0, -ahz)):
            if level_at(x + dx, z + dz) != lvl:
                return False
        for (ox, oz, orad) in placed:
            if (x - ox) ** 2 + (z - oz) ** 2 < (math.hypot(ahx, ahz) + orad + 0.12) ** 2:
                return False
        return True

    for e in EDGES:
        if not room['doorways'][e]['open']:
            continue
        t = reveal(room, e)
        if e in ('N', 'S'):
            along, ah = wx, ahx
            depth, dh = (wz + S / 2 if e == 'N' else S / 2 - wz), ahz
            normal = (0.0, 1.0 if e == 'N' else -1.0)       # into the room
            tangent = (1.0, 0.0)
        else:
            along, ah = wz, ahz
            depth, dh = (wx + S / 2 if e == 'W' else S / 2 - wx), ahx
            normal = (1.0 if e == 'W' else -1.0, 0.0)       # into the room
            tangent = (0.0, 1.0)
        lim = DOOR_W / 2.0 + LANE_MARGIN + ah
        if depth - dh >= t + LANE_CLEAR or abs(along) >= lim:
            continue
        sgn = 1.0 if along >= 0 else -1.0
        moves = []
        for s in (sgn, -sgn):                               # aside along the wall first,
            d = s * lim - along
            moves.append((wx + tangent[0] * d, wz + tangent[1] * d))
        d = (t + LANE_CLEAR + dh) - depth
        moves.append((wx + normal[0] * d, wz + normal[1] * d))   # then back into the room
        for mx, mz in moves:
            if ok(mx, mz):
                wx, wz = mx, mz
                break
    return wx, wz


def build_room(room, out_dir):
    global SHADE, AUTO_UV, H
    wipe()
    AUTO_UV = False
    th = THEME.get(room['n'], {})
    H = float(th.get('h', 3.20))
    closed = set(th.get('closed', ()))
    room = dict(room)
    room['doorways'] = {e: dict(room['doorways'][e],
                               open=bool(room['doorways'][e]['open'] and e not in closed))
                        for e in EDGES}
    # thick walls on closed edges shrink the room and make space for alcoves
    inset_d = {e: (float(th.get('inset', {}).get(e, 0.0)) if e in closed else 0.0) for e in EDGES}
    face_d = {e: reveal(room, e) + inset_d[e] for e in EDGES}
    alc_by_e = {e: [] for e in EDGES}
    for (ae, along, half, kind) in th.get('alcoves', ()):
        if ae not in closed or inset_d[ae] < 0.6:
            continue
        half = min(half, S / 2.0 - abs(along) - 0.75)
        a_c = S / 2.0 + along
        back = reveal(room, ae) + 0.04
        top_ = min(2.30, H - 0.38)
        if half < 0.7 or face_d[ae] - back < 0.55:
            continue
        alc_by_e[ae].append({'e': ae, 'along': along, 'a': a_c, 'half': half,
                             'a0': a_c - half, 'a1': a_c + half,
                             'back': back, 'face': face_d[ae], 'top': top_, 'kind': kind})
    alcoves = [ac for e in EDGES for ac in alc_by_e[e]]
    pier_list = make_piers(room, alcoves)

    tN, tE, tS, tW = (reveal(room, e) for e in EDGES)
    dN, dE, dS, dW = (depth_px(room, e) for e in EDGES)

    x0, x1 = -S / 2 + face_d['W'], S / 2 - face_d['E']
    z0, z1 = -S / 2 + face_d['N'], S / 2 - face_d['S']
    nx = max(8, int(round((x1 - x0) / CELL)))
    nz = max(8, int(round((z1 - z0) / CELL)))
    xs = np.linspace(x0, x1, nx + 1)
    zs = np.linspace(z0, z1, nz + 1)

    # ---- tone map of the floor only: the painted wall band is cropped away, so
    # nothing that was drawn as a wall can end up lying flat inside the room
    img_path = os.path.join(PROJ, room['file'].replace('/', os.sep))
    img = bpy.data.images.load(img_path)
    w, h = img.size
    buf = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(buf)
    px = buf.reshape(h, w, 4)[::-1]                      # row 0 = north
    lum = 0.2126 * px[..., 0] + 0.7152 * px[..., 1] + 0.0722 * px[..., 2]

    levels = make_levels(room, nz, nx)

    # ---- read the props off the plate: the paintings already place furniture
    # and clutter, so find the painted clusters on flat floor, take their
    # footprint and their colour, and stand something up on each of them
    crop_rgb = px[dN:S_PX - dS, dW:S_PX - dE, :3]
    cw, chh = (x1 - x0) / nx, (z1 - z0) / nz
    sites, walkable = read_props(room, lum, crop_rgb, levels, nz, nx, cw, chh, dN, dE, dS, dW)
    if os.environ.get('ROOM_DEBUG'):
        for b in sites:
            print(f"RAW {room['n']} {b['kind']} u={b['cx'] / nx:.3f} v={b['cz'] / nz:.3f} cells={b['cells']}")
    sites = apply_plate(room, sites, levels, nz, nx)

    # the floor is stone, not the plate: paving texture sampled in metres
    FLOOR_TILE = 1.7
    floor_mat = tex_material('floor', 'paving.png', 'paving_n.png', 'paving_r.png')
    rock_mat = plain_material('rock', (0.042, 0.037, 0.031), 0.9)
    # walls: tileable stone with normal and roughness maps, at three scales so
    # no two stones hand out the same patch of grain; the shared trim sheet
    # dresses doors, plinths, copings and capitals
    stone_mats = [tex_material('stone_a', 'stone.png', 'stone_n.png', 'stone_r.png', (8.5, 8.5)),
                  tex_material('stone_b', 'stone.png', 'stone_n.png', 'stone_r.png', (10.5, 10.5)),
                  tex_material('stone_c', 'stone.png', 'stone_n.png', 'stone_r.png', (7.0, 7.0))]
    trim_mat = tex_material('trim', 'trim.png', 'trim_n.png', 'trim_r.png')

    mats = [floor_mat, rock_mat, *stone_mats, trim_mat]
    mb = MeshBuilder()
    FLOOR, ROCK = 0, 1
    STONE_A, STONE_B, STONE_C, TRIM = 2, 3, 4, 5
    STONES = (STONE_A, STONE_B, STONE_C)

    def floor_u(x):
        return x / FLOOR_TILE

    def floor_v(z):
        return z / FLOOR_TILE

    # ---- paving: every cell is a flat stone slab set into a joint, so the
    # floor is real paving rather than one painted sheet with steps cut in it.
    # Stones at the same level are chamfered apart; at a step the edge stays
    # crisp and the riser below it does the work.
    for iz in range(nz):
        for ix in range(nx):
            L = int(levels[iz, ix])
            y = L * STEP
            xa, xb, za, zb = xs[ix], xs[ix + 1], zs[iz], zs[iz + 1]
            SHADE = LEVEL_SHADE[L] * (0.93 + 0.14 * hashf(room['n'], iz, ix, 3))
            # occlusion: stones near a wall sit in the shade of it
            SHADE *= 0.80 + 0.20 * min(1.0, max(0, min(ix, nx - 1 - ix, iz, nz - 1 - iz) - 1) / 5.0)
            nb = {}
            for di, dj, k in ((-1, 0, 'N'), (1, 0, 'S'), (0, -1, 'W'), (0, 1, 'E')):
                ni, nj = iz + di, ix + dj
                nb[k] = int(levels[ni, nj]) if (0 <= ni < nz and 0 <= nj < nx) else None
            # every stone edge that is not against the wall is chamfered, so the
            # lip of a step is a cut edge too and not a razor line
            ch = {k: (v is not None) for k, v in nb.items()}

            xlo = xa + (JOINT if ch['W'] else 0.0)
            xhi = xb - (JOINT if ch['E'] else 0.0)
            zlo = za + (JOINT if ch['N'] else 0.0)
            zhi = zb - (JOINT if ch['S'] else 0.0)
            mb.quad(
                [(xlo, y, zlo), (xlo, y, zhi), (xhi, y, zhi), (xhi, y, zlo)], (0, 1, 0),
                [(floor_u(xlo), floor_v(zlo)), (floor_u(xlo), floor_v(zhi)),
                 (floor_u(xhi), floor_v(zhi)), (floor_u(xhi), floor_v(zlo))], FLOOR,
            )
            # chamfers run the full side so neighbouring chamfers cross at the
            # corners and no pinhole is left looking through the floor
            SHADE = LEVEL_SHADE[L] * 0.78
            if ch['W']:
                mb.quad([(xlo, y, za), (xlo, y, zb), (xa, y - JOINT_D, zb), (xa, y - JOINT_D, za)],
                        (-1, 1, 0), [(0, 0)] * 4, ROCK)
            if ch['E']:
                mb.quad([(xhi, y, za), (xhi, y, zb), (xb, y - JOINT_D, zb), (xb, y - JOINT_D, za)],
                        (1, 1, 0), [(0, 0)] * 4, ROCK)
            if ch['N']:
                mb.quad([(xa, y, zlo), (xb, y, zlo), (xb, y - JOINT_D, za), (xa, y - JOINT_D, za)],
                        (0, 1, -1), [(0, 0)] * 4, ROCK)
            if ch['S']:
                mb.quad([(xa, y, zhi), (xb, y, zhi), (xb, y - JOINT_D, zb), (xa, y - JOINT_D, zb)],
                        (0, 1, 1), [(0, 0)] * 4, ROCK)

            for (di, dj, axis, at, want, key) in (
                (-1, 0, 'z', za, (0, 0, -1), 'N'),
                (1, 0, 'z', zb, (0, 0, 1), 'S'),
                (0, -1, 'x', xa, (-1, 0, 0), 'W'),
                (0, 1, 'x', xb, (1, 0, 0), 'E'),
            ):
                if nb[key] is None:
                    continue          # the wall stands here; no face needed
                yl = nb[key] * STEP
                if yl >= y:
                    continue
                # the riser runs between the two chamfers, so it must start and
                # stop a joint-depth below each stone's top face
                lo, hi = yl - JOINT_D, y - JOINT_D
                SHADE = LEVEL_SHADE[L] * 0.82
                if axis == 'z':
                    pts = [(xa, lo, at), (xb, lo, at), (xb, hi, at), (xa, hi, at)]
                    uv = [(floor_u(xa), floor_v(at)), (floor_u(xb), floor_v(at)),
                          (floor_u(xb), floor_v(at)), (floor_u(xa), floor_v(at))]
                else:
                    pts = [(at, lo, za), (at, lo, zb), (at, hi, zb), (at, hi, za)]
                    uv = [(floor_u(at), floor_v(za)), (floor_u(at), floor_v(zb)),
                          (floor_u(at), floor_v(zb)), (floor_u(at), floor_v(za))]
                mb.quad(pts, want, uv, ROCK)
    SHADE = 1.0

    # ---- the surface in each sunken pit: water, lava or coals, set a little
    # above the pit floor so the hole reads as a pool and not a painted bottom
    liquid = LIQUID.get(room['n'])
    if liquid:
        liq_mat = plain_material('water', (0.02, 0.085, 0.115), 0.06)
        bsdf = liq_mat.node_tree.nodes['Principled BSDF']
        al = _socket(bsdf, 'Alpha')
        if al is not None:
            al.default_value = 0.42
        try:
            liq_mat.blend_method = 'BLEND'
        except Exception:
            pass
        mats.append(liq_mat)
        LIQ = len(mats) - 1
        wy = PIT * STEP + 0.09
        for sh in DEPTH.get(room['n'], []):
            if sh[0] == 'pit':
                _, u0, v0, u1, v1 = sh
                ax0, ax1 = x0 + u0 * (x1 - x0), x0 + u1 * (x1 - x0)
                az0, az1 = z0 + v0 * (z1 - z0), z0 + v1 * (z1 - z0)
                mb.quad([(ax0, wy, az0), (ax0, wy, az1), (ax1, wy, az1), (ax1, wy, az0)],
                        (0, 1, 0), [(0, 0)] * 4, LIQ)
            elif sh[0] == 'pitE':
                _, cu, cv, ru, rv = sh
                cx_, cz_ = x0 + cu * (x1 - x0), z0 + cv * (z1 - z0)
                rx_, rz_ = ru * (x1 - x0) * 0.94, rv * (z1 - z0) * 0.94
                n = 28
                pts = [(cx_ + rx_ * math.cos(i * math.tau / n), wy,
                        cz_ + rz_ * math.sin(i * math.tau / n)) for i in range(n)]
                mb.poly(pts, (0, 1, 0), [(0, 0)] * n, LIQ)

    # ---- the reveal under each doorway: dark cut stone, exactly one wall deep
    def edge_world(e, a, d, y):
        """Point (a along the edge, d into the room) on edge e."""
        if e == 'N':
            return (-S / 2 + a, y, -S / 2 + d)
        if e == 'S':
            return (-S / 2 + a, y, S / 2 - d)
        if e == 'W':
            return (-S / 2 + d, y, -S / 2 + a)
        return (S / 2 - d, y, -S / 2 + a)

    def edge_box(e, a0, a1, ya0, ya1, d0, d1, mat, uvo=(0.0, 0.0), uvfn=None):
        if e == 'N':
            bx = (-S / 2 + a0, -S / 2 + a1, ya0, ya1, -S / 2 + d0, -S / 2 + d1)
        elif e == 'S':
            bx = (-S / 2 + a0, -S / 2 + a1, ya0, ya1, S / 2 - d1, S / 2 - d0)
        elif e == 'W':
            bx = (-S / 2 + d0, -S / 2 + d1, ya0, ya1, -S / 2 + a0, -S / 2 + a1)
        else:
            bx = (S / 2 - d1, S / 2 - d0, ya0, ya1, -S / 2 + a0, -S / 2 + a1)
        mb.box(*bx, mat, uvfn if uvfn is not None else (lambda along, up: (along / S + uvo[0], up / S + uvo[1])))

    # ---- walls: courses of real stones, running bond, each stone set back a
    # little differently so the mortar lines catch the light. The door head is
    # put on a course joint so the opening is clean.
    COURSE = 0.46
    n_course = int(math.floor((DOOR_H + 1e-6) / COURSE))
    courses = [(i * COURSE, (i + 1) * COURSE) for i in range(n_course)]
    n_above = max(1, int(math.ceil((H - DOOR_H) / COURSE - 1e-6)))
    step_h = (H - DOOR_H) / n_above
    courses += [(DOOR_H + i * step_h, DOOR_H + (i + 1) * step_h) for i in range(n_above)]

    half_door = DOOR_W / 2
    for ei, e in enumerate(EDGES):
        t = reveal(room, e)
        td = face_d[e]                         # depth of this wall's inner face
        als = alc_by_e[e]
        if room['doorways'][e]['open']:
            SHADE = 0.6
            edge_box(e, S / 2 - half_door, S / 2 + half_door, -0.14, 0.0, 0.0, t, ROCK)

        def lay_courses(ci, y0, y1, spans, depth, sk):
            global SHADE
            L = 1.28
            a = -((ci % 2) * L / 2.0)
            bi = 0
            while a < S:
                b = a + L
                for (sa, sb) in spans:
                    c0, c1 = max(a, sa), min(b, sb)
                    if c1 - c0 < 0.14:
                        continue
                    bi += 1
                    h = hashf(room['n'], ei, ci, bi, sk)
                    inset_s = (0.0, 0.014, 0.028)[int(h * 300) % 3]
                    g = 0.003               # mortar joint
                    SHADE = 0.64 + 0.36 * min(1.0, (y0 + 0.2) / (H * 0.62))   # low courses in shade
                    edge_box(e, c0 + g, c1 - g, y0 + g, y1 - g, 0.0, depth - inset_s,
                             STONES[int(h * 997) % 3], (h * 4.0, 0.0))
                a = b

        for ci, (y0, y1) in enumerate(courses):
            # only a doorway cuts the door bay out of the courses; a closed
            # edge is solid stone all the way across
            if room['doorways'][e]['open']:
                spans = ([(0.0, S / 2 - half_door), (S / 2 + half_door, S)]
                         if y1 <= DOOR_H + 1e-6 else [(0.0, S)])
            else:
                spans = [(0.0, S)]
            # an alcove cuts its bay out of the wall face below its lintel
            act = [ac for ac in als if y0 < ac['top'] - 1e-6]
            face_spans = spans
            for ac in act:
                nxt = []
                for (sa, sb) in face_spans:
                    if sb <= ac['a0'] or sa >= ac['a1']:
                        nxt.append((sa, sb))
                        continue
                    if ac['a0'] - sa > 0.05:
                        nxt.append((sa, ac['a0']))
                    if sb - ac['a1'] > 0.05:
                        nxt.append((ac['a1'], sb))
                face_spans = nxt
            lay_courses(ci, y0, y1, face_spans, td, 0)
            for ac in act:                       # the recessed back of the niche
                lay_courses(ci, y0, y1, [(ac['a0'], ac['a1'])], ac['back'], 71)
        # coping slab along the top, capping the lintel too (trim sheet band 2)
        SHADE = 1.04
        edge_box(e, 0.0, S, H - 0.15, H, 0.0, td + 0.05, TRIM, uvfn=trim_uv(2, 1.6, 0.5))

        # plinth course at the foot of the wall, proud of the face (trim band 1)
        if room['doorways'][e]['open']:
            spans = [(0.0, S / 2 - half_door - 0.16), (S / 2 + half_door + 0.16, S)]
        else:
            spans = [(0.0, S)]
        for ac in als:                           # the plinth stops at an alcove mouth
            nxt = []
            lo, hi = ac['a0'] - 0.12, ac['a1'] + 0.12
            for (sa, sb) in spans:
                if sb <= lo or sa >= hi:
                    nxt.append((sa, sb))
                    continue
                if lo - sa > 0.15:
                    nxt.append((sa, lo))
                if sb - hi > 0.15:
                    nxt.append((hi, sb))
            spans = nxt
        for (sa, sb) in spans:
            if sb - sa > 0.2:
                SHADE = 0.78
                edge_box(e, sa, sb, 0.0, 0.22, 0.0, td + 0.05, TRIM, uvfn=trim_uv(1, 1.6, 0.22))

        # door frame: two jambs and a lintel, proud of the wall face (trim bands 0 and 3)
        if room['doorways'][e]['open']:
            SHADE = 0.92
            for (ja, jb) in ((S / 2 - half_door - 0.18, S / 2 - half_door),
                             (S / 2 + half_door, S / 2 + half_door + 0.18)):
                edge_box(e, ja, jb, 0.0, DOOR_H + 0.24, 0.0, td + 0.06, TRIM,
                         uvfn=trim_uv(0, 0.55, DOOR_H + 0.24))
            SHADE = 1.0
            edge_box(e, S / 2 - half_door - 0.18, S / 2 + half_door + 0.18,
                     DOOR_H, DOOR_H + 0.24, 0.0, td + 0.07, TRIM, uvfn=trim_uv(3, 1.6, 0.24))

        # alcoves: a paved niche in the thick wall, lined with trim jambs and a lintel
        for ac in als:
            a0, a1, bk, fc, top_ = ac['a0'], ac['a1'], ac['back'], ac['face'], ac['top']
            pts = [edge_world(e, a0, bk, 0.0), edge_world(e, a0, fc, 0.0),
                   edge_world(e, a1, fc, 0.0), edge_world(e, a1, bk, 0.0)]
            uv = []
            for p in pts:
                cx_ = min(x1, max(x0, p[0]))
                cz_ = min(z1, max(z0, p[2]))
                uv.append((floor_u(cx_), floor_v(cz_)))
            SHADE = 0.74
            mb.quad(pts, (0, 1, 0), uv, FLOOR)
            SHADE = 0.92
            for (ja, jb) in ((a0 - 0.09, a0), (a1, a1 + 0.09)):
                edge_box(e, ja, jb, 0.0, top_ + 0.01, bk - 0.02, fc + 0.06, TRIM,
                         uvfn=trim_uv(0, 0.55, top_ + 0.01))
            SHADE = 1.0
            edge_box(e, a0 - 0.09, a1 + 0.09, top_, top_ + 0.20, bk - 0.02, fc + 0.08, TRIM,
                     uvfn=trim_uv(3, 1.6, 0.20))
    SHADE = 1.0

    # ---- piers: thick buttresses and low ledge blocks against the walls
    AUTO_UV = True
    pier_placed = []
    for pi in pier_list:
        e = pi['e']
        px_, pz_ = wall_xz(e, S / 2.0 + pi['along'], face_d[e] + pi['depth'] / 2.0 - 0.03)
        rot = wall_rot(e)
        ph = H * pi['hf']
        SHADE = 0.94
        add_bevel_box(mb, px_, pz_, 2.0 * pi['half'], pi['depth'], 0.0, ph, rot, STONE_A, 0.05)
        if pi['hf'] >= 0.99:
            SHADE = 1.02
            add_bevel_box(mb, px_, pz_, 2.0 * pi['half'] + 0.12, pi['depth'] + 0.10,
                          ph - 0.15, ph + 0.05, rot, STONE_B, 0.04)
            SHADE = 0.8
            add_bevel_box(mb, px_, pz_, 2.0 * pi['half'] + 0.06, pi['depth'] + 0.06,
                          0.0, 0.24, rot, STONE_C, 0.04)
        else:
            SHADE = 1.0
            add_bevel_box(mb, px_, pz_, 2.0 * pi['half'] + 0.10, pi['depth'] + 0.08,
                          ph, ph + 0.09, rot, STONE_B, 0.035)
        SHADE = 1.0
        pier_placed.append((px_, pz_, math.hypot(pi['half'], pi['depth'] / 2.0) + 0.05))

    # corner pilasters: a base, a shaft and a capital at each inner corner
    for (px_, pz_) in ((x0 + 0.24, z0 + 0.24), (x1 - 0.24, z0 + 0.24),
                       (x0 + 0.24, z1 - 0.24), (x1 - 0.24, z1 - 0.24)):
        SHADE = 0.86
        add_bevel_box(mb, px_, pz_, 0.56, 0.56, 0.0, 0.36, 0.0, STONE_C, 0.04)
        SHADE = 0.96
        add_bevel_box(mb, px_, pz_, 0.42, 0.42, 0.36, H - 0.36, 0.0, STONE_A, 0.035)
        SHADE = 1.02
        add_bevel_box(mb, px_, pz_, 0.58, 0.58, H - 0.36, H, 0.0, STONE_C, 0.045)
    SHADE = 1.0

    # ---- stand the props up, sized and coloured from what was painted there
    wood = len(mats)
    mats.append(tex_material('wood', 'wood.png', 'wood_n.png', 'wood_r.png'))
    propstone = len(mats)
    mats.append(tex_material('propstone', 'stone.png', 'stone_n.png', 'stone_r.png', normal_strength=0.9))
    iron = len(mats)
    mats.append(tex_material('iron', 'iron.png', 'iron_n.png', 'iron_r.png', metallic=0.7, normal_strength=0.9))
    flame = len(mats)
    mats.append(emissive_material('flame', (1.0, 0.34, 0.07), 2.2))
    web = len(mats)
    mats.append(plain_material('web', (0.56, 0.58, 0.62), 1.0))
    w_al = _socket(mats[web].node_tree.nodes['Principled BSDF'], 'Alpha')
    if w_al is not None:
        w_al.default_value = 0.72
    try:
        mats[web].blend_method = 'BLEND'
    except Exception:
        pass
    cloth = len(mats)
    mats.append(plain_material('cloth', CLOTH.get(room['n'], (0.22, 0.08, 0.06)), 0.94))
    crystal = len(mats)
    mats.append(plain_material('crystal', (0.60, 0.76, 0.90), 0.14))       # ice, glass and cold water
    jute = len(mats)
    mats.append(plain_material('jute', (0.30, 0.235, 0.15), 0.96))         # sacking, rope, mushroom caps
    wax = len(mats)
    mats.append(plain_material('wax', (0.80, 0.74, 0.60), 0.55))           # candles, pale stems

    # a room the artist left almost bare still gets a fire: drop a brazier on the
    # emptiest patch of level paving, clear of stair wells and raised decks
    if len(sites) < 3:
        stair = special_mask(room, nz, nx)
        best = None
        for iz in range(nz):
            for ix in range(nx):
                if not walkable[iz, ix] or levels[iz, ix] != 0 or stair[iz, ix]:
                    continue
                clear = min(ix, nx - 1 - ix, iz, nz - 1 - iz)
                if any((ix + 0.5 - s['cx']) ** 2 + (iz + 0.5 - s['cz']) ** 2 < 36 for s in sites):
                    continue
                if best is None or clear > best[0]:
                    best = (clear, ix, iz)
        if best:
            sites.append({'kind': 'brazier', 'cells': 6, 'bw': 3, 'bh': 3, 'fill': 1.0,
                          'cx': best[1] + 0.5, 'cz': best[2] + 0.5, 'score': 0.0,
                          'level': int(levels[best[2], best[1]]),
                          'rgb': np.array([0.05, 0.04, 0.035])})

    props = []
    placed = list(pier_placed)   # (x, z, radius) of things already standing on the floor
    wall_used = []         # (edge, along, half width) of things hung on a wall
    n_painted = len(sites)

    globals()['PROP_Y'] = 0.0

    def emit(kind, wx, wz, rot, w, d, rgb, level=0, cells=0, on_wall=None, web_dir=(1, 1)):
        """Build one prop, keep it out of every doorway lane, and record it.
        on_wall=(edge, along, half) is set for things hung flat on a wall: they
        are not slid, because sliding would pull them off the wall."""
        global PROP_Y
        PROP_Y = float(level) * STEP
        seed = int(room['n'] * 131 + len(props) * 17)
        if kind in ('chains', 'cauldron', 'candlestand'):
            mi = iron
        elif kind == 'cobweb':
            mi = web
        elif kind == 'banner':
            mi = cloth
        elif kind == 'crystal':
            mi = crystal
        elif kind in ('sack', 'ropecoil'):
            mi = jute
        elif kind in ('pillar', 'boulder', 'rubble', 'statue', 'altar', 'mushroom', 'bones'):
            mi = propstone
        else:
            mi = wood
        ahx, ahz = prop_aabb(kind, w, d, rot)
        if on_wall is None and kind != 'cobweb':
            wx, wz = clear_doorway(room, wx, wz, ahx, ahz, level, levels, xs, zs, x0, x1, z0, z1, placed)
        extra = build_prop(mb, kind, wx, wz, rot, w, d, seed, mi, iron, flame, web, web_dir,
                           crystal=crystal, jute=jute, wax=wax)
        placed.append((wx, wz, math.hypot(ahx, ahz)))
        props.append({'kind': kind, 'x': round(wx, 3), 'z': round(wz, 3),
                      'w': round(w, 3), 'd': round(d, 3), 'cells': int(cells),
                      'hx': round(ahx, 3), 'hz': round(ahz, 3)})
        for ex in extra:
            props.append(ex)
        if on_wall is not None:
            wall_used.append(on_wall)
        return wx, wz

    # ---- the painted props: furniture and clutter read off the plate
    for b in sites:
        level = int(b.get('level', 0))
        wx, wz = x0 + b['cx'] * cw, z0 + b['cz'] * chh
        w, d = float(b.get('w', b['bw'] * cw)), float(b.get('d', b['bh'] * chh))
        kind = b['kind']
        rgb = prop_tone(kind, b['rgb'])
        rot = float(b.get('rot', hashf(room['n'], len(props), 7) * math.tau))
        cells = int(b.get('cells', 0))
        wall = None

        if kind in ('shelf', 'chest'):
            # a shelf or a chest stands against a wall, not out in the middle of
            # the floor where the painting happened to be busy
            half_dep = 0.21 if kind == 'shelf' else 0.32
            gaps = (wx - x0, x1 - wx, wz - z0, z1 - wz)
            side = int(np.argmin(gaps))
            door = DOOR_W / 2 + 1.2
            if side < 2:                                   # west or east wall
                wx = x0 + half_dep + 0.04 if side == 0 else x1 - half_dep - 0.04
                rot = math.pi / 2.0
                mid = (z0 + z1) / 2.0
                if abs(wz - mid) < door:
                    wz = mid + door * (1 if wz >= mid else -1)
            else:                                          # north or south wall
                wz = z0 + half_dep + 0.04 if side == 2 else z1 - half_dep - 0.04
                rot = 0.0
                mid = (x0 + x1) / 2.0
                if abs(wx - mid) < door:
                    wx = mid + door * (1 if wx >= mid else -1)
        elif kind in ('weaponrack', 'banner', 'chains'):
            # hung flat on the nearest wall, at the site's own place along it
            gaps = (wx - x0, x1 - wx, wz - z0, z1 - wz)
            side = int(np.argmin(gaps))
            e = ('W', 'E', 'N', 'S')[side]
            t = face_d[e]
            a = (wx if e in ('N', 'S') else wz) + S / 2.0
            if kind == 'weaponrack':
                depth = t + 0.08 + prop_box(kind, w, d)[1]
            elif kind == 'banner':
                depth = t + 0.13
            else:
                depth = t + 0.34
            wx, wz = wall_xz(e, a, depth)
            rot = wall_rot(e)
            wall = (e, a - S / 2.0, max(0.2, prop_box(kind, w, d)[0]))
        emit(kind, wx, wz, rot, w, d, rgb, level, cells, on_wall=wall)

    # ---- dressing for the walls and ceiling: cobwebs in the corners of every
    # room, and in the rooms the plates leave nearly bare, banners, chains, a
    # weapons rack and a stack of crates worked into the free wall bays and the
    # clear floor corners
    def spot_free(x, z, rad, gap=0.18):
        """Floor or wall point inside the room and clear of every prop placed."""
        if x < x0 + 0.05 or x > x1 - 0.05 or z < z0 + 0.05 or z > z1 - 0.05:
            return False
        return all((x - ox) ** 2 + (z - oz) ** 2 > (rad + orad + gap) ** 2 for ox, oz, orad in placed)

    def floor_ok(x, z, hx, hz, lvl=0):
        """A whole footprint on floor of one level (level paving by default)."""
        if x - hx < x0 + 0.05 or x + hx > x1 - 0.05 or z - hz < z0 + 0.05 or z + hz > z1 - 0.05:
            return False
        for dx in (-hx, 0.0, hx):
            for dz in (-hz, 0.0, hz):
                ix = min(nx - 1, max(0, int((x + dx - x0) / cw)))
                iz = min(nz - 1, max(0, int((z + dz - z0) / chh)))
                if int(levels[iz, ix]) != lvl:
                    return False
        return True

    def wall_slot(e, half, wd):
        """A free stretch of wall beside the torches: the along offset, or None."""
        t = face_d[e]
        for along in (2.6, -2.6, 7.0, -7.0, 4.0, -4.0, 8.4, -8.4, 1.7, -1.7):
            if abs(along) < DOOR_W / 2.0 + LANE_MARGIN + half - 1e-6:
                continue
            if abs(abs(along) - 5.4) < 0.75 + half:     # where the wall torches hang
                continue
            if any(ac['e'] == e and abs(along - ac['along']) < half + ac['half'] + 0.40 for ac in alcoves):
                continue
            if any(we == e and abs(along - wa) < half + wh + 0.30 for (we, wa, wh) in wall_used):
                continue
            x, z = wall_xz(e, S / 2.0 + along, t + wd)
            if not spot_free(x, z, max(0.45, half), 0.10):
                continue
            return along
        return None

    corners = [(x0, z0, 1, 1), (x1, z0, -1, 1), (x0, z1, 1, -1), (x1, z1, -1, -1)]
    webs = 0
    for k in sorted(range(4), key=lambda q: hashf(room['n'], q, 21)):
        if webs >= 2:
            break
        cx_, cz_, sx_, sz_ = corners[k]
        if not spot_free(cx_ + sx_ * 0.62, cz_ + sz_ * 0.62, 0.55, 0.0):
            continue
        emit('cobweb', cx_ + sx_ * 0.62, cz_ + sz_ * 0.62, 0.0, 1.24, 1.24,
             (0.56, 0.58, 0.62), 0, web_dir=(sx_, sz_))
        webs += 1

    # ---- themed decor: every room gets a few more things that fit its plate
    # theme, until it is dressed. Wall pieces hang in the free wall bays; floor
    # pieces go on clear level floor, out of the doorway lanes.
    def lane_clear(x, z, ahx, ahz):
        for e in EDGES:
            if not room['doorways'][e]['open']:
                continue
            if e == 'N':
                along_, ah_, depth_, dh_ = x, ahx, z + S / 2, ahz
            elif e == 'S':
                along_, ah_, depth_, dh_ = x, ahx, S / 2 - z, ahz
            elif e == 'W':
                along_, ah_, depth_, dh_ = z, ahz, x + S / 2, ahx
            else:
                along_, ah_, depth_, dh_ = z, ahz, S / 2 - x, ahx
            if depth_ - dh_ < reveal(room, e) + LANE_CLEAR and abs(along_) < DOOR_W / 2.0 + LANE_MARGIN + ah_:
                return False
        return True

    n_decor = max(0, min(26 - n_painted, max(10, 20 - n_painted)))
    plan = list(th.get('plan', ['chains', 'cratestack', 'banner', 'barrel', 'weaponrack']))
    wall_half = {'banner': 0.46, 'chains': 0.38, 'weaponrack': 0.74, 'shield': 0.36}
    wall_dep = {'banner': 0.13, 'chains': 0.34, 'weaponrack': 0.08 + 0.31, 'shield': 0.10}
    fsize = {'barrel': (0.50, 0.95), 'crate': (0.52, 0.80), 'cratestack': (0.80, 1.5), 'boulder': (0.55, 0.95),
             'chest': ((0.55, 0.36), 0.9), 'statue': (0.38, 0.70), 'anvil': ((0.46, 0.34), 0.70),
             'brazier': (0.40, 0.894), 'cauldron': ((0.38, 0.38), 0.8), 'urn': ((0.27, 0.27), 0.6),
             'sack': ((0.32, 0.32), 0.7), 'bucket': ((0.21, 0.21), 0.5), 'timbers': ((0.62, 0.42), 1.2),
             'cart': ((0.62, 0.40), 1.2), 'altar': ((0.78, 0.45), 1.5), 'candlestand': ((0.32, 0.20), 0.6),
             'mushroom': ((0.36, 0.36), 0.7), 'crystal': ((0.40, 0.40), 0.8), 'bones': ((0.38, 0.38), 0.7),
             'tree': ((0.60, 0.60), 1.4), 'ropecoil': ((0.31, 0.31), 0.6), 'trough': ((0.66, 0.32), 1.3),
             'table': ((1.10, 0.60), 1.4)}
    pi, guard, done = 0, 0, 0
    while done < n_decor and guard < len(plan) * 3:
        want = plan[pi % len(plan)]
        pi += 1
        guard += 1
        placed_ok = False
        if want in wall_half:
            half, wd = wall_half[want], wall_dep[want]
            for e in sorted(EDGES, key=lambda q: hashf(room['n'], ord(q), pi)):
                along = wall_slot(e, half, wd)
                if along is None:
                    continue
                x, z = wall_xz(e, S / 2.0 + along, face_d[e] + wd)
                if want == 'chains':
                    emit('chains', x, z, wall_rot(e), 0.8, 0.3, (0.03, 0.03, 0.03), 0,
                         on_wall=(e, along, half))
                elif want == 'shield':
                    emit('shield', x, z, wall_rot(e), 0.64, 0.1, (0.10, 0.065, 0.035), 0,
                         on_wall=(e, along, half))
                else:
                    wdt, dpt = (1.5, 0.5) if want == 'weaponrack' else (0.9, 0.25)
                    cl = CLOTH.get(room['n'], (0.22, 0.08, 0.06)) if want == 'banner' else (0.1, 0.06, 0.03)
                    emit(want, x, z, wall_rot(e), wdt, dpt, cl, 0, on_wall=(e, along, half))
                placed_ok = True
                break
        elif want in fsize:
            fh = fsize[want][0]
            w0 = d0 = fsize[want][1]
            hx, hz = (fh if isinstance(fh, tuple) else (fh, fh))
            best = None
            stepn = 16
            for iz in range(stepn):
                for ix in range(stepn):
                    x = x0 + (ix + 0.5) / stepn * (x1 - x0)
                    z = z0 + (iz + 0.5) / stepn * (z1 - z0)
                    if not floor_ok(x, z, hx + 0.04, hz + 0.04, 0):
                        continue
                    if not lane_clear(x, z, hx, hz):
                        continue
                    if not spot_free(x, z, max(hx, hz) + 0.06, 0.45):
                        continue
                    sc = -0.25 * abs(x - (x0 + x1) / 2.0) - 0.25 * abs(z - (z0 + z1) / 2.0) \
                         + 0.7 * hashf(room['n'], ix, iz, 77)
                    if best is None or sc > best[0]:
                        best = (sc, x, z)
            if best is not None:
                _, x, z = best
                rot = (hashf(room['n'], len(props), 7) - 0.5) * 1.1
                emit(want, x, z, rot, w0, d0, BASE_RGB.get(want, (0.1, 0.06, 0.03)), 0)
                placed_ok = True
        if placed_ok:
            done += 1

    # ---- alcove decor: one themed piece in each niche, against its back wall
    alc_hd = {'barrel': 0.50, 'crate': 0.52, 'cratestack': 0.66, 'boulder': 0.55,
              'chest': 0.33, 'statue': 0.34, 'anvil': 0.31, 'brazier': 0.40,
              'urn': 0.26, 'sack': 0.30, 'cauldron': 0.34}
    for ac in alcoves:
        e = ac['e']
        ad = ac['face'] - ac['back']
        kind = ac['kind']
        if kind not in alc_hd or 2.0 * alc_hd[kind] + 0.14 > ad:
            kind = 'barrel' if 2.0 * alc_hd['barrel'] + 0.14 <= ad else None
        if kind is None:
            continue
        dep = ac['back'] + alc_hd[kind] + 0.06
        x, z = wall_xz(e, ac['a'], dep)
        w0 = fsize[kind][1]
        emit(kind, x, z, wall_rot(e), w0, w0, BASE_RGB.get(kind, (0.1, 0.06, 0.03)), 0)

    PROP_Y = 0.0

    # ---- wall fittings: an iron torch on each pier, so the walls are a wall and
    # not a stack of blank blocks. The flame is emissive, so it reads at night.
    torches = 0
    torch_pos = []
    for e in EDGES:
        td = face_d[e]
        rot_w = 0.0 if e in ('N', 'S') else math.pi / 2
        for a in ((S / 2 - DOOR_W / 2) / 2.0, (S / 2 + DOOR_W / 2 + S) / 2.0):
            if a < 1.4 or a > S - 1.4:
                continue
            if any(ac['a0'] - 0.45 <= a <= ac['a1'] + 0.45 for ac in alc_by_e[e]):
                continue                              # no torch in an alcove mouth
            bx, _, bz = edge_world(e, a, td + 0.045, 0.0)
            add_box_at(mb, bx, bz, 0.26, 0.09, 1.5, 2.06, rot_w, iron)      # back plate
            px_, _, pz_ = edge_world(e, a, td + 0.17, 0.0)
            add_box_at(mb, px_, pz_, 0.07, 0.3, 1.86, 1.95, rot_w, iron)    # arm
            add_prism(mb, px_, pz_, [(1.9, 0.1), (2.02, 0.145)], 10, iron, rot_w)
            add_prism(mb, px_, pz_, [(2.0, 0.1), (2.2, 0.05), (2.33, 0.008)], 9, flame, rot_w)
            torch_pos.append([round(px_, 3), 2.16, round(pz_, 3)])
            torches += 1

    floor_ob = to_object('room_' + str(room['n']), mb, mats)

    return floor_ob, {
        'tris': sum(max(0, len(f) - 2) for f in mb.faces),
        'faces': len(mb.faces),
        'verts': len(mb.verts),
        'reveal': {e: round(reveal(room, e), 4) for e in EDGES},
        'face': {e: round(face_d[e], 4) for e in EDGES},
        'inset': {e: round(inset_d[e], 4) for e in EDGES},
        'alcoves': [{'e': ac['e'], 'a0': round(ac['a0'] - S / 2.0, 4), 'a1': round(ac['a1'] - S / 2.0, 4),
                     'back': round(ac['back'], 4), 'top': round(ac['top'], 4), 'kind': ac['kind']}
                    for ac in alcoves],
        'band': {e: round(depth_m(room, e), 4) for e in EDGES},
        'capped': [e for e in EDGES if depth_m(room, e) > CAP],
        'floor': {'x0': round(float(xs[0]), 4), 'x1': round(float(xs[-1]), 4),
                  'z0': round(float(zs[0]), 4), 'z1': round(float(zs[-1]), 4)},
        'cells': [nx, nz],
        'levels': {str(L): int((levels == L).sum()) for L in LEVELS},
        'props': props,
        'propKinds': {k: sum(1 for p in props if p['kind'] == k) for k in sorted({p['kind'] for p in props})},
        'torches': torches,
        'torchPos': torch_pos,
        'open': [e for e in EDGES if room['doorways'][e]['open']],
        'height': round(H, 3),
        'tint': [round(v, 3) for v in th.get('tint', (1.0, 0.80, 0.56))],
        'theme': th.get('name', ''),
        'piers': len(pier_list),
    }


# -------------------------------------------------------------------- export ---
def main():
    out_dir = os.path.join(PROJ, 'rooms')
    os.makedirs(out_dir, exist_ok=True)
    index = {'builtAt': int(time.time()), 'cap': round(CAP, 4), 'step': STEP, 'cell': CELL,
             'region': round(CELL * REGION, 3),
             'room': round(S, 4),
             'door': [round(DOOR_W, 4), DOOR_H], 'wallHeight': H,
             'lane': {'clear': LANE_CLEAR, 'margin': LANE_MARGIN}, 'rooms': {}}

    for room in MAN['rooms']:
        if ONLY and room['n'] not in ONLY:
            continue
        ob, facts = build_room(room, out_dir)
        # verify what was built: only the terrace faces (material 0) reach the
        # wall's inner face; the doorway slabs run out to the plate edge by design
        me = ob.data
        polys = [p for p in me.polygons if p.material_index == 0]
        vids = {v for p in polys for v in p.vertices}
        fx = [me.vertices[v].co.x for v in vids]
        fz = [me.vertices[v].co.z for v in vids]
        got = {'W': min(fx) + S / 2, 'E': S / 2 - max(fx), 'N': min(fz) + S / 2, 'S': S / 2 - max(fz)}
        for e in EDGES:
            want = reveal(room, e)
            if e in facts['open']:
                exp = want
            else:
                acs = [a for a in facts['alcoves'] if a['e'] == e]
                exp = min(a['back'] for a in acs) if acs else facts['face'][e]
            assert abs(got[e] - exp) < 1e-3, (room['n'], e, got[e], exp)

        out = os.path.join(out_dir, f"{room['n']}-room.glb")
        bpy.ops.object.select_all(action='DESELECT')
        for o in bpy.data.objects:
            o.select_set(True)
        bpy.context.view_layer.objects.active = bpy.data.objects[0]
        bpy.ops.export_scene.gltf(
            filepath=out,
            export_format='GLB',
            use_selection=True,
            export_apply=True,
            # the room is modelled Y-up already (height on Y, plan on X/Z), so the
            # exporter must not apply Blender's own Z-up -> Y-up swing on top of it
            export_yup=False,
            export_image_format='JPEG',
            export_jpeg_quality=92,
            export_normals=True,
            export_tangents=True,
            export_texcoords=True,
            export_materials='EXPORT',
            export_vertex_color='ACTIVE',
        )
        index['rooms'][str(room['n'])] = {
            'file': f"rooms/{room['n']}-room.glb",
            'tris': facts['tris'],
            'faces': facts['faces'],
            'verts': facts['verts'],
            'reveal': facts['reveal'],
            'face': facts['face'],
            'inset': facts['inset'],
            'alcoves': facts['alcoves'],
            'floorReach': {k: round(v, 4) for k, v in got.items()},
            'band': facts['band'],
            'capped': facts['capped'],
            'floor': facts['floor'],
            'cells': facts['cells'],
            'levels': facts['levels'],
            'props': facts['props'],
            'propKinds': facts['propKinds'],
            'torches': facts['torches'],
            'torchPos': facts['torchPos'],
            'open': facts['open'],
            'height': facts['height'],
            'tint': facts['tint'],
            'theme': facts['theme'],
            'piers': facts['piers'],
        }
        print(f"[room {room['n']:>2}] {facts['tris']:>6} tris  props {len(facts['props'])} "
              f"{facts['propKinds']}  torches {facts['torches']}  open {''.join(facts['open'])} "
              f"h {facts['height']} {facts['theme']} piers {facts['piers']}  inset "
              + ' '.join(f"{e}{facts['inset'][e]:.2f}" for e in EDGES)
              + f"  alcoves {len(facts['alcoves'])}  reveal "
              + ' '.join(f"{e}{facts['reveal'][e]:.2f}" for e in EDGES)
              + f"  band " + ' '.join(f"{e}{facts['band'][e]:.2f}" for e in EDGES)
              + f"  capped {''.join(facts['capped'])}  levels {facts['levels']}")

    with open(os.path.join(out_dir, 'index.json'), 'w', encoding='utf-8') as f:
        json.dump(index, f, indent=2)
        f.write('\n')
    print('wrote', os.path.join(out_dir, 'index.json'))


main()
