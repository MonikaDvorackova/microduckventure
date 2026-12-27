// The coat: shell fur on the outside of the duck's shells, with a comb field the hand writes into.
// Mechanisms copied from the cat study (NOTES.md): the fur keeps the trace of the hand (comb vector per vertex),
// lays flat with the grain and stands against it, is pressed flat under a pad and springs back (6.8 Hz, damping
// 0.71), and heals over seconds, faster at the end.
import * as THREE from 'three';
import { outerMask, splitOuter, buildFurSurface, VertexGrid } from './furgeo.js';

export const MAX_CONTACTS = 4;

const VERT = /* glsl */`
attribute vec4 aFur;        // xyz: comb vector in local space (lean of the strands), w: compression (1 = flat)
attribute vec3 aGrain;      // rest lean
attribute float aShell;     // instanced, 0 root .. 1 tip
uniform float uLength, uSpread;
uniform vec4 uContact[${MAX_CONTACTS}];   // local position, radius
uniform vec4 uPush[${MAX_CONTACTS}];      // local drag vector, depth
uniform vec3 uSway;                       // local inertia lean
uniform mat3 uNormalWorld;
varying vec3 vRoot, vWorld, vN, vT3;
varying float vT, vDent, vLift;
void main() {
  vec3 p = position, n = normal;
  float dent = 0.0;
  for (int i = 0; i < ${MAX_CONTACTS}; i++) {
    float r = uContact[i].w;
    if (r > 0.0) {
      vec3 d = p - uContact[i].xyz;
      float w = exp(-dot(d, d) / (r * r));
      p += uPush[i].xyz * w - n * (uPush[i].w * w);
      dent += w * step(0.00001, uPush[i].w);
    }
  }
  float t = aShell;
  float press = clamp(aFur.w, -0.35, 1.0);
  float h = uLength * (1.0 - 0.82 * press);
  vec3 comb = aFur.xyz + uSway * (0.3 + 0.7 * t);
  float bend = min(length(comb), 1.4);
  // a strand leaves the skin along the normal and bends towards its comb vector
  vec3 dir = normalize(n * (1.0 - 0.42 * bend * t) + comb * (0.30 + 0.70 * t));
  vec3 tip = normalize(n * (1.0 - 0.42 * bend) + comb);
  p += dir * (h * t);
  vRoot = position; vT = t; vDent = dent; vLift = bend;
  vec4 w4 = modelMatrix * vec4(p, 1.0);
  vWorld = w4.xyz;
  vN = normalize(uNormalWorld * n);
  vT3 = normalize(uNormalWorld * mix(dir, tip, 0.5));
  gl_Position = projectionMatrix * viewMatrix * w4;
}`;

const FRAG = /* glsl */`
precision highp float;
uniform float uDensity, uThick, uGloss, uSheen, uRootDark, uTime;
uniform vec3 uCoat, uCoatTip;
uniform vec3 uSunDir, uSunCol, uSkyCol, uGroundCol;
uniform float uDebug;
varying vec3 vRoot, vWorld, vN, vT3;
varying float vT, vDent, vLift;
float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
void main() {
  float t = vT, sid = 0.5, cover = 1.0;
  if (t > 0.0005) {
    cover = 0.0;
    for (int k = 0; k < 2; k++) {
      vec3 q = vRoot * uDensity + float(k) * vec3(0.5, 0.37, 0.71);
      vec3 cell = floor(q), f = fract(q) - 0.5;
      float h1 = hash13(cell + float(k) * 17.0);
      vec3 j = (vec3(hash13(cell + 1.3), hash13(cell + 7.1), hash13(cell + 4.7)) - 0.5) * 0.42;
      float r = length(f - j);
      float len = 0.50 + 0.50 * h1;                    // strands are not all the same length
      float R = uThick * (1.0 - 0.80 * smoothstep(0.0, len, t));
      if (t <= len && r < R) { cover = 1.0; sid = h1; }
    }
    if (cover < 0.5) discard;
  }
  vec3 N = normalize(vN), T = normalize(vT3), V = normalize(cameraPosition - vWorld), L = normalize(uSunDir);
  float occ = mix(uRootDark, 1.0, pow(t, 0.75));                       // strands shade each other near the skin
  occ *= 1.0 - 0.30 * clamp(vDent, 0.0, 1.0) * (1.0 - t * 0.5);        // the pad darkens its dent
  vec3 albedo = mix(uCoat, uCoatTip, t * t) * (0.86 + 0.28 * sid);
  float NdL = dot(N, L), wrap = clamp((NdL + 0.55) / 1.55, 0.0, 1.0);
  float TdL = dot(T, L), TdV = dot(T, V);
  float sTL = sqrt(max(0.0, 1.0 - TdL * TdL)), sTV = sqrt(max(0.0, 1.0 - TdV * TdV));
  // nap: looking down the strands you see their dark roots, across them you see their lit flanks (velvet)
  float nap = mix(0.70, 1.10, smoothstep(0.05, 0.95, sTV));
  float spec = pow(clamp(sTL * sTV - TdL * TdV, 0.0, 1.0), uGloss) * smoothstep(-0.2, 0.3, NdL);
  float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
  vec3 hemi = mix(uGroundCol, uSkyCol, 0.5 + 0.5 * N.y);
  vec3 col = albedo * hemi * occ
           + albedo * uSunCol * wrap * (0.55 + 0.45 * sTL) * occ * nap
           + uSunCol * spec * uSheen * t * (0.5 + 0.5 * sid)
           + albedo * uSkyCol * rim * 0.55 * t;
  if (uDebug > 0.5) col = vec3(vLift, 0.5 + 0.5 * T.xy);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const COAT_KINDS = {
  //            length m (at slider 0..1)   density cells/m  thick  gloss sheen rootDark heal s  rest lean
  plush:   { len: [0.0025, 0.011], density: 1250, thick: 0.46, gloss: 14, sheen: 0.10, rootDark: 0.34, heal: 5.5, lean: 0.38 },
  feather: { len: [0.004, 0.016], density: 780, thick: 0.50, gloss: 34, sheen: 0.30, rootDark: 0.42, heal: 2.2, lean: 0.75 },
};

export class FurCoat {
  /**
   * @param duck the duck object ({ root, meshes })
   * @param opts { shells, maxEdge, lightUniforms, nodeOf(mesh) -> node name }
   */
  constructor(duck, opts = {}) {
    this.duck = duck;
    this.shells = opts.shells || 20;
    this.surfaces = [];
    this.kind = 'plush'; this.length = 0.5; this.fluff = 0.5;
    this.time = 0;
    const light = opts.lightUniforms || {
      uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.45).normalize() }, uSunCol: { value: new THREE.Color(1, 0.96, 0.9) },
      uSkyCol: { value: new THREE.Color(0.5, 0.55, 0.62) }, uGroundCol: { value: new THREE.Color(0.25, 0.22, 0.2) },
    };
    this.shared = {
      uLength: { value: 0.006 }, uSpread: { value: 0.5 }, uDensity: { value: 1250 }, uThick: { value: 0.46 },
      uGloss: { value: 14 }, uSheen: { value: 0.1 }, uRootDark: { value: 0.34 }, uTime: { value: 0 },
      uCoat: { value: new THREE.Color('#f2c230') }, uCoatTip: { value: new THREE.Color('#ffe27a') },
      uDebug: { value: 0 },
      uSunDir: light.uSunDir, uSunCol: light.uSunCol, uSkyCol: light.uSkyCol, uGroundCol: light.uGroundCol,
    };
    for (const mesh of duck.meshes) {
      if (mesh.userData.zone !== 'shell') continue;
      const node = opts.nodeOf ? opts.nodeOf(mesh) : (mesh.userData.node || mesh.parent.name);
      this.surfaces.push(this._buildSurface(mesh, node, opts.maxEdge || 0.003));
    }
    this.setCoat({ kind: 'plush', length: 0.5, fluff: 0.5, color: '#f2c230' });
  }

  _buildSurface(mesh, node, maxEdge) {
    const src = mesh.geometry, mask = outerMask(mesh, node, 'shell');
    const { outer, rest } = splitOuter(mesh, mask);
    const surf = buildFurSurface(src.attributes.position.array, src.attributes.normal.array, outer, maxEdge);
    const n = surf.count;
    // the plastic mesh keeps only its inside and rim faces while the coat is on
    const plastic = src.clone(); plastic.setIndex(rest);
    // rest grain: towards the tail and down, in the tangent plane. Node frames differ, so the grain is defined in
    // the duck's frame and brought into this mesh's frame once.
    mesh.updateWorldMatrix(true, false); this.duck.root.updateWorldMatrix(true, false);
    const toLocal = new THREE.Matrix4().copy(mesh.matrixWorld).invert().multiply(this.duck.root.matrixWorld);
    const g = new THREE.Vector3(0, -0.55, -0.85).transformDirection(toLocal);   // duck frame: y up, z forward
    const grain = new Float32Array(n * 3);
    for (let v = 0; v < n; v++) {
      const nx = surf.normal[3 * v], ny = surf.normal[3 * v + 1], nz = surf.normal[3 * v + 2];
      const d = g.x * nx + g.y * ny + g.z * nz;
      let x = g.x - d * nx, y = g.y - d * ny, z = g.z - d * nz; const l = Math.hypot(x, y, z);
      if (l > 0.05) { x /= l; y /= l; z /= l; } else { x = y = z = 0; }
      // a little disorder so the coat is not a perfect field
      const s = 0.82 + 0.36 * Math.abs(Math.sin(431.7 * surf.position[3 * v] + 77.1 * surf.position[3 * v + 1] + 613.3 * surf.position[3 * v + 2]));
      grain[3 * v] = x * s; grain[3 * v + 1] = y * s; grain[3 * v + 2] = z * s;
    }
    const fur = new Float32Array(n * 4);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(surf.position, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(surf.normal, 3));
    geo.setAttribute('aGrain', new THREE.BufferAttribute(grain, 3));
    const furAttr = new THREE.BufferAttribute(fur, 4); furAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aFur', furAttr);
    geo.setIndex(new THREE.BufferAttribute(surf.index, 1));
    const shell = new Float32Array(this.shells);
    for (let i = 0; i < this.shells; i++) shell[i] = 1 - i / (this.shells - 1);   // tips first: early depth rejection
    geo.setAttribute('aShell', new THREE.InstancedBufferAttribute(shell, 1));
    geo.instanceCount = this.shells;
    geo.boundingSphere = src.boundingSphere ? src.boundingSphere.clone() : null;
    if (!geo.boundingSphere) { src.computeBoundingSphere(); geo.boundingSphere = src.boundingSphere.clone(); }
    geo.boundingSphere.radius += 0.03;
    const uniforms = {
      ...this.shared,
      uContact: { value: Array.from({ length: MAX_CONTACTS }, () => new THREE.Vector4()) },
      uPush: { value: Array.from({ length: MAX_CONTACTS }, () => new THREE.Vector4()) },
      uSway: { value: new THREE.Vector3() }, uNormalWorld: { value: new THREE.Matrix3() },
    };
    const material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, side: THREE.FrontSide });
    const furMesh = new THREE.Mesh(geo, material);
    furMesh.name = `fur_${node}`; furMesh.frustumCulled = false;
    furMesh.position.copy(mesh.position); furMesh.quaternion.copy(mesh.quaternion); furMesh.scale.copy(mesh.scale);
    furMesh.onBeforeRender = () => { uniforms.uNormalWorld.value.getNormalMatrix(furMesh.matrixWorld); };
    mesh.parent.add(furMesh);
    return {
      node, mesh, furMesh, plastic, original: src, surf, n, grain, fur, furAttr, uniforms,
      grid: new VertexGrid(surf.position, 0.005),
      press: new Float32Array(n), pressV: new Float32Array(n), target: new Float32Array(n),
      active: new Uint8Array(n), list: [], recovery: (() => { const r = new Float32Array(n); for (let v = 0; v < n; v++) r[v] = 1 + 0.25 * Math.sin(97.3 * surf.position[3 * v] + 311.7 * surf.position[3 * v + 2]); return r; })(),
      inv: new THREE.Matrix4(), sway: new THREE.Vector3(), swayV: new THREE.Vector3(), lastPos: null, lastVel: new THREE.Vector3(),
      dirty: true, visible: true,
    };
  }

  get vertexCount() { return this.surfaces.reduce((s, x) => s + x.n, 0); }
  get triangleCount() { return this.surfaces.reduce((s, x) => s + x.surf.index.length / 3, 0); }

  setShells(count) {
    count = Math.max(4, Math.min(this.shells, Math.round(count)));
    for (const s of this.surfaces) {
      const a = s.furMesh.geometry.attributes.aShell;
      for (let i = 0; i < count; i++) a.array[i] = 1 - i / (count - 1);
      a.needsUpdate = true; s.furMesh.geometry.instanceCount = count;
    }
    this.activeShells = count;
  }

  setCoat({ kind = this.kind, length = this.length, fluff = this.fluff, color } = {}) {
    const on = kind !== 'none';
    const k = COAT_KINDS[kind] || COAT_KINDS.plush;
    this.kind = kind; this.length = length; this.fluff = fluff; this.params = k;
    const u = this.shared;
    u.uLength.value = k.len[0] + (k.len[1] - k.len[0]) * length;
    u.uDensity.value = k.density * (1.15 - 0.3 * fluff);
    u.uThick.value = k.thick * (0.85 + 0.3 * fluff);
    u.uGloss.value = k.gloss; u.uSheen.value = k.sheen; u.uRootDark.value = k.rootDark;
    if (color) {
      const c = new THREE.Color(color); u.uCoat.value.copy(c);
      const hsl = {}; c.getHSL(hsl); u.uCoatTip.value.setHSL(hsl.h, hsl.s * 0.85, Math.min(0.96, hsl.l * 1.18 + 0.06));
    }
    const restLean = k.lean * (1.1 - 0.5 * fluff);
    for (const s of this.surfaces) {
      s.furMesh.visible = on;
      s.mesh.geometry = on ? s.plastic : s.original;
      if (s.restLean !== restLean) {
        s.restLean = restLean;
        for (let v = 0; v < s.n; v++) if (!s.active[v]) { s.fur[4 * v] = s.grain[3 * v] * restLean; s.fur[4 * v + 1] = s.grain[3 * v + 1] * restLean; s.fur[4 * v + 2] = s.grain[3 * v + 2] * restLean; }
        s.dirty = true;
      }
    }
    this.on = on;
  }

  /** Fluff everything up (the duck shakes itself): every strand stands, then settles. */
  ruffle(amount = 1) {
    for (const s of this.surfaces) {
      for (let v = 0; v < s.n; v++) {
        const j = 0.5 - Math.abs(Math.sin(v * 12.9898)) ;
        s.fur[4 * v] += (s.surf.normal[3 * v + 1] * j - s.fur[4 * v]) * 0.6 * amount;
        s.fur[4 * v + 1] += (-s.surf.normal[3 * v] * j - s.fur[4 * v + 1]) * 0.6 * amount;
        s.fur[4 * v + 2] *= 1 - 0.6 * amount;
        s.pressV[v] -= 9 * amount;
        if (!s.active[v]) { s.active[v] = 1; s.list.push(v); }
      }
      s.dirty = true;
    }
  }

  /**
   * @param contacts [{ pos: Vector3 world, travel: Vector3 world (movement since last frame), radius m, pressure 0..1,
   *                    depth m, drag: Vector3 world (skin shear) }]
   */
  update(dt, contacts) {
    if (!this.on) return;
    this.time += dt; this.shared.uTime.value = this.time;
    const k = this.params, tmp = FurCoat._v || (FurCoat._v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]);
    // compression spring, exact step (damped 0.71 at 43 rad/s, as the cat's short coat)
    const phase = dt * 43, damping = 0.71, freq = Math.sqrt(1 - damping * damping);
    const decay = Math.exp(-damping * phase), cs = decay * Math.cos(phase * freq), sn = decay * Math.sin(phase * freq) / freq;
    const pressIn = -Math.expm1(-dt / 0.032);
    for (const s of this.surfaces) {
      s.furMesh.updateWorldMatrix(true, false);
      s.inv.copy(s.furMesh.matrixWorld).invert();
      const scale = Math.cbrt(Math.abs(s.inv.determinant()));    // world -> local length factor
      const { fur, grain, grid, press, pressV, target, active, list } = s;
      const N = s.surf.normal;
      // inertia: the coat lags when its body part moves (a spring on the part's own acceleration)
      const wp = tmp[2].setFromMatrixPosition(s.furMesh.matrixWorld).add(tmp[1].set(0, 0, 0.04).transformDirection(s.furMesh.matrixWorld).multiplyScalar(0.04));
      if (s.lastPos) {
        const vel = tmp[0].copy(wp).sub(s.lastPos).divideScalar(Math.max(dt, 1e-4));
        const acc = tmp[1].copy(vel).sub(s.lastVel).divideScalar(Math.max(dt, 1e-4)); s.lastVel.copy(vel);
        acc.clampLength(0, 30).transformDirection(s.inv).multiplyScalar(-0.0045 * Math.min(1, acc.length() / 1));   // local
        const w = 2 * Math.PI * 3.1, z = 0.32, steps = Math.max(1, Math.ceil(dt * 240)), h = dt / steps;
        for (let i = 0; i < steps; i++) {
          s.swayV.x += (w * w * (acc.x * 30 - s.sway.x) - 2 * w * z * s.swayV.x) * h; s.sway.x += s.swayV.x * h;
          s.swayV.y += (w * w * (acc.y * 30 - s.sway.y) - 2 * w * z * s.swayV.y) * h; s.sway.y += s.swayV.y * h;
          s.swayV.z += (w * w * (acc.z * 30 - s.sway.z) - 2 * w * z * s.swayV.z) * h; s.sway.z += s.swayV.z * h;
        }
        s.sway.clampLength(0, 0.9);
        s.uniforms.uSway.value.copy(s.sway);
      } else s.lastPos = new THREE.Vector3();
      s.lastPos.copy(wp);

      const uC = s.uniforms.uContact.value, uP = s.uniforms.uPush.value;
      for (let i = 0; i < MAX_CONTACTS; i++) { uC[i].set(0, 0, 0, 0); uP[i].set(0, 0, 0, 0); }
      let ci = 0;
      for (const c of contacts) {
        if (ci >= MAX_CONTACTS) break;
        const p = tmp[0].copy(c.pos).applyMatrix4(s.inv), r = c.radius * scale;
        // quick reject: outside this surface's box
        if (p.x < grid.min[0] - 3 * r || p.x > grid.max[0] + 3 * r || p.y < grid.min[1] - 3 * r || p.y > grid.max[1] + 3 * r || p.z < grid.min[2] - 3 * r || p.z > grid.max[2] + 3 * r) continue;
        const drag = tmp[1].copy(c.drag || tmp[1].set(0, 0, 0)).transformDirection(s.inv).multiplyScalar((c.drag ? c.drag.length() : 0) * scale);
        uC[ci].set(p.x, p.y, p.z, r * (c.dentRadius || 1.6));
        uP[ci].set(drag.x, drag.y, drag.z, (c.depth || 0) * scale);
        ci++;
        const tr = tmp[1].copy(c.travel).transformDirection(s.inv); const travel = c.travel.length() * scale;
        const tx = tr.x, ty = tr.y, tz = tr.z, sliding = travel > 1e-7;
        const work0 = sliding ? travel / r : 0, pres = c.pressure, r2 = r * r, lean = s.restLean;
        grid.query(p.x, p.y, p.z, 2.3 * r, (v, d2) => {
          const w = Math.exp(-d2 / r2) * pres;
          if (w < 0.01) return;
          if (w > target[v]) target[v] = w;
          if (!active[v]) { active[v] = 1; list.push(v); }
          if (!sliding) return;
          // stroke direction in this vertex's tangent plane
          const nx = N[3 * v], ny = N[3 * v + 1], nz = N[3 * v + 2], dn = tx * nx + ty * ny + tz * nz;
          let ux = tx - dn * nx, uy = ty - dn * ny, uz = tz - dn * nz; const ul = Math.hypot(ux, uy, uz);
          if (ul < 0.2) return;
          ux /= ul; uy /= ul; uz /= ul;
          const gx = grain[3 * v], gy = grain[3 * v + 1], gz = grain[3 * v + 2];
          const along = ux * gx + uy * gy + uz * gz;                 // + with the grain, - against it
          const against = Math.max(0, Math.min(1, -1.035 * along));
          const kk = -Math.expm1(-work0 * w * (1.9 + 1.4 * Math.max(0, along)));
          // with the grain the strands are laid flat along the stroke; against it they are stood up and ruffled
          const flat = 1.05 - 0.72 * against, j = against * 0.55 * s.recovery[v];
          const cx = ux * flat + (uy * nz - uz * ny) * (j - 0.55 * against), cy = uy * flat + (uz * nx - ux * nz) * (j - 0.55 * against), cz = uz * flat + (ux * ny - uy * nx) * (j - 0.55 * against);
          fur[4 * v] += (cx - fur[4 * v]) * kk; fur[4 * v + 1] += (cy - fur[4 * v + 1]) * kk; fur[4 * v + 2] += (cz - fur[4 * v + 2]) * kk;
        });
      }
      // settle every active vertex
      const heal = 1 / k.heal;
      let w = 0;
      for (let i = 0; i < list.length; i++) {
        const v = list[i], tg = target[v]; target[v] = 0;
        let c = press[v], cv = pressV[v];
        if (tg > 0.02 && tg > c) { c += (tg - c) * pressIn; cv = 0; }
        else { const d = c - tg; c = tg + d * cs + (cv + damping * d) * sn; cv = cv * cs - (d + damping * cv) * sn; }
        press[v] = c; pressV[v] = cv; fur[4 * v + 3] = c;
        let still = Math.abs(c) < 0.002 && Math.abs(cv) < 0.02;
        if (tg < 0.02) {
          const rx = grain[3 * v] * s.restLean, ry = grain[3 * v + 1] * s.restLean, rz = grain[3 * v + 2] * s.restLean;
          const dx = fur[4 * v] - rx, dy = fur[4 * v + 1] - ry, dz = fur[4 * v + 2] - rz, dl = Math.hypot(dx, dy, dz);
          if (dl > 0.004) {
            const relax = Math.exp(-dt * heal * s.recovery[v] * (1 + 4.6 * Math.max(0, 1 - 3 * dl)));
            fur[4 * v] = rx + dx * relax; fur[4 * v + 1] = ry + dy * relax; fur[4 * v + 2] = rz + dz * relax; still = false;
          } else { fur[4 * v] = rx; fur[4 * v + 1] = ry; fur[4 * v + 2] = rz; }
        } else still = false;
        if (still) { active[v] = 0; fur[4 * v + 3] = 0; press[v] = 0; pressV[v] = 0; } else list[w++] = v;
        s.dirty = true;
      }
      list.length = w;
      if (s.dirty) { s.furAttr.needsUpdate = true; s.dirty = false; }
    }
  }

  dispose() {
    for (const s of this.surfaces) {
      s.mesh.geometry = s.original; s.furMesh.parent?.remove(s.furMesh);
      s.furMesh.geometry.dispose(); s.furMesh.material.dispose(); s.plastic.dispose();
    }
    this.surfaces.length = 0;
  }
}
