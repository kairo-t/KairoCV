// Interop for the CodeAugmentor demo (/demos/codeaugmentor): modal focus handling and
// keeping the request log scrolled to its newest line.
window.CodeAugmentor = {
    // Modals remember what had focus and give it back when they close. Focus moves on a new
    // task, so the Enter key press that opened a modal can't also "click" its OK button.
    _focusStack: [],

    openModal(root, selector) {
        this._focusStack.push(document.activeElement);
        setTimeout(() => root?.querySelector(selector)?.focus(), 0);
    },

    closeModal() {
        const previous = this._focusStack.pop();
        setTimeout(() => { if (previous?.isConnected) previous.focus(); }, 0);
    },

    scrollToEnd(element) {
        if (element) element.scrollTop = element.scrollHeight;
    },
};
