// Interop for the MediScribe demo (/demos/mediscribe): keeps the chat box and the request log
// scrolled to their newest entry, like the original's chatBox.scrollTop(scrollHeight).
window.MediScribe = {
    scrollToEnd(...elements) {
        for (const element of elements) {
            if (element) element.scrollTop = element.scrollHeight;
        }
    },
};
