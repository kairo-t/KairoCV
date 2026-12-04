// Interop for the NeedleFinder demo (/demos/needlefinder): draws the score strip, one cell per 1,024-token chunk,
// coloured on a one-hue sequential ramp (dark = 0, light = the top score), and reports hovers and clicks.
// With more chunks than pixels (the 1M-token haystack has 2,047) each pixel column shows the highest score it covers.
window.NeedleFinder = (() => {
    // Sequential blue, dark surface: from near the surface (0) to the lightest step (1).
    const RAMP = ['#1b2230', '#0e3d7e', '#0f4a96', '#1757ac', '#1b64be', '#2370cd', '#257de0', '#338ced', '#519ced', '#6aabf1', '#84b9f3', '#9dc8f7', '#b6d5f8', '#cce3fd'];
    const rgb = RAMP.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));

    function color(v) {
        const x = Math.max(0, Math.min(1, v)) * (rgb.length - 1);
        const i = Math.floor(x), f = x - i;
        const a = rgb[i], b = rgb[Math.min(i + 1, rgb.length - 1)];
        return `rgb(${a.map((c, k) => Math.round(c + (b[k] - c) * f)).join(',')})`;
    }

    const state = new WeakMap();

    function draw(canvas) {
        const s = state.get(canvas);
        if (!s) return;
        const dpr = window.devicePixelRatio || 1;
        const w = canvas.clientWidth, h = canvas.clientHeight;
        if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const n = s.scores.length;
        const max = s.scale > 0 ? s.scale : 1;
        const shown = Math.floor(n * s.progress);
        const stripH = h - 18;
        if (n <= w / 2) {
            const cw = w / n;
            for (let i = 0; i < n; i++) {
                ctx.fillStyle = i < shown ? color(s.scores[i] / max) : '#23262d';
                // a 1px surface gap between cells keeps them countable
                ctx.fillRect(i * cw, 0, Math.max(1, cw - 1), stripH);
            }
        } else {
            for (let x = 0; x < w; x++) {
                const a = Math.floor(x / w * n), b = Math.max(a + 1, Math.floor((x + 1) / w * n));
                let m = -1;
                for (let i = a; i < b && i < shown; i++) m = Math.max(m, s.scores[i]);
                ctx.fillStyle = m < 0 ? '#23262d' : color(m / max);
                ctx.fillRect(x, 0, 1, stripH);
            }
        }

        const cx = i => (i + 0.5) / n * w;
        // Ground truth under the strip: ▲ the answer, ◇ a decoy, • a fact needed along the way.
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.font = '11px system-ui, sans-serif';
        for (const i of s.needed) { ctx.fillStyle = '#c9cfdb'; ctx.beginPath(); ctx.arc(cx(i), stripH + 8, 2.5, 0, Math.PI * 2); ctx.fill(); }
        for (const i of s.decoys) {
            ctx.strokeStyle = '#9c9c9c'; ctx.lineWidth = 1.5; ctx.beginPath();
            const x = cx(i), y = stripH + 8;
            ctx.moveTo(x, y - 5); ctx.lineTo(x + 4, y); ctx.lineTo(x, y + 5); ctx.lineTo(x - 4, y); ctx.closePath(); ctx.stroke();
        }
        for (const i of s.gold) {
            ctx.fillStyle = '#efefef'; ctx.beginPath();
            const x = cx(i), y = stripH + 3;
            ctx.moveTo(x, y); ctx.lineTo(x + 5, y + 10); ctx.lineTo(x - 5, y + 10); ctx.closePath(); ctx.fill();
        }

        if (s.selected >= 0) {
            const cw = Math.max(3, w / n);
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2;
            ctx.strokeRect(cx(s.selected) - cw / 2 + 1, 1, cw - 2, stripH - 2);
        }
        if (s.hover >= 0) {
            const cw = Math.max(3, w / n);
            ctx.strokeStyle = 'rgba(255,255,255,0.6)';
            ctx.lineWidth = 1;
            ctx.strokeRect(cx(s.hover) - cw / 2 + 0.5, 0.5, cw - 1, stripH - 1);
        }
    }

    function indexAt(canvas, clientX) {
        const s = state.get(canvas);
        const r = canvas.getBoundingClientRect();
        const n = s.scores.length;
        const x = (clientX - r.left) / r.width;
        if (n <= r.width / 2) return Math.max(0, Math.min(n - 1, Math.floor(x * n)));
        // Snap to the highest-scoring chunk under the pointer, so a 1-pixel needle can be hit.
        const a = Math.floor(x * n), b = Math.max(a + 1, Math.floor((x + 1 / r.width) * n));
        let best = a;
        for (let i = a; i < b && i < n; i++) if (s.scores[i] > s.scores[best]) best = i;
        return Math.max(0, Math.min(n - 1, best));
    }

    return {
        attach(canvas, tooltip, dotnet) {
            const s = { scores: [], scale: 1, gold: [], decoys: [], needed: [], selected: -1, hover: -1, progress: 1, label: '', raw: false, tokens: 0, timer: 0 };
            state.set(canvas, s);
            canvas.addEventListener('mousemove', e => {
                if (!s.scores.length) return;
                const i = indexAt(canvas, e.clientX);
                s.hover = i;
                draw(canvas);
                const v = s.scores[i];
                const from = i * 512, to = Math.min(s.tokens, from + 1024);
                const tag = s.gold.includes(i) ? ' · holds the answer' : s.decoys.includes(i) ? ' · holds a decoy' : s.needed.includes(i) ? ' · holds a needed fact' : '';
                tooltip.innerHTML = `<strong>Chunk ${i + 1}</strong> of ${s.scores.length}${tag}<br>${s.label}: <strong>${s.raw ? v.toFixed(2) : v.toFixed(3)}</strong><br>tokens ${from.toLocaleString()}–${to.toLocaleString()}`;
                const r = canvas.getBoundingClientRect();
                const px = (i + 0.5) / s.scores.length * r.width;
                tooltip.style.left = `${Math.max(70, Math.min(r.width - 70, px))}px`;
                tooltip.hidden = false;
            });
            canvas.addEventListener('mouseleave', () => { s.hover = -1; tooltip.hidden = true; draw(canvas); });
            canvas.addEventListener('click', e => {
                if (!s.scores.length) return;
                dotnet.invokeMethodAsync('OnChunkClick', indexAt(canvas, e.clientX));
            });
            new ResizeObserver(() => draw(canvas)).observe(canvas);
        },

        /** Sets the data; with animate the strip fills left to right like a scan. */
        update(canvas, data, animate) {
            const s = state.get(canvas);
            if (!s) return;
            Object.assign(s, data);
            cancelAnimationFrame(s.timer);
            if (!animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                s.progress = 1;
                draw(canvas);
                return;
            }
            const start = performance.now(), duration = 900;
            const step = now => {
                s.progress = Math.min(1, (now - start) / duration);
                draw(canvas);
                if (s.progress < 1) s.timer = requestAnimationFrame(step);
            };
            s.progress = 0;
            s.timer = requestAnimationFrame(step);
        },

        select(canvas, index) {
            const s = state.get(canvas);
            if (!s) return;
            s.selected = index;
            draw(canvas);
        },

        rampCss() {
            return `linear-gradient(90deg, ${RAMP.join(', ')})`;
        },
    };
})();
