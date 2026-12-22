/* Timber frame scenes, drawn live in WebGL. Units are feet.
   Timber.barn(canvas)  -> paint(T, view)   T runs 0 to 5: design, cut, raise, enclose, finish
   Timber.joint(canvas) -> paint(T, view)   T runs 0 to 5: lay out, mortise, tenon, fit, peg
   Both return null when the browser has no WebGL 2, and the page keeps its photograph instead. */
(() => {
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const span = (t, a, b) => clamp((t - a) / (b - a));
  const io = t => t * t * (3 - 2 * t), out = t => 1 - (1 - t) ** 3;
  const lerp = (a, b, t) => a + (b - a) * t;

  // ---- Vectors, quaternions and column-major matrices
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
  const mix3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
  const mul = (a, b) => {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  };
  const look = (eye, at, up) => {
    const z = norm(sub(eye, at)), x = norm(cross(up, z)), y = cross(z, x), d = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -d(x, eye), -d(y, eye), -d(z, eye), 1]);
  };
  const persp = (f, asp, n, r) => new Float32Array([f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (r + n) / (n - r), -1, 0, 0, 2 * r * n / (n - r), 0]);
  const ortho = (s, n, r) => new Float32Array([1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, 2 / (n - r), 0, 0, 0, (r + n) / (n - r), 1]);
  const quat = (x, y, z) => { // from three axes
    const t = x[0] + y[1] + z[2];
    let q;
    if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
    else if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; q = [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
    else if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; q = [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
    else { const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; q = [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s]; }
    return q;
  };
  const turn = (ax, a) => { const s = Math.sin(a / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(a / 2)]; };
  const qmul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const spin = (q, v) => { const u = [q[0], q[1], q[2]], t = cross(u, v).map(n => n * 2), c = cross(u, t); return v.map((n, i) => n + q[3] * t[i] + c[i]); };
  const nlerp = (a, b, t) => {
    const s = a.reduce((n, v, i) => n + v * b[i], 0) < 0 ? -1 : 1, q = a.map((v, i) => lerp(v, b[i] * s, t)), l = Math.hypot(...q);
    return q.map(v => v / l);
  };
  const pose = (p, q, s = 1) => {
    const x = spin(q, [s, 0, 0]), y = spin(q, [0, s, 0]), z = spin(q, [0, 0, s]);
    return new Float32Array([...x, 0, ...y, 0, ...z, 0, ...p, 1]);
  };
  const ID = [0, 0, 0, 1];

  // ---- Shapes: v holds position, normal and grain position; e holds edge lines
  const shape = () => ({ v: [], e: [] });
  const quad = (m, a, b, c, d, n, tex) => { for (const p of [a, b, c, a, c, d]) m.v.push(...p, ...n, ...tex(p)); };
  const GRAIN = [p => p, p => [p[1], p[0], p[2]], p => [p[2], p[1], p[0]]];
  const box = (m, lo, hi, grain = 0, edges = true) => {
    const tex = GRAIN[grain], P = (i, j, k) => [i ? hi[0] : lo[0], j ? hi[1] : lo[1], k ? hi[2] : lo[2]];
    quad(m, P(1, 0, 0), P(1, 1, 0), P(1, 1, 1), P(1, 0, 1), [1, 0, 0], tex); quad(m, P(0, 0, 0), P(0, 0, 1), P(0, 1, 1), P(0, 1, 0), [-1, 0, 0], tex);
    quad(m, P(0, 1, 0), P(0, 1, 1), P(1, 1, 1), P(1, 1, 0), [0, 1, 0], tex); quad(m, P(0, 0, 0), P(1, 0, 0), P(1, 0, 1), P(0, 0, 1), [0, -1, 0], tex);
    quad(m, P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1), [0, 0, 1], tex); quad(m, P(0, 0, 0), P(0, 1, 0), P(1, 1, 0), P(1, 0, 0), [0, 0, -1], tex);
    if (edges) rim(m, lo, hi);
    return m;
  };
  const rim = (m, lo, hi) => {
    const P = n => [n & 1 ? hi[0] : lo[0], n & 2 ? hi[1] : lo[1], n & 4 ? hi[2] : lo[2]];
    for (const [a, b] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) m.e.push(...P(a), ...P(b));
  };
  const slab = (m, pts, z0, z1) => { // a flat convex outline in x and y, given thickness
    const tex = p => [p[1], p[0], p[2]], at = (p, z) => [p[0], p[1], z];
    for (let i = 1; i < pts.length - 1; i++) for (const [z, n] of [[z1, 1], [z0, -1]])
      for (const p of [pts[0], pts[i], pts[i + 1]]) m.v.push(...at(p, z), 0, 0, n, ...tex(at(p, z)));
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length], n = norm([q[1] - p[1], p[0] - q[0], 0]);
      quad(m, at(p, z0), at(q, z0), at(q, z1), at(p, z1), n, tex);
      m.e.push(...at(p, z1), ...at(q, z1), ...at(p, z0), ...at(q, z0));
    });
    return m;
  };
  const rod = (m, r, z0, z1, n = 10) => {
    const c = Array.from({ length: n }, (_, i) => [Math.cos(i / n * 6.2832) * r, Math.sin(i / n * 6.2832) * r]);
    const before = m.e.length; slab(m, c, z0, z1); m.e.length = before;
    c.forEach((p, i) => { const q = c[(i + 1) % n]; m.e.push(...p, z1, ...q, z1); });
    return m;
  };

  const LIGHT = norm([-.62, .82, .55]);
  const VS = `#version 300 es
  layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec3 t;
  uniform mat4 VP, M, SH; out vec3 N, T, W; out vec4 S;
  void main(){ vec4 w = M * vec4(p,1.); W = w.xyz; N = mat3(M) * n; T = t; S = SH * w; gl_Position = VP * w; }`;
  const FS = `#version 300 es
  precision highp float; precision highp sampler2DShadow;
  in vec3 N, T, W; in vec4 S; out vec4 o;
  uniform sampler2DShadow map; uniform vec3 sun, tone, eye; uniform float ink, seed, size, fall; uniform int kind;
  float h(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float ns(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
    return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
  void main(){
    vec3 n = normalize(N), c = tone; vec3 q = S.xyz/S.w*.5+.5; float lit = 0.;
    q.z -= .0016;
    for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) lit += texture(map, vec3(q.xy+vec2(i,j)*.0007, q.z));
    lit /= 9.; if(q.x<0.||q.x>1.||q.y<0.||q.y>1.) lit = 1.;
    if(kind==9){ float d=length(W.xz)/fall; o = vec4(.05,.08,.09,1.)*(1.-lit)*.34*(1.-ink)*smoothstep(1.,.6,d); return; }
    float spec = 0.;
    if(kind==0){
      vec3 g = T/size + seed*7.13;
      float wob = ns(vec3(g.x*.35, g.yz*1.2))*1.5;
      float r = length(g.yz + vec2(.7+fract(seed*3.7)*.8, 1.1) + wob*.22)*9.;
      float ring = pow(abs(fract(r)-.5)*2., 2.2);
      float px = length(fwidth(g)), near = smoothstep(.05,.008,px);
      ring = mix(.32, ring, smoothstep(.09,.02,px)); float fib = mix(.5, ns(vec3(g.x*1.6, g.yz*46.))*.6 + ns(vec3(g.x*5., g.yz*110.))*.4, near);
      float kn = smoothstep(.87,.95, ns(vec3(g.x*.9, g.yz*2.3)+4.));
      c *= .93 + .13*fib - .15*ring;
      c = mix(c, tone*vec3(.6,.45,.34), kn*.6);
      c *= .93+.14*fract(seed*5.31);
    } else if(kind==1){
      float a = ns(vec3(T.x*7.+T.z*3., T.y*3.-T.x, T.z*7.)), b = ns(vec3(T.y*9., T.x*2.5+T.z*2.5, 3.));
      c *= .84 + .16*step(.5,a) + .14*b;
    } else if(kind==3){
      float s = abs(fract(T.z/1.34+.5)-.5); c *= 1. - .35*smoothstep(.06,.02,s) + .12*smoothstep(.03,.0,s-.05); spec=.25;
    } else if(kind==4){
      float u = abs(n.z)>.5 ? W.x : W.z, s = abs(fract(u/.82)-.5), id = floor(u/.82);
      c *= (.9+.16*h(vec3(id,3.,1.))) * (.94+.1*ns(vec3(u*30., W.y*1.2, id))); c *= 1.-.45*smoothstep(.455,.49,s);
    } else if(kind==5){ c *= .96+.06*ns(T*3.); }
    else if(kind==6){ spec=.6; }
    float d = max(dot(n,sun),0.)*lit;
    vec3 sky = mix(vec3(.50,.45,.42), vec3(.66,.72,.78), n.y*.5+.5);
    vec3 v = normalize(eye-W); float sp = pow(max(dot(n,normalize(sun+v)),0.),24.)*lit*spec;
    vec3 col = c*(sky + vec3(.72,.66,.56)*d) + sp;
    vec3 paper = vec3(.955,.965,.965) - .035*max(0.,-n.y) - .02*abs(n.x);
    o = vec4(mix(col, paper, ink), 1.);
  }`;
  const VD = `#version 300 es
  layout(location=0) in vec3 p; uniform mat4 VP, M; void main(){ gl_Position = VP*M*vec4(p,1.); }`;
  const FD = `#version 300 es
  precision mediump float; out vec4 o; void main(){ o = vec4(1.); }`;
  // Edge lines are thin screen-space strips, so they stay an even weight on any display
  const VL = `#version 300 es
  layout(location=0) in vec3 a; layout(location=1) in vec3 b; uniform mat4 VP, M; uniform vec2 px; uniform float wide, grow;
  void main(){ vec4 A = VP*M*vec4(a,1.), B = VP*M*vec4(mix(a,b,grow),1.);
    vec2 d = normalize((B.xy/B.w-A.xy/A.w)*px+1e-6), n = vec2(-d.y,d.x)/px*wide;
    vec4 q = gl_VertexID<2 ? A : B; q.xy += n*(gl_VertexID%2==0?1.:-1.)*q.w; q.z -= .0009*q.w; gl_Position = q; }`;
  const FL = `#version 300 es
  precision mediump float; uniform vec4 col; out vec4 o; void main(){ o = vec4(col.rgb*col.a, col.a); }`;

  const engine = (canvas, { reach, depth, size = 1, fall = 60 }) => {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true });
    if (!gl) return null;
    const prog = (v, f) => {
      const p = gl.createProgram();
      for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
        const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o);
        if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw Error(gl.getShaderInfoLog(o));
        gl.attachShader(p, o);
      }
      gl.linkProgram(p);
      const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
      for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i).name; u[a] = gl.getUniformLocation(p, a); }
      return { p, u };
    };
    const solid = prog(VS, FS), dark = prog(VD, FD), line = prog(VL, FL);
    const SM = 2048, tex = gl.createTexture(), fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SM, SM, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const upload = m => {
      const mk = (data, set) => { const a = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); set(); return a; };
      const at = (i, stride, off, inst) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, stride, off); if (inst) gl.vertexAttribDivisor(i, 1); };
      return {
        va: m.v.length && mk(m.v, () => { at(0, 36, 0); at(1, 36, 12); at(2, 36, 24); }), n: m.v.length / 9,
        ea: m.e.length && mk(m.e, () => { at(0, 24, 0, 1); at(1, 24, 12, 1); }), en: m.e.length / 6,
      };
    };
    const ground = upload((() => { const m = shape(), g = fall; quad(m, [-g, 0, -g], [-g, 0, g], [g, 0, g], [g, 0, -g], [0, 1, 0], p => p); return m; })());

    const render = (parts, cam, sheet) => {
      const r = Math.min(devicePixelRatio || 1, 2), W = Math.round(canvas.clientWidth * r), H = Math.round(canvas.clientHeight * r);
      if (!W || !H || gl.isContextLost()) return;
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      const live = parts.filter(o => o.show);
      const sun = mul(ortho(reach, 1, depth), look(LIGHT.map((v, i) => v * depth / 2 + cam.at[i]), cam.at, [0, 1, 0]));
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, SM, SM); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(dark.p); gl.uniformMatrix4fv(dark.u.VP, false, sun);
      for (const o of live) if (o.g.va && !o.flat) { gl.uniformMatrix4fv(dark.u.M, false, o.M); gl.bindVertexArray(o.g.va); gl.drawArrays(gl.TRIANGLES, 0, o.g.n); }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      // Narrow canvases step back so the whole frame still fits
      const asp = W / H, far = cam.dist * Math.max(1, cam.fit / asp);
      const eye = [cam.at[0] + Math.sin(cam.yaw) * Math.cos(cam.pitch) * far, cam.at[1] + Math.sin(cam.pitch) * far, cam.at[2] + Math.cos(cam.yaw) * Math.cos(cam.pitch) * far];
      const VP = mul(persp(3.1, asp, far * .05, far * 4), look(eye, cam.at, [0, 1, 0]));
      const u = solid.u; gl.useProgram(solid.p);
      gl.uniformMatrix4fv(u.VP, false, VP); gl.uniformMatrix4fv(u.SH, false, sun); gl.uniform3fv(u.sun, LIGHT); gl.uniform3fv(u.eye, eye);
      gl.uniform1f(u.size, size); gl.uniform1f(u.fall, fall); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(u.map, 0);
      for (const o of live) {
        if (!o.g.va) continue;
        gl.uniformMatrix4fv(u.M, false, o.M); gl.uniform3fv(u.tone, o.tone); gl.uniform1f(u.ink, o.ink || 0); gl.uniform1f(u.seed, o.seed || 0); gl.uniform1i(u.kind, o.kind || 0);
        gl.bindVertexArray(o.g.va); gl.drawArrays(gl.TRIANGLES, 0, o.g.n);
      }
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.uniformMatrix4fv(u.M, false, pose([0, cam.floor, 0], ID)); gl.uniform1i(u.kind, 9); gl.uniform1f(u.ink, sheet || 0);
      gl.bindVertexArray(ground.va); gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.useProgram(line.p); gl.uniformMatrix4fv(line.u.VP, false, VP); gl.uniform2f(line.u.px, W, H);
      for (const o of live) {
        if (!o.g.ea) continue;
        const k = o.ink || 0;
        gl.uniformMatrix4fv(line.u.M, false, o.M); gl.uniform1f(line.u.wide, r * lerp(.8, 1.15, k)); gl.uniform1f(line.u.grow, o.grow === undefined ? 1 : o.grow);
        gl.uniform4f(line.u.col, .08, .08, .11, o.line === undefined ? lerp(.34, .95, k) : o.line);
        gl.bindVertexArray(o.g.ea); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, o.g.en);
      }
      gl.depthMask(true); gl.bindVertexArray(null);
    };
    return { gl, upload, render };
  };

  const WOODS = { pine: [.90, .71, .47], fir: [.87, .59, .35], oak: [.70, .54, .37] };

  // Wrap a scene so it repaints itself on resize and after a lost context
  const host = (canvas, make) => {
    let paint, last;
    const boot = () => { paint = make(); };
    try { boot(); } catch (e) { console.warn(e); return null; }
    if (!paint) return null;
    const go = (T, view = {}) => { last = [T, view]; paint(T, view); };
    new ResizeObserver(() => last && paint(...last)).observe(canvas);
    canvas.addEventListener('webglcontextlost', e => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => { boot(); last && paint(...last); });
    return go;
  };

  // ======== The barn: a 24 by 36 foot frame with four king post bents
  const barn = canvas => host(canvas, () => {
    const E = engine(canvas, { reach: 38, depth: 130, size: 1, fall: 58 });
    if (!E) return null;
    let n = 0;
    const seed = () => (++n * .6180339) % 1;
    // A timber from a to b: w across, h deep. Its own x axis follows the grain.
    const beam = (a, b, w, h, up = [0, 1, 0]) => {
      const x = norm(sub(b, a)), z = norm(cross(x, up)), y = cross(z, x), L = Math.hypot(...sub(b, a));
      return { g: E.upload(box(shape(), [-L / 2, -h / 2, -w / 2], [L / 2, h / 2, w / 2])), c: mix3(a, b, .5), q: quat(x, y, z), L, w, h, seed: seed(), kind: 0 };
    };
    const F = .5, HX = 11.6, EV = F + 10, RG = F + 20, Z = [-17.5, -5.83, 5.83, 17.5];
    const bents = Z.map(z => {
      const list = [];
      for (const s of [-1, 1]) {
        list.push(beam([s * HX, F, z], [s * HX, EV, z], .8, .8, [0, 0, 1]));
        list.push(beam([s * 13.4, EV - .75, z], [s * .1, RG, z], .7, .95));
        list.push(beam([s * .3, EV + .5, z], [s * 5.9, EV + 5, z], .55, .6));
        list.push(beam([s * (HX - .2), EV - 3.6, z], [s * (HX - 3.5), EV - .3, z], .5, .55));
      }
      list.push(beam([-HX, EV - .1, z], [HX, EV - .1, z], .75, 1));
      list.push(beam([0, EV, z], [0, RG - .1, z], .75, .8, [0, 0, 1]));
      return { z, list };
    });
    const ties = [];
    for (const s of [-1, 1]) {
      ties.push(beam([s * HX, EV + .1, -18.2], [s * HX, EV + .1, 18.2], .8, .8));
      for (const k of [.3, .62]) {
        const y = lerp(EV - .1, RG, k) + .66, x = s * lerp(12.6, 0, k) + s * .25;
        ties.push(beam([x, y, -18.6], [x, y, 18.6], .5, .6, norm([s * .62, .78, 0])));
      }
      for (let i = 0; i < 3; i++) ties.push(beam([s * HX, F + 5, Z[i]], [s * HX, F + 5, Z[i + 1]], .5, .6));
      Z.forEach((z, i) => { for (const d of [-1, 1]) if (Z[i + d] !== undefined) ties.push(beam([s * HX, EV - 3, z + d * .2], [s * HX, EV - .1, z + d * 3], .45, .5, [1, 0, 0])); });
    }
    ties.push(beam([0, RG + .15, -18.6], [0, RG + .15, 18.6], .7, .9));

    // Where each timber waits on the ground: neat rows either side of the deck
    const all = [...bents.flatMap(b => b.list), ...ties];
    const flat = quat([0, 0, 1], [0, 1, 0], [-1, 0, 0]);
    const rows = { 1: [], '-1': [] };
    // Plates and purlins go up last, so they sit at the bottom of the stacks
    const long = (a, b) => b.L - a.L, pile = [...ties.slice().sort(long), ...bents.slice().reverse().flatMap(b => b.list.slice().sort(long))];
    pile.forEach((o, i) => rows[i % 2 ? 1 : -1].push(o));
    for (const s of [1, -1]) {
      let x = 17, y = .55, run = -17;
      for (const o of rows[s]) {
        if (run + o.L > 19) { run = -17; x += 1.35; if (x > 23.5) { x = 17.3; y += 1.15; } }
        o.lay = [s * x, y, run + o.L / 2]; o.layq = flat; run += o.L + .5;
      }
    }
    const part = (g, tone, kind, extra) => ({ g: E.upload(g), tone, kind, M: pose([0, 0, 0], ID), ...extra });
    const deck = part(box(shape(), [-12.6, 0, -18.6], [12.6, F, 18.6]), [.74, .74, .72], 5);

    // Structural insulated panels, then the finished skin
    const OSB = [.87, .73, .52], TIN = [.24, .31, .31], PINE = [.60, .47, .35], TRIM = [.90, .91, .89];
    const skin = [], finish = [];
    const add = (list, g, tone, kind, from, a) => list.push(part(g, tone, kind, { from, a, seed: seed() }));
    const roofAt = (x, lift = 0) => lerp(RG, EV - .1, Math.abs(x) / 12.6) + lift;
    for (let i = 0; i < 9; i++) {
      const z = -18.4 + i * 4.09;
      for (const s of [-1, 1]) {
        const x = s < 0 ? [-12.6, -12.05] : [12.05, 12.6];
        add(skin, box(shape(), [x[0], F, z], [x[1], EV + .5, z + 4.05], 1), OSB, 1, [s * 14, 0, 0], i * .04 + (s > 0 ? .06 : 0));
      }
    }
    const gable = (list, z0, z1, tone, kind, from, a, cuts, lift, hole) => {
      for (let i = 0; i < cuts.length - 1; i++) {
        const l = cuts[i], r = cuts[i + 1], low = hole && l >= -hole[0] - .01 && r <= hole[0] + .01 ? hole[1] : F;
        const pts = [[l, low], [r, low], [r, roofAt(r, lift)]];
        if (l < 0 && r > 0) pts.push([0, roofAt(0, lift)]);
        pts.push([l, roofAt(l, lift)]);
        add(list, slab(shape(), pts, z0, z1), tone, kind, from, a + i * .035);
      }
    };
    gable(skin, -18.75, -18.2, OSB, 1, [0, 0, -14], .1, [-12.6, -8.4, -4.2, 0, 4.2, 8.4, 12.6], .35);
    const roof = (list, tone, kind, w, count, h, lift, over, a, step) => {
      for (const s of [-1, 1]) for (let i = 0; i < count; i++) {
        const z = -18.9 - over + (i + .5) * w, up = norm([s * .62, .78, 0]), o = up.map(v => v * lift);
        const b = beam([s * (13.9 + over * .5) + o[0], EV - 1.1 - over * .4 + o[1], z], [o[0] * .1, RG + o[1] + .15, z], w - .03, h, up);
        b.tone = tone; b.kind = kind; b.from = [s * 5, 15, 0]; b.a = a + i * step + (s > 0 ? .05 : 0); list.push(b);
      }
    };
    roof(skin, OSB, 1, 4.2, 9, .5, 1.35, 0, .42, .04);
    roof(finish, TIN, 3, 4.02, 10, .12, 1.72, 1.2, .3, .02);
    for (const s of [-1, 1]) {
      const x = s < 0 ? [-12.85, -12.6] : [12.6, 12.85];
      add(finish, box(shape(), [x[0], F - .3, -18.95], [x[1], EV + .45, 18.95], 1), PINE, 4, [s * 9, 0, 0], .02);
      for (const z of [-12, -4, 4, 12]) {
        const X = s * 12.85;
        add(finish, box(shape(), [X - .12, 4, z - 1.5], [X + .12, 8.2, z + 1.5], 1), TRIM, 5, [s * 7, 0, 0], .5);
        for (const [dz, dy] of [[-.68, 5.05], [.68, 5.05], [-.68, 7.1], [.68, 7.1]]) add(finish, box(shape(), [X - .17, dy - .88, z + dz - .6], [X + .17, dy + .88, z + dz + .6], 1, false), [.36, .45, .49], 6, [s * 7, 0, 0], .5);
      }
    }
    gable(finish, -19, -18.75, PINE, 4, [0, 0, -9], .02, [-12.85, 0, 12.85], .3);
    gable(finish, 18.35, 18.8, PINE, 4, [0, 0, 11], .14, [-12.85, -5, 0, 5, 12.85], .3, [5, F + 9]);
    for (const s of [-1, 1]) {
      const l = s < 0 ? -10.4 : 5.1, r = l + 5.3, d = shape();
      box(d, [l, F + .1, 18.86], [r, F + 9.3, 19.05], 1); add(finish, d, [.45, .17, .13], 4, [s * 6, 0, 3], .52);
      for (const [a, b, c, e] of [[l, r, F + .1, F + .75], [l, r, F + 8.65, F + 9.3], [l, r, F + 4.4, F + 5], [l, l + .6, F + .1, F + 9.3], [r - .6, r, F + .1, F + 9.3]])
        add(finish, box(shape(), [a, c, 19.04], [b, e, 19.16], 1), TRIM, 5, [s * 6, 0, 3], .52);
    }
    add(finish, box(shape(), [-10.8, F + 9.35, 18.8], [10.8, F + 9.7, 19.1]), [.15, .17, .18], 5, [0, 0, 6], .46);
    add(finish, box(shape(), [-1.5, F + 12, 18.72], [1.5, F + 15.4, 18.95], 1), TRIM, 5, [0, 0, 6], .56);
    for (const [x, y] of [[-.68, 12.95], [.68, 12.95], [-.68, 14.5], [.68, 14.5]]) add(finish, box(shape(), [x - .58, F + y - .7, 18.9], [x + .58, F + y + .7, 19], 1, false), [.36, .45, .49], 6, [0, 0, 6], .56);

    const parts = [deck, ...all, ...skin, ...finish];
    const HINGE = F + .5;

    return (T, view) => {
      const wood = WOODS[view.wood || 'fir'];
      const design = view.drawing ? 1 : 0;
      all.forEach((o, i) => {
        const k = i / all.length;
        o.show = true; o.tone = wood;
        o.grow = io(span(T, .02 + k * .5, .3 + k * .5));
        if (o.grow <= 0) o.show = false;
        const t = io(span(T, 1.02 + (1 - k) * .4, 1.42 + (1 - k) * .4));
        o.ink = view.drawing !== undefined ? design : 1 - t;
        o.pos = mix3(o.c, o.lay, t); o.rot = nlerp(o.q, o.layq, t);
        if (t > 0 && t < 1) o.pos[1] += Math.sin(t * Math.PI) * 3;
      });
      // Bents are joined flat on the deck, then tipped up from the back forward
      bents.forEach((b, i) => {
        const s = 2.02 + i * .15, join = io(span(T, s, s + .16)), a = span(T, s + .15, s + .34), tilt = (1 - io(a)) * Math.PI / 2;
        if (T < s) return;
        const q = turn([1, 0, 0], tilt), h = [0, HINGE + (b.list[0].h / 2) * (tilt > 0 ? 1 : 0) - (tilt > 0 ? .4 : 0), b.z];
        for (const o of b.list) {
          const p = spin(q, sub(o.c, h)).map((v, j) => v + h[j]), r = qmul(q, o.q);
          o.pos = mix3(o.lay, p, join); o.rot = nlerp(o.layq, r, join);
          if (join < 1) o.pos[1] += Math.sin(join * Math.PI) * 5;
        }
      });
      ties.forEach((o, i) => {
        const s = 2.66 + i / ties.length * .16, t = out(span(T, s, s + .16));
        if (T < s) return;
        o.pos = mix3(o.lay, o.c, t); o.pos[1] += Math.sin(t * Math.PI) * 9 ; o.rot = nlerp(o.layq, o.q, io(clamp(t * 1.3)));
      });
      for (const o of all) o.M = pose(o.pos, o.rot);
      deck.show = T > .02; deck.ink = view.drawing !== undefined ? design : 1 - io(span(T, 1, 1.5)); deck.grow = io(span(T, 0, .3));
      const slide = (list, at) => list.forEach(o => {
        const s = at + o.a * .98, t = out(span(T, s, s + .24));
        o.show = T > s && !view.frame;
        if (!o.show) return;
        o.M = pose((o.c || [0, 0, 0]).map((v, j) => v + o.from[j] * (1 - t)), o.q || ID);
        o.ink = (1 - t) * .5; o.line = t * .3;
      });
      slide(skin, 3); slide(finish, 4);
      const drift = view.yaw === undefined ? .62 - T * .02 + Math.sin(T * 1.1) * .13 : view.yaw;
      E.render(parts, { at: [0, view.aim !== undefined ? view.aim : lerp(8.6, 6.4, io(span(T, 1, 1.6)) * (1 - io(span(T, 2.6, 3.1)))), 0], floor: .01, yaw: drift, pitch: view.pitch === undefined ? .27 : view.pitch, dist: view.dist || lerp(68, 80, io(span(T, 1, 1.6)) * (1 - io(span(T, 2.6, 3.1)))), fit: view.fit || 1.25 }, view.drawing !== undefined ? design : 1 - io(span(T, 1, 1.6)));
    };
  });

  // ======== The joint: one post, one beam, two pegs
  const joint = canvas => host(canvas, () => {
    const E = engine(canvas, { reach: 6, depth: 18, size: .42, fall: 11 });
    if (!E) return null;
    const P = .5, TZ = .15, TY = .46, FAR = 2.7, TOP = 14; // half post, half tenon thickness and height, starting gap, pixels above the post
    const at = (g, tone, kind, extra) => ({ g: E.upload(g), tone, kind, M: pose([0, 0, 0], ID), show: true, ...extra });
    const tone = WOODS.fir, end = [.86, .66, .44];
    const post = shape();
    box(post, [-P, -2.3, TZ], [P, 2.3, P], 1, false); box(post, [-P, -2.3, -P], [P, 2.3, -TZ], 1, false);
    box(post, [-P, TY, -TZ], [P, 2.3, TZ], 1, false); box(post, [-P, -2.3, -TZ], [P, -TY, TZ], 1, false);
    rim(post, [-P, -2.3, -P], [P, 2.3, P]);
    const mouth = shape(); rim(mouth, [-P, -TY, -TZ], [P, TY, TZ]);
    // The inside of the mortise, a shade darker because little light reaches it
    const inside = shape(), i0 = .003;
    for (const y of [TY - i0, -TY + i0]) quad(inside, [-P, y, -TZ], [P, y, -TZ], [P, y, TZ], [-P, y, TZ], [0, -Math.sign(y), 0], p => p);
    for (const z of [TZ - i0, -TZ + i0]) quad(inside, [-P, -TY, z], [P, -TY, z], [P, TY, z], [-P, TY, z], [0, 0, -Math.sign(z)], p => [p[1], p[0], p[2]]);
    const beam = shape();
    box(beam, [P, -TY - .06, -.42], [3.1, TY + .06, .42], 0, false); box(beam, [-.72, -TY, -TZ], [P, TY, TZ], 0, false);
    rim(beam, [P, -TY - .06, -.42], [3.1, TY + .06, .42]); rim(beam, [-.72, -TY, -TZ], [P, TY, TZ]);
    const body = at(post, tone, 0, { seed: .21 }), hole = at(mouth, tone, 0, { line: .7 }), bar = at(beam, tone, 0, { seed: .57 }), well = at(inside, tone.map(v => v * .42), 0, { seed: .21, flat: true });

    const chips = [];
    for (let i = 0; i < 6; i++) for (const s of [1, -1]) {
      const y0 = TY - (i + 1) * TY / 3, m = shape();
      box(m, [s > 0 ? 0 : -P, y0, -TZ], [s > 0 ? P : 0, y0 + TY / 3, TZ], 1, false);
      chips.push(at(m, tone, 0, { seed: .21, i, s, mid: [s * P / 2, y0 + TY / 6, 0] }));
    }
    const cheeks = [1, -1].map(s => at(box(shape(), [-.72, -TY - .06, s > 0 ? TZ : -.42], [P, TY + .06, s > 0 ? .42 : -TZ], 0), tone, 0, { seed: .57, s }));
    const lines = shape(), L = (a, b) => lines.e.push(...a, ...b), X = P + .004;
    for (const y of [-TY, TY]) L([X, y, -P], [X, y, P]);
    for (const z of [-TZ, TZ]) L([X, -.8, z], [X, .8, z]);
    const pencil = at(lines, tone, 0, { flat: true, line: .85 });
    const cut = shape(), Lc = (a, b) => cut.e.push(...a, ...b), top = TY + .065;
    Lc([P, top, -.43], [P, top, .43]); Lc([P, top, .43], [P, -top, .43]);
    for (const z of [-TZ, TZ]) { Lc([P, top, z], [-.725, top, z]); Lc([-.725, top, z], [-.725, -top, z]); }
    const pencil2 = at(cut, tone, 0, { flat: true, line: .85 });
    const holes = [[-.12, .2], [.12, -.2]].map(([x, y]) => at(rod(shape(), .062, P - .02, P + .004), [.20, .12, .07], 5, { at: [x, y, 0], flat: true }));
    const pegs = holes.map((h, i) => at(rod(shape(), .06, -.6, .6), [.72, .56, .36], 0, { at: h.at, seed: .3 + i * .3 }));
    const STEEL = [.72, .75, .78], ASH = [.78, .62, .42];
    const blade = at(box(shape(), [0, -.012, -.11], [.62, .03, .11]), STEEL, 6), grip = at(box(shape(), [.6, -.055, -.06], [1.12, .065, .06]), [.35, .2, .12], 0, { seed: .8 });
    const head = at(box(shape(), [0, -.2, -.17], [.62, .2, .17], 1), ASH, 0, { seed: .4 }), shaft = at(box(shape(), [.24, -1.35, -.045], [.36, -.2, .045], 1), ASH, 0, { seed: .9 });
    const parts = [body, hole, well, bar, ...chips, ...cheeks, pencil, pencil2, ...holes, ...pegs, blade, grip, head, shaft];
    const knock = v => { const f = v % 1; return f < .72 ? io(f / .72) : 1 - ((f - .72) / .28) ** 2; }; // slow back, quick strike

    return (T, view) => {
      const ink = 1 - io(span(T, .45, .9));
      for (const o of parts) { o.ink = 0; o.show = true; }
      // Narrow screens keep the waiting beam closer, so it stays in the picture
      const room = clamp(((canvas.clientWidth || 2) / (canvas.clientHeight || 1) - 1.7) / .7);
      const aside = lerp(.6, 1.9, room) * io(span(T, .8, 1.08)) * (1 - io(span(T, 1.9, 2.2))), dx = FAR * (1 - io(span(T, 3.05, 3.8))) + aside;
      body.ink = bar.ink = ink; chips.forEach(c => { c.ink = ink; }); cheeks.forEach(c => { c.ink = ink; });
      pencil.grow = io(span(T, .05, .5)); pencil2.grow = io(span(T, .25, .7));
      pencil.show = T < 1.9; pencil2.show = T < 2.4;
      hole.show = well.show = T > 1.05;

      // Chop the mortise: each blow lifts a chip
      const chop = span(T, 1.08, 1.9) * 6, blow = Math.floor(chop);
      chips.forEach(c => {
        const t = span(T, 1.08 + (c.i + .9) * .137, 1.08 + (c.i + .9) * .137 + .3);
        c.show = t < 1;
        const p = [c.s * t * 1.5, -t * t * 2.6 + t * .5, (c.i % 2 ? .5 : -.4) * t], q = turn(norm([.3, .2, c.s]), -t * 4 * c.s), k = 1 - t * .5;
        const off = spin(q, c.mid.map(v => -v * k));
        c.M = pose(p.map((v, j) => v + c.mid[j] + off[j]), q, k);
      });
      const cy = lerp(TY - .1, -TY + .1, clamp(blow / 5)), working = T > 1.02 && T < 1.93, inn = io(span(T, 1.02, 1.1)) * (1 - io(span(T, 1.88, 1.93)));
      const back = knock(chop) * .55, push = working ? (chop % 1 > .95 ? .06 : 0) : 0;
      blade.show = grip.show = working;
      const cp = [P - .14 - push + (1 - inn) * 1.2, cy + (1 - inn) * .8, 0], cq = turn([0, 0, 1], .12);
      blade.M = grip.M = pose(cp, cq);

      // Drive the pegs from the front
      const drive = [span(T, 4.1, 4.45) * 4, span(T, 4.52, 4.87) * 4], pegging = T > 4.06 && T < 4.92;
      pegs.forEach((p, i) => { const d = Math.min(4, Math.floor(drive[i]) + (drive[i] % 1 > .93 ? 1 : 0)); p.show = T > (i ? 4.46 : 4.02); p.M = pose([p.at[0], p.at[1], .9 * (1 - d / 4)], ID); });
      holes.forEach((h, i) => { h.show = T > .5 + i * .1; h.M = pose(h.at, ID); });
      head.show = shaft.show = working || pegging;
      if (working) { const q = turn([0, 0, 1], .12 - back * .5), p = [cp[0] + 1.13 + back, cp[1] + .14 + back * .3, 0]; head.M = shaft.M = pose(p, q, Math.max(.01, inn)); }
      else if (pegging) {
        const i = T > 4.485 ? 1 : 0, b = knock(drive[i]) * .7 * (drive[i] < 4 ? 1 : .6), z = pegs[i].M[14] + .61 + b;
        const face = turn([0, 1, 0], -Math.PI / 2), q = qmul(turn([1, 0, 0], -b * .6), face);
        head.M = shaft.M = pose([pegs[i].at[0], pegs[i].at[1], z], q, io(span(T, 4.06, 4.1)) * (1 - span(T, 4.88, 4.92)) || .01);
      }

      // Cut the tenon: the cheeks fall away
      cheeks.forEach((c, i) => {
        const a = 2.25 + i * .3, t = span(T, a, a + .4); c.show = t < 1;
        const q = turn([1, 0, 0], c.s * t * 1.6), k = 1 - t * .25;
        c.M = pose([FAR + aside - t * .1, -t * t * 2.6 + t * .2, c.s * t * .9], q, k);
      });
      pencil2.M = pose([FAR + aside, 0, 0], ID); bar.M = pose([dx, 0, 0], ID);
      const yaw = view.yaw === undefined ? lerp(.74, .52, io(span(T, 2.8, 4.3))) + Math.sin(T * .9) * .05 : view.yaw;
      const cam = { at: [lerp(lerp(2.1, lerp(2.1, 1.1, room), io(span(T, .85, 1.1)) * (1 - io(span(T, 1.9, 2.2)))), .9, io(span(T, 3, 4))), -.1, 0], floor: -2.3, yaw, pitch: view.pitch === undefined ? .26 : view.pitch, dist: .87 * lerp(lerp(11.8, 11.6, io(span(T, .85, 1.1)) * (1 - io(span(T, 1.9, 2.2)))), 9.4, io(span(T, 3, 4))), fit: 1.44 };
      // Hold the top of the post at one height on screen, so the heading beside it can line up with it
      const h = canvas.clientHeight || 1, far = cam.dist * Math.max(1, cam.fit * h / (canvas.clientWidth || 1)), n = 1 - 2 * TOP / h;
      const sy = Math.sin(yaw), cw = Math.cos(yaw), sp = Math.sin(cam.pitch), cp2 = Math.cos(cam.pitch);
      cam.at[1] = Math.max(...[[-P, -P], [-P, P], [P, -P], [P, P]].map(([x, z]) => {
        const flat = (x - cam.at[0]) * sy + z * cw;
        return (3.1 * (2.3 * cp2 - flat * sp) - n * (far - 2.3 * sp - flat * cp2)) / (3.1 * cp2 + n * sp);
      }));
      E.render(parts, cam, ink);
    };
  });

  window.Timber = { barn, joint };
})();
