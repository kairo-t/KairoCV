// ============================================================
// Utils.js
// ============================================================

window.WebGL = window.WebGL || {};

WebGL.Utils = {
    compileShader(gl, source, type) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            console.error("Shader compile failed:", gl.getShaderInfoLog(shader));
            gl.deleteShader(shader);
            return null;
        }
        return shader;
    },

    createProgram(gl, vert, frag) {
        const program = gl.createProgram();
        gl.attachShader(program, vert);
        gl.attachShader(program, frag);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            console.error("Program link failed:", gl.getProgramInfoLog(program));
            gl.deleteProgram(program);
            return null;
        }
        return program;
    },

    smoothstep(edge0, edge1, x) {
        const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
        return t * t * (3 - 2 * t);
    },

    resizeCanvas(canvas) {
        const width = window.innerWidth;
        const height = window.innerHeight;
        canvas.style.width = width + "px";
        canvas.style.height = height + "px";
        canvas.width = width;
        canvas.height = height;
        const gl = canvas.getContext("webgl2");
        if (gl) gl.viewport(0, 0, width, height);
    },

    bindResizeHandler(canvas) {
        window.addEventListener("resize", () => WebGL.Utils.resizeCanvas(canvas));
    }
};

// Compatibility exports for Blazor
WebGL.resizeCanvas = WebGL.Utils.resizeCanvas;
WebGL.bindResizeHandler = WebGL.Utils.bindResizeHandler;
