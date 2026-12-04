// Interop for the Legba demo (/demos/legba): scrolls the code view to a line and keeps the terminal at its newest output.
window.Legba = {
    scrollToLine(container, line) {
        if (!container) return;
        if (!line) { container.scrollTop = 0; return; }
        const el = container.querySelector(`[data-line="${line}"]`);
        if (!el) return;
        const top = el.offsetTop - container.clientHeight / 3;
        container.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    },
    scrollToEnd(element) {
        if (element) element.scrollTop = element.scrollHeight;
    },
};
