// Interop for the MDN Etiquetas demo (/demos/mdn-labels): focus handling, grid keyboard
// defaults, and printing label pages at their real paper size.
window.MdnLabels = {
    // Focuses the first element inside `root` matching `selector`. Deferred to a new task:
    // when Enter opened the window, the browser still delivers that key press after the
    // keydown handlers, and a freshly focused OK button would "click" itself.
    focusFirst(root, selector) {
        setTimeout(() => root?.querySelector(selector)?.focus(), 0);
    },

    // Modal windows remember what had focus when they opened and give it back on close,
    // so a message box returns focus to its dialog and a dialog to its ribbon button.
    _focusStack: [],

    openModal(root, selector) {
        this._focusStack.push(document.activeElement);
        this.focusFirst(root, selector);
    },

    closeModal() {
        const previous = this._focusStack.pop();
        setTimeout(() => { if (previous?.isConnected) previous.focus(); }, 0);
    },

    // Grid keys move the selection, so stop them scrolling the grid or page, and keep the
    // focused row in view after Blazor re-renders.
    gridKeys(grid) {
        if (!grid || grid.dataset.mdnKeys) return;
        grid.dataset.mdnKeys = "1";
        grid.addEventListener("keydown", e => {
            const ctrlA = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a";
            if (ctrlA || ["ArrowUp", "ArrowDown", "Home", "End", "Enter", " "].includes(e.key)) {
                e.preventDefault();
                requestAnimationFrame(() => requestAnimationFrame(() =>
                    grid.querySelector(".mdn-focused")?.scrollIntoView({ block: "nearest" })));
            }
        });
    },

    // Copies the rendered pages in `sourceId` into a body-level host, sets the paper size,
    // and opens the print dialog. Print CSS (MdnLabelsDemo.css) hides everything else.
    print(sourceId, widthMm, heightMm) {
        const source = document.getElementById(sourceId);
        if (!source) return;
        document.getElementById("mdn-print-host")?.remove();
        document.getElementById("mdn-print-page")?.remove();

        const host = document.createElement("div");
        host.id = "mdn-print-host";
        host.innerHTML = source.innerHTML;
        const pageStyle = document.createElement("style");
        pageStyle.id = "mdn-print-page";
        pageStyle.textContent = `@page { size: ${widthMm}mm ${heightMm}mm; margin: 0; }`;
        document.head.appendChild(pageStyle);
        document.body.appendChild(host);
        document.body.classList.add("mdn-printing");

        const cleanup = () => {
            window.removeEventListener("afterprint", cleanup);
            host.remove();
            pageStyle.remove();
            document.body.classList.remove("mdn-printing");
        };
        window.addEventListener("afterprint", cleanup);

        // The logos must have loaded, or they print blank.
        const images = [...host.querySelectorAll("img")].map(img => img.complete
            ? Promise.resolve()
            : new Promise(resolve => { img.onload = img.onerror = resolve; }));
        Promise.all(images).then(() => window.print());
    },
};
