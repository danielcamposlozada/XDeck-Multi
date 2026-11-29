(() => {
    if (window.__xdeckSetPostFont) return;
    // Sets the font of 𝕏's pages (Post Font). stack: a CSS font-family list, or null for 𝕏's own
    // font. src: a data: URL with the woff2 of a font the app brings (it goes first in the list as
    // 'XDeck Post'), or null for one the system has. 𝕏's policy allows fonts from data: URLs.
    // boldSrc (optional): a second data: URL for a family that comes as static files; src then covers
    // weights 100 to 500 and boldSrc 600 to 900. sizeAdjust (optional): a percentage (50 to 150) the
    // lighter face is drawn at, without changing 𝕏's font sizes or line heights.
    // SVG text (𝕏's icons) keeps its own font.
    window.__xdeckSetPostFont = (stack, src, boldSrc, sizeAdjust) => {
        if (!document.documentElement) {
            // Too early for any element: try again once the root exists.
            new MutationObserver((records, observer) => {
                if (!document.documentElement) return;
                observer.disconnect();
                window.__xdeckSetPostFont(stack, src, boldSrc, sizeAdjust);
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
        const size = Number(sizeAdjust);
        const adjust = size >= 50 && size <= 150 ? ' size-adjust: ' + size + '%;' : '';
        const faceOf = (url, weights, extra) => "@font-face { font-family: 'XDeck Post'; src: url(" + url + ") format('woff2');"
            + ' font-weight: ' + weights + '; font-style: normal; font-display: swap;' + extra + ' } ';
        const face = !src
            ? ''
            : boldSrc
                ? faceOf(src, '100 500', adjust) + faceOf(boldSrc, '600 900', '')
                : faceOf(src, '100 900', adjust);
        const family = (src ? "'XDeck Post', " : '') + stack;
        style.textContent = face + 'body, body *:not(svg):not(svg *) { font-family: ' + family + ' !important; }';
    };
})();
