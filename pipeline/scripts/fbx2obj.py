"""Binary FBX (one Meshy mesh) -> OBJ with per-corner UVs, without Blender.
Blender's FBX importer (Python) needs > 6 GB for a 6M-face Meshy model; its OBJ importer (C++) needs a
fraction of that. Usage: python3 fbx2obj.py <in.fbx> <out.obj>
Optional 3rd arg: split into N parts (<out>_0.obj, …) along the longest axis.
Only what the bake needs: vertices, polygons, the first UV layer. Meshy's vertex data are metres, Z up: import the OBJ with forward Y, up Z (no conversion) to match
Blender's FBX import.
"""
import struct, sys, zlib
import numpy as np

def read(path):
    data = open(path, 'rb').read()
    assert data[:21] == b'Kaydara FBX Binary  \x00', 'not a binary FBX'
    ver = struct.unpack_from('<I', data, 23)[0]
    wide = ver >= 7500
    hdr = '<QQQ' if wide else '<III'
    hsz = struct.calcsize(hdr)

    def prop(o):
        t = data[o:o + 1]; o += 1
        if t in b'YCILFD':
            fmt = {b'Y': '<h', b'C': '<?', b'I': '<i', b'L': '<q', b'F': '<f', b'D': '<d'}[t]
            return struct.unpack_from(fmt, data, o)[0], o + struct.calcsize(fmt)
        if t in b'fdlibc':
            n, enc, clen = struct.unpack_from('<III', data, o); o += 12
            raw = data[o:o + clen]; o += clen
            if enc: raw = zlib.decompress(raw)
            dt = {b'f': '<f4', b'd': '<f8', b'l': '<i8', b'i': '<i4', b'b': '<i1', b'c': '<u1'}[t]
            return np.frombuffer(raw, dtype=dt, count=n), o
        if t in b'SR':
            n = struct.unpack_from('<I', data, o)[0]; o += 4
            return data[o:o + n], o + n
        raise ValueError(t)

    def node(o):
        end, nprop, plen = struct.unpack_from(hdr, data, o); o += hsz
        if end == 0: return None, o
        nl = data[o]; o += 1
        name = data[o:o + nl].decode(); o += nl
        props = []
        for _ in range(nprop):
            v, o = prop(o); props.append(v)
        kids = []
        while o < end - (25 if wide else 13) + 0:
            k, o2 = node(o)
            if k is None: o = o2; break
            kids.append(k); o = o2
        return (name, props, kids), end

    o = 27; top = []
    while o < len(data) - 160:
        n, o2 = node(o)
        if n is None: break
        top.append(n); o = o2
    return top

def find(nodes, name):
    for n in nodes:
        if n[0] == name: return n
    return None

def main(src, dst, parts=1):
    top = read(src)
    scale = 1.0
    gs = find(top, 'GlobalSettings')
    if gs:
        p70 = find(gs[2], 'Properties70')
        for p in (p70[2] if p70 else []):
            pass  # Meshy writes metres already (Blender's FBX import keeps them as they are)
    objs = find(top, 'Objects')
    geos = [n for n in objs[2] if n[0] == 'Geometry']
    geo = max(geos, key=lambda g: len(find(g[2], 'Vertices')[1][0]))
    V = find(geo[2], 'Vertices')[1][0].reshape(-1, 3) * scale
    P = find(geo[2], 'PolygonVertexIndex')[1][0].astype(np.int64)
    uvl = find(geo[2], 'LayerElementUV')
    UV = find(uvl[2], 'UV')[1][0].reshape(-1, 2)
    mapping = find(uvl[2], 'MappingInformationType')[1][0]
    ref = find(uvl[2], 'ReferenceInformationType')[1][0]
    uvi = find(uvl[2], 'UVIndex')
    ends = P < 0
    vidx = np.where(ends, -P - 1, P)
    if mapping == b'ByPolygonVertex':
        cidx = uvi[1][0].astype(np.int64) if (ref == b'IndexToDirect' and uvi) else np.arange(len(P))
    else:  # ByVertice / ByControlPoint
        cidx = vidx if not (ref == b'IndexToDirect' and uvi) else uvi[1][0].astype(np.int64)[vidx]
    starts = np.r_[0, np.nonzero(ends)[0][:-1] + 1]
    counts = np.nonzero(ends)[0] - starts + 1
    print(f'{len(V)} verts, {len(starts)} polygons, {len(UV)} uvs, scale {scale}', flush=True)
    if parts > 1:
        # split by polygon centre along the longest axis, so each part fits in memory on its own
        c = V[vidx[starts]]
        ax = int(np.argmax(V.max(0) - V.min(0)))
        cuts = np.quantile(c[:, ax], np.linspace(0, 1, parts + 1)[1:-1])
        part = np.searchsorted(cuts, c[:, ax])
        for k in range(parts):
            sel = np.nonzero(part == k)[0]
            corner = np.concatenate([np.arange(starts[i], starts[i] + counts[i]) for i in sel]) if not np.all(counts == 3) else (starts[sel][:, None] + np.arange(3)).ravel()
            used_v, inv_v = np.unique(vidx[corner], return_inverse=True)
            used_t, inv_t = np.unique(cidx[corner], return_inverse=True)
            out = dst.replace('.obj', f'_{k}.obj')
            write(out, V[used_v], UV[used_t], inv_v, inv_t, counts[sel])
            print(f'part {k}: {len(sel)} polygons -> {out}', flush=True)
        return
    write(dst, V, UV, vidx, cidx, counts)

def write(dst, V, UV, vidx, cidx, counts):
    starts = np.r_[0, np.cumsum(counts)[:-1]]
    with open(dst, 'w') as f:
        np.savetxt(f, V, fmt='v %.6f %.6f %.6f')
        np.savetxt(f, UV, fmt='vt %.6f %.6f')
        a = vidx + 1; b = cidx + 1
        if np.all(counts == 3):
            tri = np.stack([a, b], 1).reshape(-1, 6)
            np.savetxt(f, tri, fmt='f %d/%d %d/%d %d/%d')
        else:
            for s, c in zip(starts, counts):
                f.write('f ' + ' '.join(f'{a[s + k]}/{b[s + k]}' for k in range(c)) + '\n')

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 1)
