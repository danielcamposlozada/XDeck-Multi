(() => {
    if (window.__xdeckSetSkin) return;
    // A skin's treatment of 𝕏's pages, on top of its palette (applyTheme.js) and its font
    // (applyPostFont.js): corner radius, shadows, focus ring and a few optional effects. Paint only,
    // through 𝕏's own --x-… tokens where there is one; no sizes, positions or fonts change, nothing
    // moves, and no filter touches the page's root. Colors come from the tokens, so they follow
    // whatever palette and accent are on.
    const fg = 'var(--x-fg-primary)';
    const brand = 'var(--x-fg-brand)';
    const outline = (color) => '0 0 0 1px ' + color;
    const tint = (percent) => 'color-mix(in srgb, ' + brand + ' ' + percent + '%, transparent)';
    const all = (shadow) => [shadow, shadow, shadow, shadow, shadow];
    const soft = (color) => [null, '0 6px 16px ' + color, '0 12px 32px ' + color, '0 12px 32px ' + color, '0 12px 32px ' + color];
    const neon = outline(tint(40)) + ', 0 8px 32px rgb(0 0 0 / 67%)';
    // radius: what 𝕏's corner radii are multiplied by (none: 𝕏's own). shadows: 𝕏's small, medium,
    // large, popup and toast shadows (null: 𝕏's own); nightShadows replaces them on a dark page.
    // ring: the focus ring. media: the border of photos and videos. names: Root's post header.
    const skins = {
        broadsheetInk: { radius: 0.25, shadows: ['none', 'none', outline(fg), outline(fg), outline(fg)], ring: fg, media: 'var(--x-fg-tertiary)' },
        broadsheetColor: { radius: 0.5, ring: brand },
        sunsetStrip: { shadows: [null, null, null, neon, neon], ring: brand },
        acid: { radius: 0, shadows: [null, null, '4px 4px 0 ' + tint(55), '4px 4px 0 ' + tint(55), '4px 4px 0 ' + tint(55)], ring: brand },
        root: { radius: 0, shadows: all(outline(brand)), ring: brand, media: 'var(--x-border-normal)', names: true },
        slab: { radius: 0, shadows: all(outline(fg) + ', 4px 4px 0 ' + brand), ring: fg },
        beton: { radius: 0, shadows: all(outline(fg)), ring: fg },
        candyBlock: { shadows: all('0 0 0 2px ' + fg + ', 4px 4px 0 2px ' + fg), ring: brand, media: fg },
        glasshouse: { radius: 1.25, shadows: soft('rgb(14 42 71 / 18%)'), nightShadows: soft('rgb(0 0 0 / 45%)'), ring: brand },
    };
    const shadowNames = ['sm', 'md', 'lg', 'popup', 'toast'];
    const rounded = ':is(.rounded-xs, .rounded-sm, .rounded, .rounded-md, .rounded-lg, .rounded-xl)';

    // Paper grain: two layers with prime tile sizes (167 and 271 px) so the pattern never shows. Dark
    // specks on a light page, light ones on a dark one. Drawn here, two pixels per CSS pixel, since
    // WebKit draws an SVG filter at one, which made every speck twice as big on a Retina display.
    const grainSpread = 0.17; // How much of each speck its neighbors get: 0 is the finest grain.
    const grainTile = (size, seed, night) => {
        const side = size * 2;
        const noise = new Float32Array(side * side);
        let state = seed;
        for (let index = 0; index < noise.length; index += 1) {
            // xorshift: the same paper in every column.
            state ^= state << 13;
            state ^= state >>> 17;
            state ^= state << 5;
            noise[index] = (state >>> 0) / 4294967296 - 0.5;
        }
        // Spread across, then down, wrapping around so the tile has no seams.
        const spread = (from, stepX, stepY) => from.map((value, index) => {
            const x = index % side;
            const y = (index - x) / side;
            const before = ((y + side - stepY) % side) * side + ((x + side - stepX) % side);
            const after = ((y + stepY) % side) * side + ((x + stepX) % side);
            return value + grainSpread * (from[before] + from[after]);
        });
        const soft = spread(spread(noise, 1, 0), 0, 1);
        const canvas = document.createElement('canvas');
        canvas.width = side;
        canvas.height = side;
        const context = canvas.getContext('2d');
        if (!context) return 'none';
        const image = context.createImageData(side, side);
        const [mean, depth] = night ? [6.5, 10.2] : [9, 13.4];
        soft.forEach((value, index) => {
            image.data.fill(night ? 255 : 0, index * 4, index * 4 + 3);
            image.data[index * 4 + 3] = Math.round(mean + depth * value);
        });
        context.putImageData(image, 0, 0);
        return 'url("' + canvas.toDataURL('image/png') + '")';
    };
    const grains = {};
    const grain = (night) => {
        const key = night ? 'night' : 'day';
        grains[key] = grains[key] || grainTile(167, 11, night) + ', ' + grainTile(271, 29, night);
        return grains[key];
    };
    // Glasshouse's aurora, softened by a veil of the page's own color so text keeps its contrast.
    const aurora = (night) => (night
        ? 'linear-gradient(rgb(5 16 30 / 80%), rgb(5 16 30 / 80%)), radial-gradient(60% 60% at 18% 100%, #12a86a 0, transparent 70%),'
            + ' radial-gradient(50% 50% at 78% 92%, #0fa3b8 0, transparent 70%), radial-gradient(26% 18% at 62% 0%, #0fa3b8 0, transparent 75%),'
            + ' linear-gradient(160deg, #020a18, #06203c 45%, #04303a 75%, #063a26)'
        : 'linear-gradient(rgb(242 249 255 / 86%), rgb(242 249 255 / 86%)), radial-gradient(60% 60% at 18% 100%, #7dff9a 0, transparent 70%),'
            + ' radial-gradient(50% 50% at 78% 92%, #5ff2ff 0, transparent 70%), radial-gradient(26% 18% at 62% 0%, #7af6ff 0, transparent 75%),'
            + ' linear-gradient(160deg, #0a56b8, #0b86d8 45%, #0aa39a 75%, #22b866)');

    const cssFor = (skin, flags) => {
        // Every rule waits for the class, which is only there once 𝕏's tokens are.
        const on = 'html.xdeck-skin';
        const night = flags.includes('night');
        let css = '';
        const tokens = [];
        if (skin) {
            const shadows = (night && skin.nightShadows) || skin.shadows || [];
            shadowNames.forEach((name, index) => {
                if (shadows[index]) tokens.push('--x-shadow-' + name + ': ' + shadows[index] + ' !important;');
            });
            if (skin.ring) tokens.push('--x-ring: ' + skin.ring + ' !important;');
            if (skin.media) tokens.push('--x-border-media: ' + skin.media + ' !important;');
        }
        if (tokens.length > 0) css += on + ':root, ' + on + ':root[data-theme], ' + on + ' [data-theme] { ' + tokens.join(' ') + ' }';
        if (skin && typeof skin.radius === 'number') {
            // Where squircle corners exist, 𝕏 sets its own multiplier on the rounded elements themselves;
            // those are already rounder, so only a skin that sharpens corners replaces it there.
            css += ' ' + on + ':root { --x-radius-m: ' + skin.radius + ' !important; }';
            if (skin.radius < 1) css += ' ' + on + ' ' + rounded + ' { --x-radius-m: ' + skin.radius + ' !important; corner-shape: round !important; }';
        }
        if (skin && skin.names) {
            // The display name in the accent, the handle and the time dimmer (both of 𝕏's web apps).
            css += ' ' + on + ' :is(main article a.x-link > .font-bold, [data-testid="User-Name"] a:not([tabindex="-1"]) span) { color: ' + brand + ' !important; }'
                + ' ' + on + ' :is(main article .x-middot-group, main article .x-middot-group .text-secondary,'
                + ' [data-testid="User-Name"] a[tabindex="-1"] span, [data-testid="User-Name"] time) { color: var(--x-fg-tertiary) !important; }';
        }
        if (flags.includes('grain')) {
            // A fixed layer over everything, so the grain covers 𝕏's opaque columns and posts too, the
            // same everywhere. Only alpha, no blending, so scrolling stays cheap; clicks go through.
            css += ' ' + on + '::after { content: ""; position: fixed; inset: 0; z-index: 2147483646; pointer-events: none;'
                + ' background-image: ' + grain(night) + '; background-size: 167px 167px, 271px 271px; }'
                + ' @media (prefers-contrast: more) { ' + on + '::after { display: none; } }';
        }
        if (flags.includes('monoMedia')) {
            // 𝕏 builds its own filters (a blur over sensitive media) from these variables, so media it
            // already filters gains the grayscale without losing them; the rest gets a plain filter.
            css += ' ' + on + ' body :is(img, video) { --tw-grayscale: grayscale(100%) !important; }'
                + ' ' + on + ' body :is(img, video, [style*="twimg.com/"]):not([class*="blur"], [class*="brightness"], [class*="filter"])'
                + ' { filter: grayscale(1) contrast(1.05); }';
        }
        if (flags.includes('linkUnderline')) {
            css += ' ' + on + ' :is(main a.text-brand, [data-testid="tweetText"] a, [data-testid="UserDescription"] a)'
                + ' { text-decoration: underline !important; text-decoration-thickness: 1px !important; text-underline-offset: 2px !important; }';
        }
        if (flags.includes('aurora')) {
            css += ' ' + on + '.xdeck-skin body { background-color: transparent !important; }'
                + ' ' + on + '::before { content: ""; position: fixed; inset: 0; z-index: -1; pointer-events: none; background: ' + aurora(night) + '; }'
                + ' @media (prefers-contrast: more) { ' + on + '::before { display: none; } }';
        }
        if (flags.includes('scanlines')) {
            css += ' ' + on + '::after { content: ""; position: fixed; inset: 0; z-index: 2147483646; pointer-events: none;'
                + ' background: repeating-linear-gradient(to bottom, rgb(0 0 0 / 14%) 0 1px, transparent 1px 3px); }'
                + ' @media (prefers-contrast: more) { ' + on + '::after { display: none; } }';
        }
        return css.trim();
    };

    let active = false;
    // Only 𝕏's newer web app has the tokens (its older one would end up half skinned), and its
    // stylesheet loads after this script runs. --x-blue-000 isn't overridden by any theme.
    const hasTokens = () => document.documentElement !== null
        && getComputedStyle(document.documentElement).getPropertyValue('--x-blue-000').trim() !== '';
    const sync = () => {
        if (!document.documentElement) return;
        const skinned = active && hasTokens();
        if (document.documentElement.classList.contains('xdeck-skin') !== skinned) {
            document.documentElement.classList.toggle('xdeck-skin', skinned);
        }
    };
    // Stylesheets report their load on the document while it's captured; so does the page itself.
    document.addEventListener('load', sync, true);
    window.addEventListener('load', sync);
    document.addEventListener('DOMContentLoaded', sync);

    // id: a key of `skins`, or anything else for no treatment. flags: the names that are on, out of
    // 'night' (the page is dark), 'grain', 'monoMedia', 'linkUnderline', 'scanlines' and 'aurora';
    // others are ignored. Calling it again replaces what the last call set.
    window.__xdeckSetSkin = (id, flags) => {
        if (!document.documentElement) {
            // Too early for any element: try again once the root exists.
            new MutationObserver((records, observer) => {
                if (!document.documentElement) return;
                observer.disconnect();
                window.__xdeckSetSkin(id, flags);
            }).observe(document, { childList: true });
            return;
        }
        const skin = Object.prototype.hasOwnProperty.call(skins, id) ? skins[id] : null;
        const css = cssFor(skin, Array.isArray(flags) ? flags : []);
        let style = document.getElementById('xdeck-skin');
        if (!style) {
            style = document.createElement('style');
            style.id = 'xdeck-skin';
            (document.head || document.documentElement).appendChild(style);
        }
        style.textContent = css;
        active = css !== '';
        sync();
    };
})();
