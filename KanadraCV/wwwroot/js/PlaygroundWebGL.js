// PlaygroundWebGL.js  –  self-contained starry-night renderer for the Playground page

window.PlaygroundWebGL = (function () {

    function reducedMotion() {
        return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }

    // ── Shader helpers ────────────────────────────────────────────────────────
    function compile(gl, src, type) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
            console.error('Shader error:', gl.getShaderInfoLog(s));
            gl.deleteShader(s); return null;
        }
        return s;
    }

    function link(gl, vert, frag) {
        const p = gl.createProgram();
        gl.attachShader(p, vert); gl.attachShader(p, frag);
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
            console.error('Program error:', gl.getProgramInfoLog(p)); return null;
        }
        return p;
    }

    // ── Stars ─────────────────────────────────────────────────────────────────
    function buildStars(gl, s) {
        const count = s.starCount;

        const vertSrc = `#version 300 es
            precision mediump float;
            layout(location=0) in vec2 a_pos;
            uniform float u_time;
            uniform float u_pointSize;
            uniform float u_pulseSpeed;
            uniform float u_pulseIntensity;
            out float v_scale;
            out float v_brightness;
            void main() {
                float pulse = sin(u_time * u_pulseSpeed + float(gl_VertexID) * 7.123);
                v_scale = 1.0 + u_pulseIntensity * pulse;
                v_brightness = 0.8 + u_pulseIntensity * 2.0 * pulse;
                gl_Position = vec4(a_pos, 0.0, 1.0);
                gl_PointSize = u_pointSize * v_scale;
            }`;

        const fragSrc = `#version 300 es
            precision mediump float;
            in float v_scale;
            in float v_brightness;
            uniform vec3 u_color;
            out vec4 fragColor;
            void main() {
                vec2 p = gl_PointCoord - vec2(0.5);
                float dist = length(p);
                float sc = max(v_scale, 0.01);
                float glow = exp(-pow(dist * 12.0 / sc, 2.0));
                fragColor = vec4(u_color * v_brightness * glow, glow);
            }`;

        const prog = link(gl, compile(gl, vertSrc, gl.VERTEX_SHADER), compile(gl, fragSrc, gl.FRAGMENT_SHADER));

        const pos = new Float32Array(count * 2);
        for (let i = 0; i < count; i++) {
            pos[i * 2]     = Math.random() * 2 - 1;
            pos[i * 2 + 1] = Math.random() * 2 - 1;
        }

        // Nearest-neighbor pairs (for constellation lines)
        const nearest = new Int16Array(count * 2);
        for (let i = 0; i < count; i++) {
            let b1 = -1, b2 = -1, d1 = 1e9, d2 = 1e9;
            const xi = pos[i * 2], yi = pos[i * 2 + 1];
            for (let j = 0; j < count; j++) {
                if (i === j) continue;
                const dx = xi - pos[j * 2], dy = yi - pos[j * 2 + 1];
                const d = dx * dx + dy * dy;
                if (d < d1) { d2 = d1; b2 = b1; d1 = d; b1 = j; }
                else if (d < d2) { d2 = d; b2 = j; }
            }
            nearest[i * 2] = b1; nearest[i * 2 + 1] = b2;
        }

        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

        return {
            prog, vao, pos, nearest, count,
            uTime:      gl.getUniformLocation(prog, 'u_time'),
            uSize:      gl.getUniformLocation(prog, 'u_pointSize'),
            uSpeed:     gl.getUniformLocation(prog, 'u_pulseSpeed'),
            uIntensity: gl.getUniformLocation(prog, 'u_pulseIntensity'),
            uColor:     gl.getUniformLocation(prog, 'u_color'),
        };
    }

    function drawStars(gl, stars, s, time) {
        gl.useProgram(stars.prog);
        gl.bindVertexArray(stars.vao);
        gl.uniform1f(stars.uTime,      time * 0.001);
        gl.uniform1f(stars.uSize,      s.starSize);
        gl.uniform1f(stars.uSpeed,     s.starPulseSpeed);
        gl.uniform1f(stars.uIntensity, s.starPulseIntensity);
        gl.uniform3f(stars.uColor,     s.starColorR, s.starColorG, s.starColorB);
        gl.drawArrays(gl.POINTS, 0, stars.count);
    }

    // ── Nebula ────────────────────────────────────────────────────────────────
    function buildNebula(gl) {
        const vertSrc = `#version 300 es
            precision mediump float;
            out vec2 v_uv;
            void main() {
                vec2 pos = vec2(
                    (gl_VertexID == 2) ? 3.0 : -1.0,
                    (gl_VertexID == 1) ? 3.0 : -1.0
                );
                v_uv = 0.5 * (pos + 1.0);
                gl_Position = vec4(pos, 0.0, 1.0);
            }`;

        const fragSrc = `#version 300 es
            precision mediump float;
            in vec2 v_uv;
            uniform float u_radius;
            uniform float u_feather;
            uniform float u_time;
            uniform vec2  u_centers[80];
            uniform vec3  u_colors[80];
            uniform float u_speeds[80];
            uniform float u_offsets[80];
            out vec4 fragColor;
            void main() {
                vec3 col = vec3(0.0);
                float alpha = 0.0;
                for (int i = 0; i < 80; i++) {
                    float t = u_time * u_speeds[i] + u_offsets[i];
                    float scale = 1.0 + 0.12 * sin(t);
                    vec2 delta = v_uv - u_centers[i];
                    delta.x *= 0.5;                           // 2:1 horizontal oval
                    float d = length(delta);
                    float r = u_radius * scale;
                    float a = 1.0 - smoothstep(r - u_feather, r, d);
                    col   += u_colors[i] * a;
                    alpha += a;
                }
                fragColor = vec4(clamp(col, 0.0, 1.0), alpha);
            }`;

        const prog = link(gl, compile(gl, vertSrc, gl.VERTEX_SHADER), compile(gl, fragSrc, gl.FRAGMENT_SHADER));

        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        gl.useProgram(prog);

        const centers = new Float32Array(80 * 2);
        const colors  = new Float32Array(80 * 3);
        const speeds  = new Float32Array(80);
        const offsets = new Float32Array(80);

        for (let i = 0; i < 80; i++) {
            centers[i * 2]     = Math.random();
            centers[i * 2 + 1] = Math.random();
            colors[i * 3]     = (80  + Math.random() * 80)  / 255;
            colors[i * 3 + 1] = (30  + Math.random() * 60)  / 255;
            colors[i * 3 + 2] = (100 + Math.random() * 120) / 255;
            speeds[i]  = 0.0125 + Math.random() * 0.05;
            offsets[i] = Math.random() * 6.2831;
        }

        const uCent = gl.getUniformLocation(prog, 'u_centers[0]');
        const uCol  = gl.getUniformLocation(prog, 'u_colors[0]');
        const uSpd  = gl.getUniformLocation(prog, 'u_speeds[0]');
        const uOff  = gl.getUniformLocation(prog, 'u_offsets[0]');
        gl.uniform2fv(uCent, centers);
        gl.uniform3fv(uCol,  colors);
        gl.uniform1fv(uSpd,  speeds);
        gl.uniform1fv(uOff,  offsets);

        return {
            prog, vao, centers, speeds, offsets,
            uRadius:  gl.getUniformLocation(prog, 'u_radius'),
            uFeather: gl.getUniformLocation(prog, 'u_feather'),
            uTime:    gl.getUniformLocation(prog, 'u_time'),
            uCent, uCol,
        };
    }

    function drawNebula(gl, neb, s, time) {
        gl.useProgram(neb.prog);
        gl.bindVertexArray(neb.vao);
        gl.uniform1f(neb.uRadius,  s.nebulaRadius);
        gl.uniform1f(neb.uFeather, s.nebulaFeather);
        for (let i = 0; i < 80; i++)
            neb.centers[i * 2 + 1] += 0.0001 * Math.sin(time * 0.001 + i);
        gl.uniform2fv(neb.uCent, neb.centers);
        gl.uniform1f(neb.uTime, time * 0.0025 * s.nebulaSpeed);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // ── Lines ─────────────────────────────────────────────────────────────────
    function buildLines(gl, stars) {
        const vertSrc = `#version 300 es
            precision mediump float;
            layout(location=0) in vec2 a_pos;
            layout(location=1) in vec4 a_color;
            out vec4 v_color;
            void main() { v_color = a_color; gl_Position = vec4(a_pos, 0.0, 1.0); }`;

        const fragSrc = `#version 300 es
            precision mediump float;
            in vec4 v_color;
            out vec4 fragColor;
            void main() { fragColor = v_color; }`;

        const prog = link(gl, compile(gl, vertSrc, gl.VERTEX_SHADER), compile(gl, fragSrc, gl.FRAGMENT_SHADER));
        const vao  = gl.createVertexArray();
        const MAX  = stars.count * 2;

        gl.bindVertexArray(vao);

        const posBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
        gl.bufferData(gl.ARRAY_BUFFER, MAX * 2 * 2 * 4, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

        const colBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
        gl.bufferData(gl.ARRAY_BUFFER, MAX * 2 * 4 * 4, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);

        return {
            prog, vao, posBuf, colBuf, maxLines: MAX, pos: stars.pos, nearest: stars.nearest,
            // Scratch buffers reused every frame instead of re-allocated (GC pressure).
            lPos: new Float32Array(MAX * 2 * 2),
            lCol: new Float32Array(MAX * 2 * 4),
        };
    }

    function smoothstep(e0, e1, x) {
        const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
        return t * t * (3 - 2 * t);
    }

    function drawLines(gl, lines, s, mouse) {
        const MAX_D  = s.lineMaxDistance;
        const FADE_D = s.lineFadeDistance;
        const COLOR  = [0.84, 0.71, 1.0];
        const lPos   = lines.lPos;
        const lCol   = lines.lCol;
        let   vc     = 0;
        const mx = mouse.x, my = mouse.y;
        const pos = lines.pos, near = lines.nearest;

        for (let i = 0; i < pos.length / 2 && vc < lines.maxLines * 2; i++) {
            const x1 = pos[i*2], y1 = pos[i*2+1];
            const d1 = Math.hypot(x1*0.5+0.5 - mx, y1*0.5+0.5 - my);
            if (d1 > MAX_D) continue;

            for (let n = 0; n < 2; n++) {
                const j = near[i*2+n];
                if (j <= i || j < 0) continue;
                const x2 = pos[j*2], y2 = pos[j*2+1];
                const d2 = Math.hypot(x2*0.5+0.5 - mx, y2*0.5+0.5 - my);
                if (d2 > MAX_D) continue;
                const fade = 1.0 - smoothstep(0, FADE_D, (d1+d2)*0.5);
                if (fade <= 0) continue;
                const vi = vc*2, ci = vc*4;
                lPos[vi]=x1; lPos[vi+1]=y1; lPos[vi+2]=x2; lPos[vi+3]=y2;
                for (let k = 0; k < 2; k++) {
                    lCol[ci+k*4]=COLOR[0]; lCol[ci+k*4+1]=COLOR[1]; lCol[ci+k*4+2]=COLOR[2]; lCol[ci+k*4+3]=fade;
                }
                vc += 2;
                if (vc >= lines.maxLines * 2) break;
            }
        }

        if (vc > 0) {
            gl.useProgram(lines.prog);
            gl.bindVertexArray(lines.vao);
            gl.bindBuffer(gl.ARRAY_BUFFER, lines.posBuf);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, lPos.subarray(0, vc*2));
            gl.bindBuffer(gl.ARRAY_BUFFER, lines.colBuf);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, lCol.subarray(0, vc*4));
            gl.drawArrays(gl.LINES, 0, vc);
        }
    }

    // ── Default settings ──────────────────────────────────────────────────────
    const DEFAULTS = {
        starCount:         480,
        starSize:          25.0,
        starPulseSpeed:    1.5,
        starPulseIntensity: 0.15,
        starColorR:        0.82,
        starColorG:        0.78,
        starColorB:        1.0,
        nebulaRadius:      0.21,
        nebulaFeather:     0.90,
        nebulaSpeed:       1.0,
        lineMaxDistance:   0.25,
        lineFadeDistance:  0.15,
    };

    // ── Public API ────────────────────────────────────────────────────────────
    return {
        init(canvas, userSettings) {
            const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: false });
            if (!gl) { console.error('WebGL2 not supported'); return; }

            gl.enable(gl.BLEND);
            canvas.width  = canvas.clientWidth  || canvas.offsetWidth;
            canvas.height = canvas.clientHeight || canvas.offsetHeight;

            const s      = Object.assign({}, DEFAULTS, userSettings);
            const stars  = buildStars(gl, s);
            const nebula = buildNebula(gl);
            const lines  = buildLines(gl, stars);

            canvas._pg      = { gl, stars, nebula, lines, s };
            canvas._pgMouse = { x: 0.5, y: 0.5 };

            canvas.addEventListener('mousemove', e => {
                const r = canvas.getBoundingClientRect();
                canvas._pgMouse.x = (e.clientX - r.left)  / r.width;
                canvas._pgMouse.y = 1.0 - (e.clientY - r.top) / r.height;
            });
            canvas.addEventListener('mouseleave', () => {
                canvas._pgMouse = { x: -1, y: -1 };   // hide lines when cursor leaves
            });

            const ro = new ResizeObserver(() => {
                canvas.width  = canvas.clientWidth;
                canvas.height = canvas.clientHeight;
                gl.viewport(0, 0, canvas.width, canvas.height);
            });
            ro.observe(canvas);
            canvas._pgRO = ro;
        },

        startRenderLoop(canvas) {
            const renderFrame = (time) => {
                const state = canvas._pg;
                if (!state) return;
                const { gl, stars, nebula, lines, s } = state;

                gl.viewport(0, 0, canvas.width, canvas.height);
                gl.clearColor(0.039, 0.0, 0.02, 1.0);
                gl.clear(gl.COLOR_BUFFER_BIT);

                gl.blendEquationSeparate(gl.FUNC_ADD, gl.FUNC_ADD);
                gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
                drawNebula(gl, nebula, s, time);

                gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
                drawStars(gl, stars, s, time);

                drawLines(gl, lines, s, canvas._pgMouse);
            };

            // Reduced motion: render a single static frame, never animate.
            if (reducedMotion()) { renderFrame(performance.now()); return; }

            const loop = (time) => {
                const state = canvas._pg;
                if (!state || state.paused) return;
                renderFrame(time);
                canvas._pgRaf = requestAnimationFrame(loop);
            };
            canvas._pgRaf = requestAnimationFrame(loop);
        },

        // ── Pause/resume the render loop for hidden tabs ─────────────────
        pause(canvas) {
            if (!canvas._pg || canvas._pg.paused) return;
            canvas._pg.paused = true;
            if (canvas._pgRaf) { cancelAnimationFrame(canvas._pgRaf); canvas._pgRaf = null; }
        },

        resume(canvas) {
            if (!canvas._pg || !canvas._pg.paused) return;   // only resume a paused loop
            canvas._pg.paused = false;
            this.startRenderLoop(canvas);                    // no-op extra frame under reduced motion
        },

        // Prefer fullscreen over pixel capture (WebGL buffers aren't preserved).
        goFullscreen(canvas) {
            if (canvas && canvas.requestFullscreen) canvas.requestFullscreen().catch(() => {});
        },

        // Call this whenever a slider changes
        updateSettings(canvas, newSettings) {
            const state = canvas._pg;
            if (!state) return;
            const prevCount = state.s.starCount;
            Object.assign(state.s, newSettings);

            // Rebuild stars + lines only when count changes
            if (newSettings.starCount !== undefined && newSettings.starCount !== prevCount) {
                if (canvas._pgRaf) cancelAnimationFrame(canvas._pgRaf);
                state.stars = buildStars(state.gl, state.s);
                state.lines = buildLines(state.gl, state.stars);
                this.startRenderLoop(canvas);
            }
        },

        destroy(canvas) {
            if (canvas._pgRaf) cancelAnimationFrame(canvas._pgRaf);
            if (canvas._pgRO)  canvas._pgRO.disconnect();
            canvas._pg = null;
        }
    };
})();
