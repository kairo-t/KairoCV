'use strict';
window.GraphViz = (() => {
    // ── Expression Parser ────────────────────────────────────────────────────

    function tokenize(src) {
        const toks = [];
        let i = 0;
        while (i < src.length) {
            if (/\s/.test(src[i])) { i++; continue; }
            if (/[0-9]/.test(src[i]) || (src[i] === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
                let n = '', dots = 0;
                while (i < src.length && /[0-9.]/.test(src[i])) {
                    if (src[i] === '.' && ++dots > 1) throw new Error(`Invalid number near '${n}.'`);
                    n += src[i++];
                }
                if (i < src.length && (src[i] === 'e' || src[i] === 'E')) {
                    n += src[i++];
                    if (i < src.length && (src[i] === '+' || src[i] === '-')) n += src[i++];
                    while (i < src.length && /[0-9]/.test(src[i])) n += src[i++];
                }
                toks.push({ t: 'n', v: parseFloat(n) });
            } else if (/[a-zA-Zπ_]/.test(src[i])) {
                let id = '';
                while (i < src.length && /[a-zA-Z0-9_π]/.test(src[i])) id += src[i++];
                toks.push({ t: 'id', v: id.toLowerCase() });
            } else if ('+-*/^(),'.includes(src[i])) {
                toks.push({ t: 'op', v: src[i++] });
            } else { i++; }
        }
        toks.push({ t: 'eof' });
        return toks;
    }

    function buildAst(toks) {
        let p = 0;
        const peek = () => toks[p];
        const eat  = (t, v) => {
            const tok = toks[p++];
            if (t && tok.t !== t) throw new Error(`Expected ${t}`);
            if (v !== undefined && tok.v !== v) throw new Error(`Expected '${v}'`);
            return tok;
        };
        // Forward refs are fine — closures capture the binding, not the value at define-time.
        // All consts are initialised before any of these are actually called.
        // Precedence (loosest→tightest): +- , */ , unary minus, ^ .
        // Unary minus binds LOOSER than ^ so -x^2 = -(x^2) (standard convention),
        // while the exponent recurses through unary so 2^-3 works and ^ stays right-assoc.
        function expr()  { let n = term();  while (peek().v==='+' || peek().v==='-') { const op=eat('op').v; n={op,l:n,r:term()};  } return n; }
        function term()  { let n = unary(); while (peek().v==='*' || peek().v==='/') { const op=eat('op').v; n={op,l:n,r:unary()}; } return n; }
        function unary() { if (peek().v==='-') { eat('op'); return {op:'neg',a:unary()}; } return powr(); }
        function powr()  { const b=prim();  if (peek().v==='^') { eat('op'); return {op:'^',l:b,r:unary()}; } return b; }
        function prim()  {
            const tok = peek();
            if (tok.t === 'n')  { eat('n');  return { n: tok.v }; }
            if (tok.t === 'id') {
                eat('id');
                const nm = tok.v;
                if (peek().v === '(') {
                    eat('op','('); const a1=expr(); let a2=null;
                    if (peek().v === ',') { eat('op',','); a2=expr(); }
                    eat('op',')');
                    return { fn:nm, a:a1, b:a2 };
                }
                if (nm==='pi'||nm==='π') return { n: Math.PI };
                if (nm==='e')            return { n: Math.E };
                if (nm==='tau')          return { n: 2*Math.PI };
                return { v: nm };
            }
            if (tok.v === '(') { eat('op','('); const n=expr(); eat('op',')'); return n; }
            throw new Error(`Unexpected token: ${tok.t} '${tok.v}'`);
        }
        const ast = expr();
        if (peek().t !== 'eof') throw new Error('Trailing tokens');
        return ast;
    }

    function evalNode(nd, vars) {
        if (nd.n !== undefined) return nd.n;
        if (nd.v !== undefined) {
            if (!(nd.v in vars)) throw new Error(`Unknown var: ${nd.v}`);
            return vars[nd.v];
        }
        if (nd.op === 'neg') return -evalNode(nd.a, vars);
        if (nd.fn) {
            const a = evalNode(nd.a, vars);
            const b = nd.b != null ? evalNode(nd.b, vars) : undefined;
            switch (nd.fn) {
                case 'sin':   return Math.sin(a);
                case 'cos':   return Math.cos(a);
                case 'tan':   return Math.tan(a);
                case 'asin':  return Math.asin(a);
                case 'acos':  return Math.acos(a);
                case 'atan':  return b!==undefined ? Math.atan2(a,b) : Math.atan(a);
                case 'atan2': return Math.atan2(a, b);
                case 'sinh':  return Math.sinh(a);
                case 'cosh':  return Math.cosh(a);
                case 'tanh':  return Math.tanh(a);
                case 'sqrt':  return Math.sqrt(a);
                case 'cbrt':  return Math.cbrt(a);
                case 'abs':   return Math.abs(a);
                case 'exp':   return Math.exp(a);
                case 'log': case 'ln': return Math.log(a);
                case 'log2':  return Math.log2(a);
                case 'log10': return Math.log10(a);
                case 'floor': return Math.floor(a);
                case 'ceil':  return Math.ceil(a);
                case 'round': return Math.round(a);
                case 'sign':  return Math.sign(a);
                case 'min':   return Math.min(a, b);
                case 'max':   return Math.max(a, b);
                case 'pow':   return Math.pow(a, b);
                case 'mod':   return a % b;
                default: throw new Error(`Unknown function: ${nd.fn}`);
            }
        }
        const l = evalNode(nd.l, vars), r = evalNode(nd.r, vars);
        switch (nd.op) {
            case '+': return l + r;
            case '-': return l - r;
            case '*': return l * r;
            case '/': return r === 0 ? NaN : l / r;
            case '^': return Math.pow(l, r);
        }
        throw new Error(`Unknown op: ${nd.op}`);
    }

    function compile(src) {
        try   { return { ast: buildAst(tokenize((src||'').trim())), err: null }; }
        catch (e) { return { ast: null, err: e.message }; }
    }

    function evalSafe(ast, vars) {
        try { const v = evalNode(ast, vars); return isFinite(v) ? v : NaN; }
        catch { return NaN; }
    }

    // ── WebGL Setup ──────────────────────────────────────────────────────────

    const VS = `#version 300 es
in vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }`;

    const FS = `#version 300 es
precision mediump float;
uniform vec4 u_col;
out vec4 fragColor;
void main() { fragColor = u_col; }`;

    function initGL(canvas) {
        const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, premultipliedAlpha: false });
        if (!gl) { console.error('[GV] WebGL2 not supported'); return null; }

        const vs = gl.createShader(gl.VERTEX_SHADER);
        const fs = gl.createShader(gl.FRAGMENT_SHADER);
        gl.shaderSource(vs, VS); gl.compileShader(vs);
        if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) { console.error('[GV] VS:', gl.getShaderInfoLog(vs)); return null; }
        gl.shaderSource(fs, FS); gl.compileShader(fs);
        if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) { console.error('[GV] FS:', gl.getShaderInfoLog(fs)); return null; }

        const prog = gl.createProgram();
        gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.error('[GV] Link:', gl.getProgramInfoLog(prog)); return null; }

        gl.useProgram(prog);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        const posLoc = gl.getAttribLocation(prog, 'a_pos');
        gl.enableVertexAttribArray(posLoc);
        gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

        const colLoc = gl.getUniformLocation(prog, 'u_col');
        return { gl, prog, vao, vbo, colLoc };
    }

    // ── World → Clip ─────────────────────────────────────────────────────────

    function w2c(s, wx, wy) {
        let x = wx, y = wy;
        if (s.reflectX) y = -y;
        if (s.reflectY) x = -x;
        x *= s.scaleX; y *= s.scaleY;
        x += s.shear * y;
        const a = -s.rotation * Math.PI / 180;
        const ca = Math.cos(a), sa = Math.sin(a);
        const rx = ca*x - sa*y, ry = sa*x + ca*y;
        const px = rx - s.panX, py = ry - s.panY;
        let q;
        if      (px >= 0 && py >= 0) q = s.zoomTR;
        else if (px <  0 && py >= 0) q = s.zoomTL;
        else if (px <  0 && py <  0) q = s.zoomBL;
        else                          q = s.zoomBR;
        return [(px * s.zoom * q) / (s.w * 0.5), (py * s.zoom * q) / (s.h * 0.5)];
    }

    // Inverse of w2c for one clip-space point, given the quadrant zoom q that
    // applies to it (the quadrant is determined by the point's clip-space signs).
    function c2w(s, cx, cy, q) {
        const px = cx * (s.w * 0.5) / (s.zoom * q);
        const py = cy * (s.h * 0.5) / (s.zoom * q);
        const rx = px + s.panX, ry = py + s.panY;
        const a = -s.rotation * Math.PI / 180;
        const ca = Math.cos(a), sa = Math.sin(a);
        let x =  ca * rx + sa * ry;
        let y = -sa * rx + ca * ry;
        x -= s.shear * y;
        x /= (Math.abs(s.scaleX) > 1e-6 ? s.scaleX : 1e-6);
        y /= (Math.abs(s.scaleY) > 1e-6 ? s.scaleY : 1e-6);
        if (s.reflectY) x = -x;
        if (s.reflectX) y = -y;
        return [x, y];
    }

    // World-space x interval that is (potentially) visible in the viewport.
    // Each quadrant zoom stretches its own quarter of the screen, so the viewport's
    // preimage is the union of four rectangles; its x-extremes lie on their corners.
    function visibleXRange(s) {
        const quads = [
            [s.zoomTR,  1,  1],
            [s.zoomTL, -1,  1],
            [s.zoomBL, -1, -1],
            [s.zoomBR,  1, -1],
        ];
        let min = Infinity, max = -Infinity;
        for (const [q, sx, sy] of quads) {
            for (const [cx, cy] of [[0, 0], [sx, 0], [0, sy], [sx, sy]]) {
                const [x] = c2w(s, cx, cy, q);
                if (x < min) min = x;
                if (x > max) max = x;
            }
        }
        return [min, max];
    }

    // ── Geometry ─────────────────────────────────────────────────────────────

    const GRID_R = 22;

    function buildCartGrid(s) {
        const v = [];
        for (let y = -GRID_R; y <= GRID_R; y++) {
            const [x1,y1]=w2c(s,-GRID_R,y), [x2,y2]=w2c(s,GRID_R,y);
            v.push(x1,y1,x2,y2);
        }
        for (let x = -GRID_R; x <= GRID_R; x++) {
            const [x1,y1]=w2c(s,x,-GRID_R), [x2,y2]=w2c(s,x,GRID_R);
            v.push(x1,y1,x2,y2);
        }
        return new Float32Array(v);
    }

    function buildPolarGrid(s) {
        const v = [];
        const SEG = 96;
        for (let r = 1; r <= 12; r++) {
            for (let i = 0; i < SEG; i++) {
                const a1=(i/SEG)*2*Math.PI, a2=((i+1)/SEG)*2*Math.PI;
                const [x1,y1]=w2c(s,r*Math.cos(a1),r*Math.sin(a1));
                const [x2,y2]=w2c(s,r*Math.cos(a2),r*Math.sin(a2));
                v.push(x1,y1,x2,y2);
            }
        }
        for (let deg = 0; deg < 360; deg += 30) {
            const rad = deg*Math.PI/180;
            const [x1,y1]=w2c(s,0,0), [x2,y2]=w2c(s,GRID_R*Math.cos(rad),GRID_R*Math.sin(rad));
            v.push(x1,y1,x2,y2);
        }
        return new Float32Array(v);
    }

    function buildAxes(s) {
        const v = [];
        const [xn,yn]=w2c(s,-GRID_R,0), [xp,yp]=w2c(s,GRID_R,0);
        v.push(xn,yn,xp,yp);
        const [xn2,yn2]=w2c(s,0,-GRID_R), [xp2,yp2]=w2c(s,0,GRID_R);
        v.push(xn2,yn2,xp2,yp2);
        for (let i = -20; i <= 20; i++) {
            if (i === 0) continue;
            const [t1x,t1y]=w2c(s,i,-0.18), [t2x,t2y]=w2c(s,i,0.18); v.push(t1x,t1y,t2x,t2y);
            const [t3x,t3y]=w2c(s,-0.18,i), [t4x,t4y]=w2c(s,0.18,i); v.push(t3x,t3y,t4x,t4y);
        }
        const [ax,ay]=w2c(s,GRID_R,0);
        v.push(ax,ay,...w2c(s,GRID_R-0.5, 0.22), ax,ay,...w2c(s,GRID_R-0.5,-0.22));
        const [bx,by]=w2c(s,0,GRID_R);
        v.push(bx,by,...w2c(s, 0.22,GRID_R-0.5), bx,by,...w2c(s,-0.22,GRID_R-0.5));
        return new Float32Array(v);
    }

    function buildCurve(s) {
        if (!s.fxAst) return null;
        const N = 1500;
        const verts = [];
        let prev = false;

        if (s.mode === 'cartesian') {
            // Sample the x interval actually visible under the CURRENT view transform
            // (pan/zoom, Scale X, rotation, quadrant zoom) — a pan/zoom-only domain
            // leaves the curve ending mid-screen once other transforms kick in.
            const [xa, xb] = visibleXRange(s);
            const pad = (xb - xa) * 0.05;
            const x0 = xa - pad, x1 = xb + pad;
            for (let i = 0; i <= N; i++) {
                const x = x0 + (x1 - x0) * (i / N);
                const y = evalSafe(s.fxAst, { x, t:x, theta:x });
                if (!isNaN(y) && Math.abs(y - s.panY) < 80) {
                    if (!prev) verts.push(NaN, NaN);
                    const [cx,cy] = w2c(s, x, y); verts.push(cx, cy);
                    prev = true;
                } else { prev = false; }
            }
        } else if (s.mode === 'polar') {
            for (let i = 0; i <= N; i++) {
                const theta = (i / N) * 4 * Math.PI;
                const r = evalSafe(s.fxAst, { theta, t:theta, x:theta, r:0 });
                if (!isNaN(r)) {
                    if (!prev) verts.push(NaN, NaN);
                    const [cx,cy] = w2c(s, r*Math.cos(theta), r*Math.sin(theta));
                    verts.push(cx, cy); prev = true;
                } else { prev = false; }
            }
        } else if (s.mode === 'parametric') {
            if (!s.fyAst) return null;
            for (let i = 0; i <= N; i++) {
                const t = s.tMin + (s.tMax - s.tMin) * (i / N);
                const wx = evalSafe(s.fxAst, { t, x:t, theta:t });
                const wy = evalSafe(s.fyAst, { t, x:t, theta:t });
                if (!isNaN(wx) && !isNaN(wy)) {
                    if (!prev) verts.push(NaN, NaN);
                    const [cx,cy] = w2c(s, wx, wy); verts.push(cx, cy);
                    prev = true;
                } else { prev = false; }
            }
        }
        return verts.length > 2 ? verts : null;
    }

    // ── Draw helpers ─────────────────────────────────────────────────────────

    function upload(gl, vbo, data) {
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW);
    }

    function drawLines(s, data, col) {
        if (!data || data.length < 4) return;
        const { gl, vbo, colLoc } = s;
        upload(gl, vbo, data);
        gl.uniform4fv(colLoc, col);
        gl.drawArrays(gl.LINES, 0, data.length / 2);
    }

    function drawStrip(s, raw, col) {
        if (!raw || raw.length < 4) return;
        const { gl, vbo, colLoc } = s;
        gl.uniform4fv(colLoc, col);
        let start = 0;
        while (start < raw.length && isNaN(raw[start])) start += 2;
        let i = start;
        while (i <= raw.length) {
            const atEnd = i >= raw.length;
            const brk   = !atEnd && (isNaN(raw[i]) || isNaN(raw[i+1]));
            if (atEnd || brk) {
                if (i - start >= 4) {
                    upload(gl, vbo, new Float32Array(raw.slice(start, i)));
                    gl.drawArrays(gl.LINE_STRIP, 0, (i - start) / 2);
                }
                start = i + 2;
                while (start < raw.length && isNaN(raw[start])) start += 2;
                i = atEnd ? raw.length + 1 : start;
            } else { i += 2; }
        }
    }

    // ── Render ───────────────────────────────────────────────────────────────

    function render(s) {
        if (!s || !s.gl) return;
        const { gl, prog, vao } = s;

        const w = s.canvas.offsetWidth  || s.canvas.clientWidth  || 800;
        const h = s.canvas.offsetHeight || s.canvas.clientHeight || 450;
        if (w !== s.canvas.width || h !== s.canvas.height) {
            s.canvas.width  = w;
            s.canvas.height = h;
        }
        s.w = w; s.h = h;

        gl.viewport(0, 0, w, h);
        gl.clearColor(0.02, 0.0, 0.04, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(prog);
        gl.bindVertexArray(vao);

        if (s.mode === 'polar') drawLines(s, buildPolarGrid(s), [0.35, 0.18, 0.55, 0.30]);
        else                    drawLines(s, buildCartGrid(s),  [0.35, 0.18, 0.55, 0.30]);

        drawLines(s, buildAxes(s), [0.55, 0.30, 0.88, 0.85]);
        drawStrip(s, buildCurve(s), [0.80, 0.50, 1.00, 1.00]);
    }

    // ── Events ───────────────────────────────────────────────────────────────

    function attachEvents(canvas, s) {
        let drag = false, lx = 0, ly = 0;
        canvas.addEventListener('mousedown', e => {
            if (e.button !== 0) return;
            drag = true; lx = e.clientX; ly = e.clientY;
            canvas.style.cursor = 'grabbing'; e.preventDefault();
        });
        canvas.addEventListener('mousemove', e => {
            if (!drag) return;
            s.panX -= (e.clientX - lx) / s.zoom;
            s.panY += (e.clientY - ly) / s.zoom;
            lx = e.clientX; ly = e.clientY;
            render(s);
        });
        const up = () => { drag = false; canvas.style.cursor = 'crosshair'; };
        canvas.addEventListener('mouseup',    up);
        canvas.addEventListener('mouseleave', up);
        canvas.addEventListener('wheel', e => {
            e.preventDefault();
            s.zoom = Math.max(8, Math.min(4000, s.zoom * (e.deltaY < 0 ? 1.12 : 0.89)));
            render(s);
        }, { passive: false });
        canvas.addEventListener('contextmenu', e => {
            e.preventDefault();
            s.panX = 0; s.panY = 0; s.zoom = 80;
            render(s);
        });
        let touch0 = null;
        canvas.addEventListener('touchstart', e => {
            if (e.touches.length === 1)
                touch0 = { x:e.touches[0].clientX, y:e.touches[0].clientY, px:s.panX, py:s.panY };
            e.preventDefault();
        }, { passive: false });
        canvas.addEventListener('touchmove', e => {
            if (e.touches.length === 1 && touch0) {
                s.panX = touch0.px - (e.touches[0].clientX - touch0.x) / s.zoom;
                s.panY = touch0.py + (e.touches[0].clientY - touch0.y) / s.zoom;
                render(s);
            }
            e.preventDefault();
        }, { passive: false });
        canvas.addEventListener('touchend', () => touch0 = null);
    }

    // ── Public API ───────────────────────────────────────────────────────────

    function getState(canvas) { return canvas._gv || null; }

    return {
        // Pure parser functions exposed for testing (additive — no runtime behaviour change).
        // compile(src) → { ast, err }; evalSafe(ast, vars) → number (NaN on error/non-finite).
        compile,
        evalSafe,

        init(canvas) {
            if (canvas._gv) return; // already initialised
            const ctx = initGL(canvas);
            if (!ctx) return;
            const s = {
                ...ctx,
                canvas,
                w: canvas.offsetWidth  || canvas.clientWidth  || 800,
                h: canvas.offsetHeight || canvas.clientHeight || 450,
                panX:0, panY:0, zoom:80, rotation:0,
                zoomTR:1, zoomTL:1, zoomBL:1, zoomBR:1,
                reflectX:false, reflectY:false, scaleX:1, scaleY:1, shear:0,
                mode:'cartesian',
                fxAst: compile('sin(x)').ast,
                fyAst: compile('cos(t)').ast,
                tMin:0, tMax:2*Math.PI,
            };
            canvas._gv = s;
            attachEvents(canvas, s);
            render(s);
        },

        destroy(canvas) { delete canvas._gv; },

        setFormula(canvas, fx, fy) {
            const s = getState(canvas); if (!s) return;
            s.fxAst = compile(fx || '').ast;
            if (fy != null) s.fyAst = compile(fy).ast;
            render(s);
        },

        setMode(canvas, mode) {
            const s = getState(canvas); if (!s) return;
            s.mode = mode; render(s);
        },

        updateView(canvas, p) {
            const s = getState(canvas); if (!s) return;
            Object.assign(s, p); render(s);
        },

        resetView(canvas) {
            const s = getState(canvas); if (!s) return;
            Object.assign(s, { panX:0, panY:0, zoom:80, rotation:0, zoomTR:1, zoomTL:1, zoomBL:1, zoomBR:1 });
            render(s);
        },

        updateTransforms(canvas, p) {
            const s = getState(canvas); if (!s) return;
            Object.assign(s, p); render(s);
        },

        resetTransforms(canvas) {
            const s = getState(canvas); if (!s) return;
            Object.assign(s, { reflectX:false, reflectY:false, scaleX:1, scaleY:1, shear:0 });
            render(s);
        },
    };
})();
