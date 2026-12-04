// EmergentSim.js – Ant Colony (TSP+ACO) · Slime Mold (WebGL2)
// Each simulation is independently initialised on its own canvas element.

window.EmergentSim = (function () {
    'use strict';

    // ─────────────────────────────────────────────────────────────────────────
    // Shared utilities
    // ─────────────────────────────────────────────────────────────────────────

    function reducedMotion() {
        return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }

    function makeRng(seed) {
        let s = (seed >>> 0) || 1;
        return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 0x100000000; };
    }
    function d2d(a, b) { const dx = a.x - b.x, dy = a.y - b.y; return Math.sqrt(dx * dx + dy * dy); }
    function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

    // ─────────────────────────────────────────────────────────────────────────
    // WebGL helpers (used by Slime Mold only)
    // ─────────────────────────────────────────────────────────────────────────

    function glSh(gl, src, type) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
            console.error('[ES] Shader:', gl.getShaderInfoLog(s)); gl.deleteShader(s); return null;
        }
        return s;
    }
    function glPr(gl, vs, fs) {
        if (!vs || !fs) return null;
        const p = gl.createProgram();
        gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error('[ES] Link:', gl.getProgramInfoLog(p)); return null; }
        return p;
    }
    function glTex(gl, w, h, iF, fmt, type, data, linear) {
        const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, iF, w, h, 0, fmt, type, data || null);
        const f = linear ? gl.LINEAR : gl.NEAREST;
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return t;
    }
    function glFB(gl, tex) {
        const fb = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        return fb;
    }

    // ═════════════════════════════════════════════════════════════════════════
    // TSP helpers (shared with ACO tab)
    // ═════════════════════════════════════════════════════════════════════════

    function mkTowns(n, w, h, seed) {
        const rng = makeRng(seed), m = Math.min(w, h) * 0.1, towns = [];
        for (let i = 0; i < n; i++) towns.push({ x: m + rng() * (w - 2 * m), y: m + rng() * (h - 2 * m) });
        return towns;
    }
    function nn(towns) {
        const n = towns.length, vis = new Uint8Array(n), r = [0]; vis[0] = 1;
        while (r.length < n) {
            const c = r[r.length - 1]; let bi = -1, bd = 1e18;
            for (let j = 0; j < n; j++) { if (vis[j]) continue; const dd = d2d(towns[c], towns[j]); if (dd < bd) { bd = dd; bi = j; } }
            r.push(bi); vis[bi] = 1;
        }
        return r;
    }
    function twoOpt(towns, r) {
        const n = r.length; let imp = true;
        while (imp) {
            imp = false;
            for (let i = 0; i < n - 1; i++) for (let j = i + 2; j < n; j++) {
                if (j === n - 1 && i === 0) continue;
                const [a, b, c, dd] = [r[i], r[i + 1], r[j], r[(j + 1) % n]];
                if (d2d(towns[a], towns[c]) + d2d(towns[b], towns[dd]) < d2d(towns[a], towns[b]) + d2d(towns[c], towns[dd]) - 1e-6) {
                    let l = i + 1, ri = j; while (l < ri) { [r[l], r[ri]] = [r[ri], r[l]]; l++; ri--; }
                    imp = true;
                }
            }
        }
    }

    // ═════════════════════════════════════════════════════════════════════════
    // TSP visualiser
    // ═════════════════════════════════════════════════════════════════════════

    const TSP = {
        create(canvas) { return this._build({ ctx: canvas.getContext('2d'), canvas, modeIdx: 0, sizes: [12, 20, 100] }); },
        _build(st) {
            const { canvas, modeIdx, sizes } = st, n = sizes[modeIdx], w = canvas.width, h = canvas.height;
            const towns = mkTowns(n, w, h, 0xABC123 + modeIdx * 7919), route = nn(towns);
            if (n <= 30) twoOpt(towns, route);
            return Object.assign(st, { towns, route, animStep: 0, spd: n > 50 ? 5 : 1, phase: 'build', showUntil: 0, showMs: n === 12 ? 2800 : 3500 });
        },
        update(st, t) {
            if (st.phase === 'build') {
                st.animStep = Math.min(st.animStep + st.spd, st.towns.length);
                if (st.animStep >= st.towns.length) { st.phase = 'show'; st.showUntil = t + st.showMs; }
            } else if (st.phase === 'show' && t >= st.showUntil) {
                st.modeIdx = (st.modeIdx + 1) % st.sizes.length; this._build(st);
            }
        },
        draw(st) {
            const { ctx, canvas, towns, route, animStep, phase } = st;
            const w = canvas.width, h = canvas.height, n = towns.length, steps = phase === 'show' ? n : animStep;
            ctx.clearRect(0, 0, w, h); ctx.fillStyle = '#07070e'; ctx.fillRect(0, 0, w, h);
            if (steps > 0) {
                ctx.save(); ctx.shadowBlur = 20; ctx.shadowColor = '#2255ff';
                ctx.strokeStyle = 'rgba(70,120,255,0.20)'; ctx.lineWidth = 7; ctx.lineJoin = 'round';
                ctx.beginPath(); ctx.moveTo(towns[route[0]].x, towns[route[0]].y);
                for (let i = 1; i < steps; i++) ctx.lineTo(towns[route[i]].x, towns[route[i]].y);
                if (phase === 'show') ctx.closePath(); ctx.stroke(); ctx.restore();
                ctx.strokeStyle = '#7bbeff'; ctx.lineWidth = 1.5; ctx.lineJoin = 'round';
                ctx.beginPath(); ctx.moveTo(towns[route[0]].x, towns[route[0]].y);
                for (let i = 1; i < steps; i++) ctx.lineTo(towns[route[i]].x, towns[route[i]].y);
                if (phase === 'show') ctx.closePath(); ctx.stroke();
            }
            const dr = n > 50 ? 2.5 : n > 15 ? 3.5 : 5.5;
            for (let i = 0; i < n; i++) {
                const t2 = towns[i], vis = i < steps || phase === 'show';
                const g = ctx.createRadialGradient(t2.x, t2.y, 0, t2.x, t2.y, dr * 3);
                g.addColorStop(0, vis ? 'rgba(140,200,255,0.75)' : 'rgba(50,80,150,0.3)');
                g.addColorStop(1, 'rgba(0,0,0,0)');
                ctx.fillStyle = g; ctx.beginPath(); ctx.arc(t2.x, t2.y, dr * 3, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = vis ? '#c8e8ff' : '#2e4468';
                ctx.beginPath(); ctx.arc(t2.x, t2.y, dr * 0.65, 0, Math.PI * 2); ctx.fill();
            }
            ctx.font = 'bold 13px monospace'; ctx.fillStyle = 'rgba(140,195,255,0.85)';
            ctx.fillText(`${n} cities  ·  ${phase === 'build' ? 'constructing...' : '2-opt optimal loop'}`, 14, 26);
            if (phase === 'show') {
                let len = 0; for (let i = 0; i < n; i++) len += d2d(towns[route[i]], towns[route[(i + 1) % n]]);
                ctx.font = '11px monospace'; ctx.fillStyle = 'rgba(90,160,255,0.6)';
                ctx.fillText(`Length: ${len.toFixed(0)} px`, 14, 45);
            }
        }
    };

    // ═════════════════════════════════════════════════════════════════════════
    // ACO: Ant Colony Optimisation
    // ═════════════════════════════════════════════════════════════════════════

    const ACOC = { alpha: 1, beta: 3.5, rho: 0.08, Q: 100, nAnts: 25 };

    const ACO = {
        create(canvas) { return this._build({ ctx: canvas.getContext('2d'), canvas, modeIdx: 0, sizes: [20, 100] }); },
        _build(st) {
            const { canvas, modeIdx, sizes } = st, n = sizes[modeIdx], w = canvas.width, h = canvas.height;
            const towns = mkTowns(n, w, h, 0xDEAD00 + modeIdx * 3571), dist = [], pher = [];
            for (let i = 0; i < n; i++) {
                dist[i] = new Float32Array(n); pher[i] = new Float32Array(n).fill(1.0);
                for (let j = 0; j < n; j++) dist[i][j] = d2d(towns[i], towns[j]) || 1;
            }
            return Object.assign(st, { towns, dist, pher, best: null, bestLen: Infinity, iter: 0, maxIter: modeIdx === 0 ? 200 : 100, iterMs: modeIdx === 0 ? 55 : 100, lastIter: 0 });
        },
        runIter(st) {
            const { towns, dist, pher } = st, n = towns.length, { alpha, beta, rho, Q, nAnts } = ACOC, routes = [];
            for (let ant = 0; ant < nAnts; ant++) {
                const vis = new Uint8Array(n), r = [Math.floor(Math.random() * n)]; vis[r[0]] = 1;
                while (r.length < n) {
                    const cur = r[r.length - 1], probs = new Float32Array(n); let sum = 0;
                    for (let j = 0; j < n; j++) { if (vis[j]) continue; probs[j] = Math.pow(pher[cur][j], alpha) * Math.pow(1 / dist[cur][j], beta); sum += probs[j]; }
                    let pick = Math.random() * sum, acc = 0, next = -1;
                    for (let j = 0; j < n; j++) { if (vis[j]) continue; acc += probs[j]; if (acc >= pick) { next = j; break; } }
                    if (next < 0) for (let j = 0; j < n; j++) if (!vis[j]) { next = j; break; }
                    r.push(next); vis[next] = 1;
                }
                let len = 0; for (let i = 0; i < n; i++) len += dist[r[i]][r[(i + 1) % n]];
                routes.push({ r, len }); if (len < st.bestLen) { st.bestLen = len; st.best = r.slice(); }
            }
            for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) pher[i][j] = Math.max(0.01, pher[i][j] * (1 - rho));
            for (const { r, len } of routes) {
                const dep = Q / len;
                for (let i = 0; i < n; i++) { pher[r[i]][r[(i + 1) % n]] += dep; pher[r[(i + 1) % n]][r[i]] += dep; }
            }
            st.iter++;
        },
        draw(st) {
            const { ctx, canvas, towns, pher, best, iter, modeIdx } = st, n = towns.length, w = canvas.width, h = canvas.height;
            ctx.clearRect(0, 0, w, h); ctx.fillStyle = '#050810'; ctx.fillRect(0, 0, w, h);
            let maxP = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (pher[i][j] > maxP) maxP = pher[i][j];
            const inv = maxP > 0 ? 1 / maxP : 1;
            ctx.save();
            for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
                const s = pher[i][j] * inv; if (s < 0.04) continue;
                ctx.globalAlpha = 0.07 + s * 0.78; ctx.lineWidth = 0.4 + s * 4;
                ctx.shadowBlur = s > 0.45 ? 10 : 0; ctx.shadowColor = '#0088ff';
                ctx.strokeStyle = `rgb(${(35 + s * 110) | 0},${(80 + s * 170) | 0},255)`;
                ctx.beginPath(); ctx.moveTo(towns[i].x, towns[i].y); ctx.lineTo(towns[j].x, towns[j].y); ctx.stroke();
            }
            ctx.restore();
            if (best && best.length === n) {
                ctx.save(); ctx.shadowBlur = 16; ctx.shadowColor = '#00ffcc';
                ctx.strokeStyle = 'rgba(0,235,175,0.8)'; ctx.lineWidth = 2; ctx.lineJoin = 'round';
                ctx.beginPath(); ctx.moveTo(towns[best[0]].x, towns[best[0]].y);
                for (let i = 1; i < n; i++) ctx.lineTo(towns[best[i]].x, towns[best[i]].y);
                ctx.closePath(); ctx.stroke(); ctx.restore();
            }
            const dr = n > 50 ? 1.8 : 3.5;
            for (const t of towns) { ctx.fillStyle = '#55aaee'; ctx.beginPath(); ctx.arc(t.x, t.y, dr, 0, Math.PI * 2); ctx.fill(); }
            ctx.font = 'bold 13px monospace'; ctx.fillStyle = 'rgba(140,195,255,0.85)';
            ctx.fillText(`${n} cities  ·  ACO  ·  iter ${iter}/${st.maxIter}`, 14, 26);
            if (st.bestLen < Infinity) { ctx.font = '11px monospace'; ctx.fillStyle = 'rgba(0,235,175,0.65)'; ctx.fillText(`Best: ${st.bestLen.toFixed(0)} px`, 14, 45); }
        }
    };

    // ═════════════════════════════════════════════════════════════════════════
    // Slime Mold (WebGL2 ping-pong GPU simulation)
    // ═════════════════════════════════════════════════════════════════════════

    const SLIME = {
        create(canvas, mode) {
            const gl = canvas.getContext('webgl2', { antialias: false });
            if (!gl) { console.warn('[ES] WebGL2 not supported'); return null; }
            if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float'))
                { console.warn('[ES] Float framebuffers unsupported'); return null; }
            const W = canvas.width, H = canvas.height;
            const AG = 256, N = AG * AG;   // 65 536 agents
            const nSp = mode === 'multi' ? 3 : 1;
            const rng = makeRng(mode === 'multi' ? 0x99CC11 : 0x11AA22);
            const agData = new Float32Array(N * 4);
            for (let i = 0; i < N; i++) {
                const r2 = rng() * Math.min(W, H) * 0.38, a = rng() * Math.PI * 2;
                agData[i * 4 + 0] = W * 0.5 + Math.cos(a) * r2;
                agData[i * 4 + 1] = H * 0.5 + Math.sin(a) * r2;
                agData[i * 4 + 2] = a + Math.PI;
                agData[i * 4 + 3] = Math.floor(rng() * nSp);
            }
            const hasF32 = !!gl.getExtension('EXT_color_buffer_float');
            const agIF = hasF32 ? gl.RGBA32F : gl.RGBA16F, agType = hasF32 ? gl.FLOAT : gl.HALF_FLOAT;
            const agTex = [glTex(gl, AG, AG, agIF, gl.RGBA, agType, agData, false), glTex(gl, AG, AG, agIF, gl.RGBA, agType, null, false)];
            const agFB  = [glFB(gl, agTex[0]), glFB(gl, agTex[1])];
            const trTex = [glTex(gl, W, H, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, null, true), glTex(gl, W, H, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, null, true)];
            const trFB  = [glFB(gl, trTex[0]), glFB(gl, trTex[1])];
            for (let i = 0; i < 2; i++) { gl.bindFramebuffer(gl.FRAMEBUFFER, trFB[i]); gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT); }
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            const qVAO = gl.createVertexArray(); gl.bindVertexArray(qVAO);
            const qVBO = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qVBO);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,3,-1,-1,3]), gl.STATIC_DRAW);
            gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
            const eVAO = gl.createVertexArray();
            const progs = this._progs(gl, nSp); if (!progs) return null;
            return { gl, W, H, AG, N, mode, nSp, agTex, agFB, trTex, trFB, qVAO, eVAO, progs, ping: 0, raf: null,
                p: { sD: 22, sA: 0.5, tS: 0.45, mS: 1.0, dep: 0.12, evap: 0.95, diff: 0.25, explore: 0 } };
        },
        _progs(gl, nSp) {
            const multi = nSp > 1 ? '1' : '0';
            const VS = `#version 300 es\nlayout(location=0) in vec2 a;\nout vec2 v;\nvoid main(){ v=a*.5+.5; gl_Position=vec4(a,0,1); }`;
            const FS_AG = `#version 300 es
precision highp float;
uniform sampler2D uAg,uTr; uniform float uSD,uSA,uTS,uMS,uT,uExplore; uniform vec2 uR;
in vec2 v; out vec4 f;
float h(vec2 p){ p=fract(p*vec2(234.34,453.45)); p+=dot(p,p+34.23); return fract(p.x*p.y); }
vec4 tr(vec2 p){ vec2 u=p/uR; if(any(lessThan(u,vec2(0)))||any(greaterThan(u,vec2(1))))return vec4(0); return texture(uTr,u); }
float gv(vec4 t,int sp){ float s=sp==0?t.r:sp==1?t.g:t.b; float o=(t.r+t.g+t.b)-s; return s-o*${multi==='1'?'0.4':'0.0'}; }
void main(){
  vec4 ag=texture(uAg,v); vec2 pos=ag.xy; float ang=ag.z; int sp=int(ag.w+.5);
  float rn=h(v+vec2(uT*.0013,0));
  vec2 fP=pos+vec2(cos(ang),sin(ang))*uSD, lP=pos+vec2(cos(ang-uSA),sin(ang-uSA))*uSD, rP=pos+vec2(cos(ang+uSA),sin(ang+uSA))*uSD;
  float rExp=h(v+vec2(uT*.0017,uT*.0011));
  if(rExp<uExplore){
    ang+=(rn-.5)*1.4;
  } else {
    float fV=gv(tr(fP),sp),lV=gv(tr(lP),sp),rV=gv(tr(rP),sp);
    if(fV>lV&&fV>rV) ang+=(rn-.5)*.18; else if(lV>rV) ang-=uTS*(rn*.4+.6); else if(rV>lV) ang+=uTS*(rn*.4+.6); else ang+=(rn-.5)*.9;
  }
  vec2 np=pos+vec2(cos(ang),sin(ang))*uMS;
  if(np.x<0.||np.x>=uR.x){ ang=3.14159-ang+(rn-.5)*.4; np=pos+vec2(cos(ang),sin(ang))*uMS; }
  if(np.y<0.||np.y>=uR.y){ ang=-ang+(rn-.5)*.4; np=pos+vec2(cos(ang),sin(ang))*uMS; }
  f=vec4(clamp(np,vec2(0),uR-1.),ang,float(sp));
}`;
            const VS_DEP = `#version 300 es
precision highp float;
uniform sampler2D uAg; uniform vec2 uR; uniform int uAG; uniform float uAmt;
out vec4 vC;
void main(){
  int ax=gl_VertexID%uAG,ay=gl_VertexID/uAG;
  vec4 ag=texture(uAg,(vec2(ax,ay)+.5)/float(uAG));
  int sp=int(ag.w+.5);
  vC=vec4(sp==0?uAmt:0.,sp==1?uAmt:0.,sp==2?uAmt:0.,1.);
  gl_Position=vec4(ag.xy/uR*2.-1.,0,1); gl_PointSize=1.;
}`;
            const FS_DEP  = `#version 300 es\nprecision highp float;\nin vec4 vC; out vec4 f;\nvoid main(){ f=vC; }`;
            const FS_PROC = `#version 300 es
precision highp float;
uniform sampler2D uTr; uniform vec2 uTS; uniform float uEvap,uDiff;
in vec2 v; out vec4 f;
void main(){ vec4 c=texture(uTr,v),s=vec4(0); for(int dy=-1;dy<=1;dy++) for(int dx=-1;dx<=1;dx++) s+=texture(uTr,v+vec2(dx,dy)*uTS); f=max(mix(c,s/9.,uDiff)*uEvap,vec4(0)); }`;
            const FS_REND = `#version 300 es
precision highp float;
uniform sampler2D uTr; uniform int uMulti;
in vec2 v; out vec4 f;
vec3 tone(vec3 c){ return 1.-exp(-c*3.); }
void main(){
  vec4 t=texture(uTr,v);
  vec3 col=uMulti==1?t.rgb*6.:vec3(t.r*.45,t.r*.7,t.r)*8.; col=tone(col);
  vec2 ts=1./vec2(textureSize(uTr,0)); vec4 bl=vec4(0);
  float wo[3]=float[](.45,.30,.15);
  for(int i=0;i<3;i++){ float o=float(i+1)*2.8; bl+=(texture(uTr,v+vec2(o,0)*ts)+texture(uTr,v-vec2(o,0)*ts)+texture(uTr,v+vec2(0,o)*ts)+texture(uTr,v-vec2(0,o)*ts))*wo[i]; }
  vec3 blC=uMulti==1?bl.rgb*3.5:vec3(bl.r*.35,bl.r*.6,bl.r)*5.; col+=tone(blC)*.42;
  f=vec4(col,1);
}`;
            const agP=glPr(gl,glSh(gl,VS,gl.VERTEX_SHADER),glSh(gl,FS_AG,gl.FRAGMENT_SHADER));
            const depP=glPr(gl,glSh(gl,VS_DEP,gl.VERTEX_SHADER),glSh(gl,FS_DEP,gl.FRAGMENT_SHADER));
            const procP=glPr(gl,glSh(gl,VS,gl.VERTEX_SHADER),glSh(gl,FS_PROC,gl.FRAGMENT_SHADER));
            const rendP=glPr(gl,glSh(gl,VS,gl.VERTEX_SHADER),glSh(gl,FS_REND,gl.FRAGMENT_SHADER));
            if(!agP||!depP||!procP||!rendP) return null;
            const U=(p,n)=>gl.getUniformLocation(p,n);
            return { agP,depP,procP,rendP,
                ag:  {uAg:U(agP,'uAg'),uTr:U(agP,'uTr'),uSD:U(agP,'uSD'),uSA:U(agP,'uSA'),uTS:U(agP,'uTS'),uMS:U(agP,'uMS'),uT:U(agP,'uT'),uR:U(agP,'uR'),uExplore:U(agP,'uExplore')},
                dep: {uAg:U(depP,'uAg'),uR:U(depP,'uR'),uAG:U(depP,'uAG'),uAmt:U(depP,'uAmt')},
                proc:{uTr:U(procP,'uTr'),uTS:U(procP,'uTS'),uEvap:U(procP,'uEvap'),uDiff:U(procP,'uDiff')},
                rend:{uTr:U(rendP,'uTr'),uMulti:U(rendP,'uMulti')} };
        },
        step(st) {
            const { gl, W, H, AG, N, agTex, agFB, trTex, trFB, qVAO, eVAO, progs:{agP,depP,procP,rendP,ag,dep,proc,rend}, p } = st;
            const ping = st.ping, pong = 1 - ping;
            // 1. Agent update
            gl.bindFramebuffer(gl.FRAMEBUFFER,agFB[pong]); gl.viewport(0,0,AG,AG); gl.disable(gl.BLEND);
            gl.useProgram(agP);
            gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,agTex[ping]); gl.uniform1i(ag.uAg,0);
            gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D,trTex[ping]); gl.uniform1i(ag.uTr,1);
            gl.uniform1f(ag.uSD,p.sD); gl.uniform1f(ag.uSA,p.sA); gl.uniform1f(ag.uTS,p.tS);
            gl.uniform1f(ag.uMS,p.mS); gl.uniform1f(ag.uT,performance.now()); gl.uniform2f(ag.uR,W,H);
            gl.uniform1f(ag.uExplore,p.explore||0);
            gl.bindVertexArray(qVAO); gl.drawArrays(gl.TRIANGLES,0,3);
            // 2. Deposit into trTex[ping] (additive)
            gl.bindFramebuffer(gl.FRAMEBUFFER,trFB[ping]); gl.viewport(0,0,W,H);
            gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE,gl.ONE);
            gl.useProgram(depP);
            gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,agTex[pong]); gl.uniform1i(dep.uAg,0);
            gl.uniform2f(dep.uR,W,H); gl.uniform1i(dep.uAG,AG); gl.uniform1f(dep.uAmt,p.dep);
            gl.bindVertexArray(eVAO); gl.drawArrays(gl.POINTS,0,N); gl.disable(gl.BLEND);
            // 3. Process: evaporate + diffuse
            gl.bindFramebuffer(gl.FRAMEBUFFER,trFB[pong]); gl.viewport(0,0,W,H);
            gl.useProgram(procP);
            gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,trTex[ping]); gl.uniform1i(proc.uTr,0);
            gl.uniform2f(proc.uTS,1.0/W,1.0/H); gl.uniform1f(proc.uEvap,p.evap); gl.uniform1f(proc.uDiff,p.diff);
            gl.bindVertexArray(qVAO); gl.drawArrays(gl.TRIANGLES,0,3);
            // 4. Render
            gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.viewport(0,0,W,H);
            gl.useProgram(rendP);
            gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,trTex[pong]); gl.uniform1i(rend.uTr,0);
            gl.uniform1i(rend.uMulti,st.nSp>1?1:0);
            gl.bindVertexArray(qVAO); gl.drawArrays(gl.TRIANGLES,0,3);
            st.ping = pong;
        }
    };

    // ═════════════════════════════════════════════════════════════════════════
    // Public API  — one init function per playground tab
    // ═════════════════════════════════════════════════════════════════════════

    function sz(canvas) {
        canvas.width  = canvas.clientWidth  || canvas.offsetWidth  || 900;
        canvas.height = canvas.clientHeight || canvas.offsetHeight || 500;
    }

    return {

        // ── Pure TSP algorithms exposed for testing ───────────────────────────
        // Additive only — these are the same functions the demos use internally,
        // surfaced on the public API so unit tests can call them directly.
        // nn(towns) → nearest-neighbour route (array of indices);
        // twoOpt(towns, route) → mutates route in place, never increasing tour length;
        // mkTowns(n, w, h, seed) → deterministic point set; d2d(a, b) → Euclidean distance.
        nn,
        twoOpt,
        mkTowns,
        d2d,

        // ── Ant Colony tab (TSP + ACO) ────────────────────────────────────────

        initAntColony(canvas, section) {
            sz(canvas);
            canvas._ac = { section: section || 'tsp', tsp: null, aco: null, raf: null };
            this._acSwitch(canvas, canvas._ac.section);
        },

        _acSwitch(canvas, section) {
            const s = canvas._ac; if (!s) return;
            if (s.raf) { cancelAnimationFrame(s.raf); s.raf = null; }
            s.section = section; sz(canvas);

            if (section === 'tsp') s.tsp = TSP.create(canvas);
            else                   s.aco = ACO.create(canvas);

            // Reduced motion: draw a single static frame, don't animate.
            if (reducedMotion()) { this._acFrame(canvas); return; }
            this._acStart(canvas);
        },

        _acStart(canvas) {
            const s = canvas._ac; if (!s) return;
            if (s.section === 'tsp') {
                const loop = t => {
                    if (!canvas._ac || canvas._ac.paused || canvas._ac.section !== 'tsp') return;
                    TSP.update(s.tsp, t); TSP.draw(s.tsp);
                    s.raf = requestAnimationFrame(loop);
                };
                s.raf = requestAnimationFrame(loop);
            } else {
                const loop = t => {
                    if (!canvas._ac || canvas._ac.paused || canvas._ac.section !== 'aco') return;
                    if (t - (s.aco.lastIter || 0) > s.aco.iterMs) {
                        s.aco.lastIter = t; ACO.runIter(s.aco);
                        if (s.aco.iter >= s.aco.maxIter) { s.aco.modeIdx = (s.aco.modeIdx + 1) % s.aco.sizes.length; ACO._build(s.aco); }
                    }
                    ACO.draw(s.aco); s.raf = requestAnimationFrame(loop);
                };
                s.raf = requestAnimationFrame(loop);
            }
        },

        _acFrame(canvas) {
            const s = canvas._ac; if (!s) return;
            if (s.section === 'tsp') TSP.draw(s.tsp);
            else                     ACO.draw(s.aco);
        },

        setAcSection(canvas, section) { if (canvas._ac) this._acSwitch(canvas, section); },

        destroyAntColony(canvas) {
            if (!canvas._ac) return;
            if (canvas._ac.raf) cancelAnimationFrame(canvas._ac.raf);
            canvas._ac = null;
        },

        // ── Slime Mold tab ────────────────────────────────────────────────────

        initSlime(canvas, mode) {
            sz(canvas);
            const st = SLIME.create(canvas, mode || 'single');
            if (!st) { console.warn('[ES] Slime Mold init failed'); return; }
            canvas._slime = st;
            // Reduced motion: render a single static frame instead of animating.
            if (reducedMotion()) { SLIME.step(st); return; }
            this._slimeLoop(canvas);
        },

        _slimeLoop(canvas) {
            const loop = () => {
                const st = canvas._slime;
                if (!st || st.paused) return;
                SLIME.step(st);
                st.raf = requestAnimationFrame(loop);
            };
            canvas._slime.raf = requestAnimationFrame(loop);
        },

        setSlimeMode(canvas, mode) {
            if (!canvas._slime) return;
            if (canvas._slime.raf) cancelAnimationFrame(canvas._slime.raf);
            canvas._slime = null;
            this.initSlime(canvas, mode);
        },

        resetSlime(canvas) {
            if (!canvas._slime) return;
            const mode = canvas._slime.mode;
            if (canvas._slime.raf) cancelAnimationFrame(canvas._slime.raf);
            canvas._slime = null;
            this.initSlime(canvas, mode);
        },

        updateSlimeParams(canvas, params) { if (canvas._slime) Object.assign(canvas._slime.p, params); },

        destroySlime(canvas) {
            if (!canvas._slime) return;
            if (canvas._slime.raf) cancelAnimationFrame(canvas._slime.raf);
            canvas._slime = null;
        },

        // ── Pause/resume render loops for hidden tabs ───────────────────
        // Works for whichever sim (slime / ant-colony) lives on the canvas.
        pause(canvas) {
            const s = canvas._slime || canvas._ac;
            if (!s || s.paused) return;
            s.paused = true;
            if (s.raf) { cancelAnimationFrame(s.raf); s.raf = null; }
        },

        resume(canvas) {
            const s = canvas._slime || canvas._ac;
            if (!s || !s.paused) return;          // only resume a paused, running sim
            s.paused = false;
            if (reducedMotion()) return;          // stay on the single static frame
            if      (canvas._slime) this._slimeLoop(canvas);
            else if (canvas._ac)    this._acStart(canvas);
        },
    };
})();
