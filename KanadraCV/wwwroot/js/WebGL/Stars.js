// ============================================================
// Stars.js (real glow halo + brightness/size pulse)
// ============================================================

window.WebGL = window.WebGL || {};

WebGL.Stars = {
    init(gl, STAR_COUNT) {
        const { compileShader, createProgram } = WebGL.Utils;

        // Vertex shader
        const vertSrc = `#version 300 es
            precision mediump float;
            layout(location=0) in vec2 a_pos;
            out vec2 v_pos;
            flat out int v_id;
            void main() {
                v_pos = a_pos;
                v_id = gl_VertexID;
                gl_Position = vec4(a_pos, 0.0, 1.0);
                gl_PointSize = 25.0; // base size
            }`;

        // Fragment shader with proper radial glow falloff
        const fragSrc = `#version 300 es
            precision mediump float;
            in vec2 v_pos;
            flat in int v_id;
            uniform float u_time;
            out vec4 fragColor;

            void main() {
                // Compute radial distance from center
                vec2 p = gl_PointCoord - vec2(0.5);
                float dist = length(p);

                // Pulsing factor (unique per-star)
                float pulse = sin(u_time * 1.5 + float(v_id) * 7.123);
                float sizeScale = 1.0 + 0.15 * pulse;   // grows ±15%
                float intensity = 0.8 + 0.3 * pulse;    // brightness ±30%

                // True glow: smooth falloff to alpha 0
                // Base "core" sharpness and outer glow fade
                float core = exp(-pow(dist * 12.0 / sizeScale, 2.0));   // Gaussian core
                float halo = exp(-pow(dist * 12.0 / sizeScale, 2.0));    // broader outer glow

                // Weighted mix for nice falloff
                float glow = core * 0.85 + halo * 0.15;

                // Base star color (lavender-white)
                vec3 color = vec3(0.82, 0.78, 1.0);

                // Apply intensity and output with glow
                fragColor = vec4(color * intensity * glow, glow);
            }`;

        const prog = createProgram(
            gl,
            compileShader(gl, vertSrc, gl.VERTEX_SHADER),
            compileShader(gl, fragSrc, gl.FRAGMENT_SHADER)
        );

        // Generate star positions
        const positions = new Float32Array(STAR_COUNT * 2);
        for (let i = 0; i < STAR_COUNT; i++) {
            positions[i * 2] = Math.random() * 2 - 1;
            positions[i * 2 + 1] = Math.random() * 2 - 1;
        }

        // Buffer + VAO setup
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);

        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

        const uTime = gl.getUniformLocation(prog, "u_time");

        // --- Precompute nearest neighbors (for Lines.js)
        const nearest = new Int16Array(STAR_COUNT * 2);
        for (let i = 0; i < STAR_COUNT; i++) {
            let b1 = -1, b2 = -1, d1 = 1e9, d2 = 1e9;
            const xi = positions[i * 2], yi = positions[i * 2 + 1];
            for (let j = 0; j < STAR_COUNT; j++) {
                if (i === j) continue;
                const dx = xi - positions[j * 2];
                const dy = yi - positions[j * 2 + 1];
                const d = dx * dx + dy * dy;
                if (d < d1) { d2 = d1; b2 = b1; d1 = d; b1 = j; }
                else if (d < d2) { d2 = d; b2 = j; }
            }
            nearest[i * 2] = b1;
            nearest[i * 2 + 1] = b2;
        }

        return {
            prog,
            vao,
            positions,
            nearest,
            uTime,
            count: STAR_COUNT
        };
    },

    render(gl, stars, mouse, time) {
        gl.useProgram(stars.prog);
        gl.bindVertexArray(stars.vao);
        gl.uniform1f(stars.uTime, time * 0.001);
        gl.drawArrays(gl.POINTS, 0, stars.count);
    }
};
