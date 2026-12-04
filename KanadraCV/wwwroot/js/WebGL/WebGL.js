// ============================================================
// WebGL.js (main entry - per-pass blending to prevent gray stars)
// ============================================================

window.WebGL = window.WebGL || {};

WebGL.reducedMotion = function () {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
};

WebGL.init = function (canvas) {
    // Keep premultipliedAlpha: false since shaders output non-premultiplied colors
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: false });
    if (!gl) {
        // GPU-blocklisted / ancient browsers: degrade to a plain dark backdrop.
        console.warn("WebGL2 not supported — background effects disabled.");
        canvas.style.background = "#0a0005";
        return;
    }

    // Enable blending once; we'll switch blend funcs per pass in the render loop
    gl.enable(gl.BLEND);

    // Size + resize handling
    WebGL.Utils.resizeCanvas(canvas);
    WebGL.Utils.bindResizeHandler(canvas);

    // Create render modules
    const nebula = WebGL.Nebula.init(gl, canvas);
    const stars = WebGL.Stars.init(gl, 480);
    const lines = WebGL.Lines.init(gl, stars.positions, stars.nearest);

    // Stash state on the canvas for easy access
    canvas._gl = gl;
    canvas._nebula = nebula;
    canvas._stars = stars;
    canvas._lines = lines;
    canvas._mouse = { x: 0.5, y: 0.5 };

    // Mouse tracking in UV space (0..1)
    window.addEventListener("mousemove", e => {
        canvas._mouse.x = e.clientX / window.innerWidth;
        canvas._mouse.y = 1.0 - (e.clientY / window.innerHeight);
    });
};

WebGL.startRenderLoop = function (canvas) {
    const gl = canvas._gl;
    if (!gl) return; // init failed (no WebGL2)

    const renderFrame = (time) => {
        // Viewport + clear
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0.0, 0.0, 0.0, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT);

        // ------------------------------------------------------------
        // PASS 1: Nebula (standard alpha compositing over clear)
        // ------------------------------------------------------------
        // We want nebulas to layer softly into the background.
        gl.blendEquationSeparate(gl.FUNC_ADD, gl.FUNC_ADD);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        WebGL.Nebula.render(gl, canvas._nebula, canvas.width, canvas.height, time);

        // ------------------------------------------------------------
        // PASS 2: Stars (additive glow so dim stars don't gray out)
        // ------------------------------------------------------------
        // Additive RGB keeps stars glowing over bright nebula colors.
        // Alpha channel still uses normal dst alpha to avoid runaway accumulation.
        gl.blendEquationSeparate(gl.FUNC_ADD, gl.FUNC_ADD);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        WebGL.Stars.render(gl, canvas._stars, canvas._mouse, time);

        // ------------------------------------------------------------
        // PASS 3: Constellation lines (also additive for subtle glow)
        // ------------------------------------------------------------
        gl.blendEquationSeparate(gl.FUNC_ADD, gl.FUNC_ADD);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        WebGL.Lines.render(gl, canvas._lines, canvas._mouse);
    };

    // Reduced motion: render a single static frame, never animate (mirrors PlaygroundWebGL).
    if (WebGL.reducedMotion()) { renderFrame(performance.now()); return; }

    const loop = (time) => {
        renderFrame(time);
        requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
};
