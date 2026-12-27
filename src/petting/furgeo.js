// Fur surface builder: from a hollow CAD shell mesh, keep the outside faces, weld them, cut long edges until the
// surface is evenly dense, and give every vertex a smooth normal. The result carries the per-vertex fur state.
import { OUTER_MASK } from './data/outer_mask.js';

function decodeMask(b64, tris) {
  const bin = atob(b64), bits = new Uint8Array(tris);
  for (let t = 0; t < tris; t++) bits[t] = (bin.charCodeAt(t >> 3) >> (t & 7)) & 1;
  return bits;
}

export function outerMask(mesh, nodeName, zone) {
  const geo = mesh.geometry, tris = geo.index.count / 3;
  const baked = OUTER_MASK[`${nodeName}/${zone}`];
  if (baked && baked.tris === tris) return decodeMask(baked.mask, tris);
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, I = geo.index.array;
  let cx = 0, cy = 0, cz = 0; const nv = P.length / 3;
  for (let v = 0; v < nv; v++) { cx += P[3 * v]; cy += P[3 * v + 1]; cz += P[3 * v + 2]; }
  cx /= nv; cy /= nv; cz /= nv;
  const bits = new Uint8Array(tris);
  for (let t = 0; t < tris; t++) {
    let d = 0;
    for (let e = 0; e < 3; e++) { const v = I[3 * t + e]; d += (P[3 * v] - cx) * N[3 * v] + (P[3 * v + 1] - cy) * N[3 * v + 1] + (P[3 * v + 2] - cz) * N[3 * v + 2]; }
    bits[t] = d > 0 ? 1 : 0;
  }
  return bits;
}

// Splits a mesh's index into [outside faces] and [the rest] (the rest stays on the rigid plastic mesh).
export function splitOuter(mesh, mask) {
  const I = mesh.geometry.index.array, outer = [], rest = [];
  for (let t = 0; t < mask.length; t++) (mask[t] ? outer : rest).push(I[3 * t], I[3 * t + 1], I[3 * t + 2]);
  return { outer, rest };
}

/**
 * @param P Float32Array positions, N normals of the source mesh; tri: flat index list of the faces to keep
 * @param maxEdge metres: no edge longer than this after cutting
 * @returns { position, normal, index, count, boundary (Uint8 per vertex) }
 */
export function buildFurSurface(P, N, tri, maxEdge = 0.003) {
  // 1. weld by position
  const key = new Map(); const pos = [], nrm = [], map = new Int32Array(P.length / 3).fill(-1);
  const idx = [];
  for (let i = 0; i < tri.length; i++) {
    const v = tri[i];
    if (map[v] < 0) {
      const k = `${Math.round(P[3 * v] * 2e5)},${Math.round(P[3 * v + 1] * 2e5)},${Math.round(P[3 * v + 2] * 2e5)}`;
      let w = key.get(k);
      if (w === undefined) { w = pos.length / 3; key.set(k, w); pos.push(P[3 * v], P[3 * v + 1], P[3 * v + 2]); nrm.push(0, 0, 0); }
      map[v] = w;
    }
    idx.push(map[v]);
  }
  // face orientation reference: the source vertex normals (they point out of the plastic)
  let tris = [];
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    if (a === b || b === c || a === c) continue;
    tris.push(a, b, c);
  }
  // 2. cut long edges, conforming (shared midpoints), until every edge is short enough
  const L2 = maxEdge * maxEdge;
  const len2 = (a, b) => { const x = pos[3 * a] - pos[3 * b], y = pos[3 * a + 1] - pos[3 * b + 1], z = pos[3 * a + 2] - pos[3 * b + 2]; return x * x + y * y + z * z; };
  for (let pass = 0; pass < 12; pass++) {
    const mid = new Map(); let cut = 0;
    const midpoint = (a, b) => {
      if (len2(a, b) <= L2) return -1;
      const k = a < b ? a * 4194304 + b : b * 4194304 + a;
      let m = mid.get(k);
      if (m === undefined) {
        m = pos.length / 3; mid.set(k, m);
        pos.push((pos[3 * a] + pos[3 * b]) / 2, (pos[3 * a + 1] + pos[3 * b + 1]) / 2, (pos[3 * a + 2] + pos[3 * b + 2]) / 2);
        nrm.push(0, 0, 0); cut++;
      }
      return m;
    };
    const next = [];
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t], b = tris[t + 1], c = tris[t + 2];
      const ab = midpoint(a, b), bc = midpoint(b, c), ca = midpoint(c, a);
      const n = (ab >= 0) + (bc >= 0) + (ca >= 0);
      if (n === 0) next.push(a, b, c);
      else if (n === 3) next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
      else if (n === 1) {
        if (ab >= 0) next.push(a, ab, c, ab, b, c);
        else if (bc >= 0) next.push(a, b, bc, a, bc, c);
        else next.push(a, b, ca, ca, b, c);
      } else {
        // two cut edges: one corner triangle and a quad, split along its shorter diagonal
        let p, q, r, m1, m2;            // p = the corner between the two cut edges
        if (ab < 0) { p = c; q = a; r = b; m1 = ca; m2 = bc; }        // cut: ca (p-q) and bc (r-p)
        else if (bc < 0) { p = a; q = b; r = c; m1 = ab; m2 = ca; }   // cut: ab (p-q) and ca (r-p)
        else { p = b; q = c; r = a; m1 = bc; m2 = ab; }               // cut: bc (p-q) and ab (r-p)
        next.push(p, m1, m2);
        if (len2(m1, r) < len2(q, m2)) next.push(m1, q, r, m1, r, m2);
        else next.push(m1, q, m2, q, r, m2);
      }
    }
    tris = next;
    if (!cut) break;
  }
  // 3. smooth normals: area-weighted, oriented like the source, then two rounds of neighbour averaging
  const nv = pos.length / 3, normal = new Float32Array(nv * 3);
  // source orientation per welded vertex
  const ref = new Float32Array(nv * 3);
  for (let v = 0; v < map.length; v++) if (map[v] >= 0) { const w = map[v]; ref[3 * w] += N[3 * v]; ref[3 * w + 1] += N[3 * v + 1]; ref[3 * w + 2] += N[3 * v + 2]; }
  const fn = new Float32Array(tris.length);
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t], b = tris[t + 1], c = tris[t + 2];
    const ux = pos[3 * b] - pos[3 * a], uy = pos[3 * b + 1] - pos[3 * a + 1], uz = pos[3 * b + 2] - pos[3 * a + 2];
    const vx = pos[3 * c] - pos[3 * a], vy = pos[3 * c + 1] - pos[3 * a + 1], vz = pos[3 * c + 2] - pos[3 * a + 2];
    fn[t] = uy * vz - uz * vy; fn[t + 1] = uz * vx - ux * vz; fn[t + 2] = ux * vy - uy * vx;
    for (const v of [a, b, c]) { normal[3 * v] += fn[t]; normal[3 * v + 1] += fn[t + 1]; normal[3 * v + 2] += fn[t + 2]; }
  }
  const normalize = (arr) => { for (let v = 0; v < nv; v++) { const l = Math.hypot(arr[3 * v], arr[3 * v + 1], arr[3 * v + 2]) || 1; arr[3 * v] /= l; arr[3 * v + 1] /= l; arr[3 * v + 2] /= l; } };
  normalize(normal);
  // neighbour lists (CSR) for smoothing and for the simulation
  const deg = new Uint32Array(nv + 1);
  const edges = new Set(); const edgeCount = new Map();
  for (let t = 0; t < tris.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = tris[t + e], b = tris[t + (e + 1) % 3], k = a < b ? a * 4194304 + b : b * 4194304 + a;
    edgeCount.set(k, (edgeCount.get(k) || 0) + 1);
    if (!edges.has(k)) { edges.add(k); deg[a + 1]++; deg[b + 1]++; }
  }
  for (let v = 0; v < nv; v++) deg[v + 1] += deg[v];
  const nbr = new Uint32Array(deg[nv]), fill = deg.slice(0, nv);
  for (const k of edges) { const a = Math.floor(k / 4194304), b = k % 4194304; nbr[fill[a]++] = b; nbr[fill[b]++] = a; }
  const boundary = new Uint8Array(nv);
  for (const [k, n] of edgeCount) if (n === 1) { boundary[Math.floor(k / 4194304)] = 1; boundary[k % 4194304] = 1; }
  for (let round = 0; round < 2; round++) {
    const sm = new Float32Array(nv * 3);
    for (let v = 0; v < nv; v++) {
      let x = normal[3 * v] * 2, y = normal[3 * v + 1] * 2, z = normal[3 * v + 2] * 2;
      for (let j = deg[v]; j < deg[v + 1]; j++) { const o = nbr[j]; x += normal[3 * o]; y += normal[3 * o + 1]; z += normal[3 * o + 2]; }
      sm[3 * v] = x; sm[3 * v + 1] = y; sm[3 * v + 2] = z;
    }
    normalize(sm); normal.set(sm);
  }
  // orientation check against the source normals (welded vertices only; new midpoints inherit from the faces)
  let flip = 0, seen = 0;
  for (let v = 0; v < nv; v++) { const d = ref[3 * v] * normal[3 * v] + ref[3 * v + 1] * normal[3 * v + 1] + ref[3 * v + 2] * normal[3 * v + 2]; if (d !== 0) { seen++; if (d < 0) flip++; } }
  if (flip > seen / 2) { for (let i = 0; i < normal.length; i++) normal[i] = -normal[i]; for (let t = 0; t < tris.length; t += 3) { const s = tris[t + 1]; tris[t + 1] = tris[t + 2]; tris[t + 2] = s; } }
  return {
    position: new Float32Array(pos), normal, index: nv > 65535 ? new Uint32Array(tris) : new Uint16Array(tris),
    count: nv, boundary, nbrStart: deg, nbr,
  };
}

export class VertexGrid {
  constructor(position, cell = 0.005) {
    this.p = position; this.cell = cell; const n = position.length / 3;
    let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let v = 0; v < n; v++) for (let k = 0; k < 3; k++) { const x = position[3 * v + k]; if (x < min[k]) min[k] = x; if (x > max[k]) max[k] = x; }
    this.min = min; this.max = max;
    this.dim = [0, 1, 2].map(k => Math.max(1, Math.floor((max[k] - min[k]) / cell) + 1));
    const cells = this.dim[0] * this.dim[1] * this.dim[2];
    const count = new Uint32Array(cells + 1), cellOf = new Uint32Array(n);
    for (let v = 0; v < n; v++) { const c = this.cellIndex(position[3 * v], position[3 * v + 1], position[3 * v + 2]); cellOf[v] = c; count[c + 1]++; }
    for (let c = 0; c < cells; c++) count[c + 1] += count[c];
    this.start = count; this.items = new Uint32Array(n); const fill = count.slice(0, cells);
    for (let v = 0; v < n; v++) this.items[fill[cellOf[v]]++] = v;
  }
  cellIndex(x, y, z) {
    const d = this.dim, c = this.cell, m = this.min;
    const i = Math.min(d[0] - 1, Math.max(0, Math.floor((x - m[0]) / c)));
    const j = Math.min(d[1] - 1, Math.max(0, Math.floor((y - m[1]) / c)));
    const k = Math.min(d[2] - 1, Math.max(0, Math.floor((z - m[2]) / c)));
    return i + d[0] * (j + d[1] * k);
  }
  // calls fn(vertexIndex, squaredDistance) for every vertex within r of (x, y, z)
  query(x, y, z, r, fn) {
    const d = this.dim, c = this.cell, m = this.min, p = this.p, r2 = r * r;
    const i0 = Math.max(0, Math.floor((x - r - m[0]) / c)), i1 = Math.min(d[0] - 1, Math.floor((x + r - m[0]) / c));
    const j0 = Math.max(0, Math.floor((y - r - m[1]) / c)), j1 = Math.min(d[1] - 1, Math.floor((y + r - m[1]) / c));
    const k0 = Math.max(0, Math.floor((z - r - m[2]) / c)), k1 = Math.min(d[2] - 1, Math.floor((z + r - m[2]) / c));
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const cell = i + d[0] * (j + d[1] * k);
      for (let s = this.start[cell]; s < this.start[cell + 1]; s++) {
        const v = this.items[s], dx = p[3 * v] - x, dy = p[3 * v + 1] - y, dz = p[3 * v + 2] - z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 <= r2) fn(v, d2);
      }
    }
  }
  nearest(x, y, z, r) {
    let best = -1, bd = Infinity;
    this.query(x, y, z, r, (v, d2) => { if (d2 < bd) { bd = d2; best = v; } });
    return best;
  }
}
