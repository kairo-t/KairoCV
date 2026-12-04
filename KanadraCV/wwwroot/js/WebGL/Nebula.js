// ============================================================
// Nebula.js (2× horizontal stretch per blob, not tied to aspect)
// ============================================================

window.WebGL = window.WebGL || {};

WebGL.Nebula = {
    init(gl, canvas) {
        const { compileShader, createProgram } = WebGL.Utils;

        // Vertex Shader — full-screen triangle (unchanged)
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

        // Fragment Shader — decoupled from screen aspect, adds oval scaling
        const fragSrc = `#version 300 es
            precision mediump float;
            in vec2 v_uv;
            uniform float u_radius;
            uniform float u_feather;
            uniform vec2 u_centers[80];
            uniform vec3 u_colors[80];
            uniform vec2 u_resolution;
            uniform float u_time;
            uniform float u_speeds[80];
            uniform float u_offsets[80];
            out vec4 fragColor;

            void main() {
                vec3 color = vec3(0.0);
                float alpha = 0.0;

                // Screen-space UV (0..1)
                vec2 uv = v_uv;

                for (int i = 0; i < 80; i++) {
                    vec2 c = u_centers[i];
                    float t = u_time * u_speeds[i] + u_offsets[i];
                    float scale = 1.0 + 0.12 * sin(t); // ±12% modulation

                    // Apply 2:1 horizontal stretch — ovals rather than circles
                    vec2 delta = uv - c;
                    delta.x *= 0.5; // 2× wider than tall (horizontal compression)

                    float d = length(delta);
                    float radius = u_radius * scale;
                    float a = 1.0 - smoothstep(radius - u_feather, radius, d);

                    color += u_colors[i] * a;
                    alpha += a;
                }

                color = clamp(color, 0.0, 1.0);
                fragColor = vec4(color, alpha);
            }`;

        const prog = createProgram(
            gl,
            compileShader(gl, vertSrc, gl.VERTEX_SHADER),
            compileShader(gl, fragSrc, gl.FRAGMENT_SHADER)
        );

        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);

        // Uniforms
        const uRad = gl.getUniformLocation(prog, "u_radius");
        const uFea = gl.getUniformLocation(prog, "u_feather");
        const uCent = gl.getUniformLocation(prog, "u_centers[0]");
        const uCol = gl.getUniformLocation(prog, "u_colors[0]");
        const uRes = gl.getUniformLocation(prog, "u_resolution");
        const uTime = gl.getUniformLocation(prog, "u_time");
        const uSpeeds = gl.getUniformLocation(prog, "u_speeds[0]");
        const uOffsets = gl.getUniformLocation(prog, "u_offsets[0]");

        gl.useProgram(prog);
        gl.uniform1f(uRad, 0.21);
        gl.uniform1f(uFea, 0.90);

        const centers = new Float32Array(80 * 2);
        const colors = new Float32Array(80 * 3);
        const speeds = new Float32Array(80);
        const offsets = new Float32Array(80);

        for (let i = 0; i < 80; i++) {
            centers[i * 2] = Math.random();
            centers[i * 2 + 1] = Math.random();

            const r = (80 + Math.random() * (160 - 80)) / 255;
            const g = (30 + Math.random() * (90 - 30)) / 255;
            const b = (100 + Math.random() * (220 - 100)) / 255;
            colors[i * 3] = r;
            colors[i * 3 + 1] = g;
            colors[i * 3 + 2] = b;

            speeds[i] = 0.0125 + Math.random() * 0.05;
            offsets[i] = Math.random() * 6.2831; // 0..2π
        }

        gl.uniform2fv(uCent, centers);
        gl.uniform3fv(uCol, colors);
        gl.uniform1fv(uSpeeds, speeds);
        gl.uniform1fv(uOffsets, offsets);
        gl.uniform2f(uRes, canvas.width, canvas.height);

        return {
            prog, vao,
            uRad, uFea, uCent, uCol, uRes, uTime, uSpeeds, uOffsets,
            centers, colors, speeds, offsets
        };
    },

    render(gl, nebula, width, height, time) {
        gl.useProgram(nebula.prog);
        gl.bindVertexArray(nebula.vao);

        // Gentle drift
        for (let i = 0; i < 80; i++)
            nebula.centers[i * 2 + 1] += 0.0001 * Math.sin(time * 0.001 + i);

        gl.uniform2fv(nebula.uCent, nebula.centers);
        gl.uniform2f(nebula.uRes, width, height);
        gl.uniform1f(nebula.uTime, time * 0.0025);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
};
