(() => {
    if (window.__xdeckSetPostFont) return;
    // Sets the font of 𝕏's pages (Post Font). stack: a CSS font-family list, or null for 𝕏's own
    // font. src: a data: URL with the woff2 of a font the app brings (it goes first in the list as
    // 'XDeck Post'), or null for one the system has. 𝕏's policy allows fonts from data: URLs.
    // SVG text (𝕏's icons) keeps its own font.
    window.__xdeckSetPostFont = (stack, src) => {
        if (!document.documentElement) {
            // Too early for any element: try again once the root exists.
            new MutationObserver((records, observer) => {
                if (!document.documentElement) return;
                observer.disconnect();
                window.__xdeckSetPostFont(stack, src);
            }).observe(document, { childList: true });
            return;
        }
        let style = document.getElementById('xdeck-post-font');
        if (!style) {
            style = document.createElement('style');
            style.id = 'xdeck-post-font';
            (document.head || document.documentElement).appendChild(style);
        }
        if (!stack) {
            style.textContent = '';
            return;
        }
        const face = src
            ? "@font-face { font-family: 'XDeck Post'; src: url(" + src + ") format('woff2');"
                + ' font-weight: 100 900; font-style: normal; font-display: swap; } '
            : '';
        const family = (src ? "'XDeck Post', " : '') + stack;
        style.textContent = face + 'body, body *:not(svg):not(svg *) { font-family: ' + family + ' !important; }';
    };
})();
