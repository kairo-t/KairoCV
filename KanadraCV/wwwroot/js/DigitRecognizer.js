// DigitRecognizer.js  –  loads a pre-trained MNIST CNN and runs it on a draw canvas

window.DigitRecognizer = (function () {
    'use strict';

    const IMAGE_H = 28, IMAGE_W = 28, IMAGE_SIZE = 784;
    const MODEL_URL = '/models/mnist/model.json';
    const TFJS_URL  = 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4/dist/tf.min.js';

    // ── Module state ──────────────────────────────────────────────────────────
    let _model      = null;
    let _dotnet     = null;
    let _drawing    = false;
    let _lastX = 0, _lastY = 0;
    let _brushSize  = 14;
    let _previewCtx = null;
    let _tfPromise  = null;

    // ── Lazy-load TensorFlow.js (kept off every other page until this demo opens)
    function ensureTf() {
        if (window.tf)   return Promise.resolve(true);
        if (_tfPromise)  return _tfPromise;
        _tfPromise = new Promise(resolve => {
            const s = document.createElement('script');
            s.src   = TFJS_URL;
            s.async = true;
            // Clear the cached promise on failure so a later attempt can retry
            // (a transient CDN hiccup shouldn't disable the demo until reload).
            s.onload  = () => { if (!window.tf) _tfPromise = null; resolve(!!window.tf); };
            s.onerror = () => { console.warn('DigitRecognizer: TF.js failed to load from', TFJS_URL); _tfPromise = null; resolve(false); };
            document.head.appendChild(s);
        });
        return _tfPromise;
    }

    // ── Drawing canvas ────────────────────────────────────────────────────────
    function setupCanvas(canvas) {
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        function getPos(e) {
            const r = canvas.getBoundingClientRect();
            const s = e.touches ? e.touches[0] : e;
            return [(s.clientX - r.left) * (canvas.width  / r.width),
                    (s.clientY - r.top)  * (canvas.height / r.height)];
        }

        function startStroke(e) {
            e.preventDefault();
            _drawing = true;
            [_lastX, _lastY] = getPos(e);
            ctx.beginPath();
            ctx.arc(_lastX, _lastY, _brushSize / 2, 0, Math.PI * 2);
            ctx.fillStyle = '#fff';
            ctx.fill();
        }

        function continueStroke(e) {
            e.preventDefault();
            if (!_drawing) return;
            const [x, y] = getPos(e);
            ctx.strokeStyle = '#fff';
            ctx.lineWidth   = _brushSize;
            ctx.lineCap     = 'round';
            ctx.lineJoin    = 'round';
            ctx.beginPath();
            ctx.moveTo(_lastX, _lastY);
            ctx.lineTo(x, y);
            ctx.stroke();
            [_lastX, _lastY] = [x, y];
        }

        function endStroke(e) {
            if (e && e.preventDefault) e.preventDefault();
            if (!_drawing) return;
            _drawing = false;
            if (_model) runPredict(canvas);
        }

        canvas.addEventListener('mousedown',  startStroke);
        canvas.addEventListener('mousemove',  continueStroke);
        canvas.addEventListener('mouseup',    endStroke);
        canvas.addEventListener('mouseleave', endStroke);
        canvas.addEventListener('touchstart', startStroke,    { passive: false });
        canvas.addEventListener('touchmove',  continueStroke, { passive: false });
        canvas.addEventListener('touchend',   endStroke,      { passive: false });
    }

    // ── Prediction ────────────────────────────────────────────────────────────
    // Real MNIST preprocessing: digits in MNIST are bounding-box cropped, scaled to
    // fit a 20×20 box, then centred by intensity centre-of-mass inside a 28×28 frame.
    // Replicating that here is what makes live accuracy match the training distribution.
    function runPredict(canvas) {
        if (!_model || !_dotnet || !window.tf) return;

        const W = canvas.width, H = canvas.height;
        const src = canvas.getContext('2d').getImageData(0, 0, W, H).data;

        // 1. Bounding box of inked pixels (white-on-black → intensity = red channel)
        const INK = 24;
        let minX = W, minY = H, maxX = -1, maxY = -1;
        for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
                if (src[(y * W + x) * 4] > INK) {
                    if (x < minX) minX = x; if (x > maxX) maxX = x;
                    if (y < minY) minY = y; if (y > maxY) maxY = y;
                }
            }
        }
        if (maxX < 0) return;                       // nothing drawn — skip prediction

        const cw = maxX - minX + 1, ch = maxY - minY + 1;

        // 2. Scale the crop to fit a 20×20 box, preserving aspect ratio
        const scale = 20 / Math.max(cw, ch);
        const newW  = Math.max(1, Math.round(cw * scale));
        const newH  = Math.max(1, Math.round(ch * scale));

        const fit  = document.createElement('canvas');
        fit.width  = newW; fit.height = newH;
        const fctx = fit.getContext('2d');
        fctx.imageSmoothingEnabled = true;
        fctx.drawImage(canvas, minX, minY, cw, ch, 0, 0, newW, newH);

        // 3. Paste the 20×20 digit centred into a 28×28 frame
        const c28    = document.createElement('canvas');
        c28.width    = IMAGE_W; c28.height = IMAGE_H;
        const c28ctx = c28.getContext('2d');
        c28ctx.fillStyle = '#000';
        c28ctx.fillRect(0, 0, IMAGE_W, IMAGE_H);
        c28ctx.drawImage(fit, Math.floor((IMAGE_W - newW) / 2), Math.floor((IMAGE_H - newH) / 2));

        // 4. Intensity-weighted centre of mass → shift so it lands on (14,14)
        const probe = c28ctx.getImageData(0, 0, IMAGE_W, IMAGE_H).data;
        let sum = 0, sx = 0, sy = 0;
        for (let y = 0; y < IMAGE_H; y++) {
            for (let x = 0; x < IMAGE_W; x++) {
                const v = probe[(y * IMAGE_W + x) * 4];
                sum += v; sx += v * x; sy += v * y;
            }
        }

        let imgData;
        if (sum > 0) {
            const comX = sx / sum, comY = sy / sum;
            const dx = Math.round(IMAGE_W / 2 - comX), dy = Math.round(IMAGE_H / 2 - comY);
            const cf    = document.createElement('canvas');
            cf.width    = IMAGE_W; cf.height = IMAGE_H;
            const cfctx = cf.getContext('2d');
            cfctx.fillStyle = '#000';
            cfctx.fillRect(0, 0, IMAGE_W, IMAGE_H);
            cfctx.drawImage(c28, dx, dy);
            imgData = cfctx.getImageData(0, 0, IMAGE_W, IMAGE_H);
        } else {
            imgData = c28ctx.getImageData(0, 0, IMAGE_W, IMAGE_H);
        }

        // 5. Preview shows the ACTUAL preprocessed network input
        if (_previewCtx) _previewCtx.putImageData(imgData, 0, 0);

        // 6. Feed 28×28 grayscale (/255) to the model
        tf.tidy(() => {
            const pixels = new Float32Array(IMAGE_SIZE);
            for (let i = 0; i < IMAGE_SIZE; i++) pixels[i] = imgData.data[i * 4] / 255;
            const probs = Array.from(_model.predict(tf.tensor4d(pixels, [1, IMAGE_H, IMAGE_W, 1])).dataSync());
            _dotnet.invokeMethodAsync('OnPrediction', probs.indexOf(Math.max(...probs)), probs);
        });
    }

    // Lazy-load TF.js, then the model, and report the outcome to Blazor.
    // Shared by init() and retry() — ensureTf() clears its cached promise on
    // failure, so a retry after a CDN hiccup genuinely re-attempts the load.
    async function loadModelAndReport() {
        const tfReady = await ensureTf();
        if (!tfReady || !window.tf) {
            await _dotnet.invokeMethodAsync('OnModelStatus', 'not-found');
            return;
        }

        try {
            _model = await tf.loadLayersModel(MODEL_URL);
            await _dotnet.invokeMethodAsync('OnModelStatus', 'ready');
        } catch (e) {
            console.warn('DigitRecognizer: model not found at', MODEL_URL);
            await _dotnet.invokeMethodAsync('OnModelStatus', 'not-found');
        }
    }

    // ── Public API ────────────────────────────────────────────────────────────
    return {
        async init(canvas, previewCanvas, dotnetRef) {
            _dotnet     = dotnetRef;
            _previewCtx = previewCanvas ? previewCanvas.getContext('2d') : null;
            setupCanvas(canvas);

            if (_previewCtx) {
                _previewCtx.fillStyle = '#000';
                _previewCtx.fillRect(0, 0, IMAGE_W, IMAGE_H);
            }

            // Reuse model if page was revisited
            if (_model) {
                await dotnetRef.invokeMethodAsync('OnModelStatus', 'ready');
                return;
            }

            // Lazy-load TensorFlow.js only now that the demo is open
            await loadModelAndReport();
        },

        // Re-attempt the TF.js + model load without re-binding canvas handlers.
        async retry() {
            if (!_dotnet || _model) return;
            await _dotnet.invokeMethodAsync('OnModelStatus', 'loading');
            await loadModelAndReport();
        },

        clearCanvas(canvas) {
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#000';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            if (_previewCtx) {
                _previewCtx.fillStyle = '#000';
                _previewCtx.fillRect(0, 0, IMAGE_W, IMAGE_H);
            }
            if (_dotnet) _dotnet.invokeMethodAsync('OnPrediction', -1, new Array(10).fill(0));
        },

        setBrushSize(size) { _brushSize = size; },
        hasModel()         { return _model !== null; },
    };
})();
