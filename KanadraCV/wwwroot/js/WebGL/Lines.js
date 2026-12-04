// ============================================================
// Lines.js
// ============================================================

window.WebGL = window.WebGL || {};

WebGL.Lines = {
    init(gl, starPositions, nearest) {
        const { compileShader, createProgram } = WebGL.Utils;

        const vertSrc = `#version 300 es
            precision mediump float;
            layout(location=0) in vec2 a_pos;
            layout(location=1) in vec4 a_color;
            out vec4 v_color;
            void main() {
                v_color = a_color;
                gl_Position = vec4(a_pos, 0.0, 1.0);
            }`;

        const fragSrc = `#version 300 es
            precision mediump float;
            in vec4 v_color;
            out vec4 fragColor;
            void main() {
                fragColor = v_color;
            }`;

        const prog = createProgram(
            gl,
            compileShader(gl, vertSrc, gl.VERTEX_SHADER),
            compileShader(gl, fragSrc, gl.FRAGMENT_SHADER)
        );

        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);

        const STAR_COUNT = starPositions.length / 2;
        const MAX_LINES = STAR_COUNT * 2;

        const posBuffer = gl.createBuffer();
        const colBuffer = gl.createBuffer();

        gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, MAX_LINES * 2 * 2 * 4, gl.DYNAMIC_DRAW);

        gl.bindBuffer(gl.ARRAY_BUFFER, colBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, MAX_LINES * 2 * 4 * 4, gl.DYNAMIC_DRAW);

        gl.bindVertexArray(vao);

        gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, colBuffer);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);

        return {
            prog,
            vao,
            posBuffer,
            colBuffer,
            nearest,
            starPositions,
            maxLines: MAX_LINES,
            // Scratch buffers reused every frame — allocating them per frame costs
            // ~46KB/frame of GC pressure at 60fps.
            linePos: new Float32Array(MAX_LINES * 2 * 2),
            lineCol: new Float32Array(MAX_LINES * 2 * 4)
        };
    },

    render(gl, lines, mouse) {
        const { smoothstep } = WebGL.Utils;
        const COLOR_NEAR = [0.84, 0.71, 1.0];
        const MAX_DISTANCE = 0.25;
        const FADE_DISTANCE = 0.15;

        const pos = lines.starPositions;
        const nearest = lines.nearest;

        const linePos = lines.linePos;
        const lineCol = lines.lineCol;

        const mouseX = mouse.x;
        const mouseY = mouse.y;
        let vertCount = 0;

        for (let i = 0; i < pos.length / 2 && vertCount < lines.maxLines * 2; i++) {
            const x1 = pos[i * 2], y1 = pos[i * 2 + 1];
            const u1 = x1 * 0.5 + 0.5, v1 = y1 * 0.5 + 0.5;
            const d1 = Math.hypot(u1 - mouseX, v1 - mouseY);
            if (d1 > MAX_DISTANCE) continue;

            for (let n = 0; n < 2; n++) {
                const j = nearest[i * 2 + n];
                if (j <= i || j < 0) continue;

                const x2 = pos[j * 2], y2 = pos[j * 2 + 1];
                const u2 = x2 * 0.5 + 0.5, v2 = y2 * 0.5 + 0.5;
                const d2 = Math.hypot(u2 - mouseX, v2 - mouseY);
                if (d2 > MAX_DISTANCE) continue;

                const avgD = (d1 + d2) * 0.5;
                const fade = 1.0 - smoothstep(0.0, FADE_DISTANCE, avgD);
                if (fade <= 0.0) continue;

                const vi = vertCount * 2;
                const ci = vertCount * 4;

                linePos[vi] = x1;
                linePos[vi + 1] = y1;
                linePos[vi + 2] = x2;
                linePos[vi + 3] = y2;

                for (let k = 0; k < 2; k++) {
                    const idx = ci + k * 4;
                    lineCol[idx] = COLOR_NEAR[0];
                    lineCol[idx + 1] = COLOR_NEAR[1];
                    lineCol[idx + 2] = COLOR_NEAR[2];
                    lineCol[idx + 3] = fade;
                }

                vertCount += 2;
                if (vertCount >= lines.maxLines * 2) break;
            }
        }

        if (vertCount > 0) {
            gl.useProgram(lines.prog);
            gl.bindVertexArray(lines.vao);

            gl.bindBuffer(gl.ARRAY_BUFFER, lines.posBuffer);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, linePos.subarray(0, vertCount * 2));

            gl.bindBuffer(gl.ARRAY_BUFFER, lines.colBuffer);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, lineCol.subarray(0, vertCount * 4));

            gl.drawArrays(gl.LINES, 0, vertCount);
        }
    }
};
