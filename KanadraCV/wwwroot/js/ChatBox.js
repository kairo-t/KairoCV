// Chat window: drag by the title bar, resize from any edge or corner, double-click the
// title bar to maximize/restore. Position and size persist in localStorage.
// On narrow screens (see MOBILE_QUERY) the window is a fixed bottom sheet set by CSS,
// and dragging/resizing are off.
window.ChatWindow = (() => {
    const STORAGE_KEY = "chatwin.rect.v1";
    const MOBILE_QUERY = "(max-width: 640px)";
    const MARGIN = 12;              // gap kept between the window and the viewport edge
    const MIN_W = 300, MIN_H = 360;
    const DEFAULT_W = 380, DEFAULT_H = 560;

    let win = null, input = null;
    let rect = null;                // { x, y, w, h } in CSS pixels
    let restoreRect = null;         // rect to return to after un-maximizing

    const isMobile = () => window.matchMedia(MOBILE_QUERY).matches;
    const vw = () => document.documentElement.clientWidth;
    const vh = () => window.innerHeight;

    function defaultRect() {
        const w = Math.min(DEFAULT_W, vw() - 2 * MARGIN);
        const h = Math.min(DEFAULT_H, vh() - 2 * MARGIN);
        return { x: vw() - w - 24, y: vh() - h - 24, w, h };
    }

    function load() {
        try {
            const r = JSON.parse(localStorage.getItem(STORAGE_KEY));
            if (r && [r.x, r.y, r.w, r.h].every(Number.isFinite)) return r;
        } catch { /* ignore bad or blocked storage */ }
        return null;
    }

    function save() {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(rect)); } catch { /* ignore */ }
    }

    // Keep the window fully on screen and within its size limits.
    function clamp(r) {
        const maxW = vw() - 2 * MARGIN, maxH = vh() - 2 * MARGIN;
        const w = Math.max(Math.min(r.w, maxW), Math.min(MIN_W, maxW));
        const h = Math.max(Math.min(r.h, maxH), Math.min(MIN_H, maxH));
        const x = Math.min(Math.max(r.x, MARGIN), vw() - w - MARGIN);
        const y = Math.min(Math.max(r.y, MARGIN), vh() - h - MARGIN);
        return { x, y, w, h };
    }

    function apply() {
        if (!win) return;
        if (isMobile()) {
            win.style.left = win.style.top = win.style.width = win.style.height = "";
            return;
        }
        rect = clamp(rect);
        win.style.left = rect.x + "px";
        win.style.top = rect.y + "px";
        win.style.width = rect.w + "px";
        win.style.height = rect.h + "px";
    }

    function startDrag(e) {
        if (e.button !== 0 || isMobile() || e.target.closest("button")) return;
        e.preventDefault();
        let start = { ...rect };
        let moved = false;
        track(e, "is-dragging", (dx, dy) => {
            // A click (or the first half of a double-click) is not a drag.
            if (!moved && Math.hypot(dx, dy) < 4) return;
            moved = true;
            // Dragging a maximized window restores its size, keeping the grab point under the pointer.
            if (restoreRect) {
                const frac = (e.clientX - start.x) / start.w;
                start = { ...restoreRect, x: e.clientX - frac * restoreRect.w, y: start.y };
                restoreRect = null;
            }
            rect = { ...rect, w: start.w, h: start.h, x: start.x + dx, y: start.y + dy };
        });
    }

    function startResize(e) {
        if (e.button !== 0 || isMobile()) return;
        e.preventDefault();
        e.stopPropagation();
        const dir = e.currentTarget.dataset.dir;
        const s = { ...rect };
        const maxW = () => vw() - 2 * MARGIN, maxH = () => vh() - 2 * MARGIN;
        restoreRect = null;
        track(e, "is-resizing", (dx, dy) => {
            let { x, y, w, h } = s;
            if (dir.includes("e")) w = Math.min(Math.max(s.w + dx, MIN_W), vw() - MARGIN - s.x);
            if (dir.includes("s")) h = Math.min(Math.max(s.h + dy, MIN_H), vh() - MARGIN - s.y);
            if (dir.includes("w")) {
                w = Math.min(Math.max(s.w - dx, MIN_W), s.x + s.w - MARGIN, maxW());
                x = s.x + s.w - w;
            }
            if (dir.includes("n")) {
                h = Math.min(Math.max(s.h - dy, MIN_H), s.y + s.h - MARGIN, maxH());
                y = s.y + s.h - h;
            }
            rect = { x, y, w, h };
        });
    }

    // Follow the pointer until release, batching style writes per animation frame.
    function track(e, cls, onMove) {
        const target = e.currentTarget;
        const px = e.clientX, py = e.clientY;
        let frame = 0;
        target.setPointerCapture(e.pointerId);
        win.classList.add(cls);
        const move = ev => {
            onMove(ev.clientX - px, ev.clientY - py);
            if (!frame) frame = requestAnimationFrame(() => { frame = 0; apply(); });
        };
        const up = () => {
            target.removeEventListener("pointermove", move);
            target.removeEventListener("pointerup", up);
            target.removeEventListener("pointercancel", up);
            cancelAnimationFrame(frame);
            apply();
            win.classList.remove(cls);
            save();
        };
        target.addEventListener("pointermove", move);
        target.addEventListener("pointerup", up);
        target.addEventListener("pointercancel", up);
    }

    function toggleMaximize() {
        if (isMobile()) return;
        if (restoreRect) {
            rect = restoreRect;
            restoreRect = null;
        } else {
            restoreRect = rect;
            rect = { x: MARGIN, y: MARGIN, w: vw() - 2 * MARGIN, h: vh() - 2 * MARGIN };
        }
        animate();
        apply();
        save();
    }

    // Brief transition for programmatic moves (maximize, reset), not for dragging.
    function animate() {
        win.classList.add("is-animating");
        clearTimeout(win._animTimer);
        win._animTimer = setTimeout(() => win.classList.remove("is-animating"), 220);
    }

    function fitInput() {
        if (!input) return;
        input.style.height = "auto";
        input.style.height = Math.min(input.scrollHeight, 140) + "px";
    }

    return {
        init(windowId, inputId) {
            win = document.getElementById(windowId);
            input = document.getElementById(inputId);
            if (!win || win._chatInit) return;
            win._chatInit = true;
            rect = clamp(load() || defaultRect());

            win.querySelector("[data-drag-handle]").addEventListener("pointerdown", startDrag);
            win.querySelector("[data-drag-handle]").addEventListener("dblclick", e => {
                if (!e.target.closest("button")) toggleMaximize();
            });
            win.querySelectorAll("[data-dir]").forEach(h => h.addEventListener("pointerdown", startResize));

            if (input) {
                input.addEventListener("input", fitInput);
                // Enter sends (handled in .NET); stop it from inserting a newline first.
                input.addEventListener("keydown", e => {
                    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) e.preventDefault();
                });
            }

            window.addEventListener("resize", () => {
                if (restoreRect) rect = { x: MARGIN, y: MARGIN, w: vw() - 2 * MARGIN, h: vh() - 2 * MARGIN };
                apply();
            });
        },

        open() {
            apply();
            fitInput();
            // Skip auto-focus on touch screens so the keyboard doesn't cover the conversation.
            if (input && !isMobile()) input.focus({ preventScroll: true });
        },

        reset() {
            restoreRect = null;
            rect = defaultRect();
            try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
            animate();
            apply();
        },

        fitInput,

        scrollToBottom(elementId, smooth) {
            const el = document.getElementById(elementId);
            if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
        },

        focusInput() {
            if (input && !isMobile()) input.focus({ preventScroll: true });
        }
    };
})();
