(() => {
    if (window.__xdeckSetTheme) return;
    // Colors for 𝕏's design tokens (the --x-… variables its web app is styled with), by theme. Each
    // theme goes with 𝕏's own dark or light mode (the app switches it), and only overrides the
    // tokens that make up the look; everything else keeps 𝕏's values for that mode.
    const themes = {
        nord: {
            bg: '#2e3440', bg2: '#3b4252', bg3: '#434c5e', fg: '#eceff4', fg2: '#b4bccb', fg3: '#8a93a6',
            brand: '#88c0d0', brandHover: '#8fbcbb', brandPressed: '#81a1c1', onBrand: '#2e3440', border: '#4c566a',
        },
        dracula: {
            bg: '#282a36', bg2: '#343746', bg3: '#44475a', fg: '#f8f8f2', fg2: '#c3c5d6', fg3: '#9095b5',
            brand: '#bd93f9', brandHover: '#caa6fb', brandPressed: '#a97ff0', onBrand: '#282a36', border: '#44475a',
        },
        solarizedDark: {
            bg: '#002b36', bg2: '#073642', bg3: '#0a4250', fg: '#eee8d5', fg2: '#a3b1b1', fg3: '#7a8e92',
            brand: '#268bd2', brandHover: '#3a98da', brandPressed: '#1f76b3', onBrand: '#fdf6e3', border: '#0f4b59',
        },
        solarizedLight: {
            bg: '#fdf6e3', bg2: '#eee8d5', bg3: '#e4dcc4', fg: '#073642', fg2: '#586e75', fg3: '#7c8b8f',
            brand: '#1f76b3', brandHover: '#268bd2', brandPressed: '#1a6599', onBrand: '#fdf6e3', border: '#ddd5bd',
        },
        sepia: {
            bg: '#f4ecd8', bg2: '#ebe1c8', bg3: '#e2d6b8', fg: '#3b2f22', fg2: '#65543f', fg3: '#85735b',
            brand: '#a0522d', brandHover: '#b5653c', brandPressed: '#8a4424', onBrand: '#fff8ec', border: '#d9cbab',
        },
        highContrast: {
            bg: '#000000', bg2: '#0d0d0d', bg3: '#1a1a1a', fg: '#ffffff', fg2: '#e6e6e6', fg3: '#c7c7c7',
            brand: '#ffd400', brandHover: '#ffe042', brandPressed: '#dcab00', onBrand: '#000000', border: '#8c8c8c',
        },
        catppuccinMocha: {
            bg: '#1e1e2e', bg2: '#313244', bg3: '#45475a', fg: '#cdd6f4', fg2: '#bac2de', fg3: '#9399b2',
            brand: '#cba6f7', brandHover: '#d5b8f9', brandPressed: '#b48ef0', onBrand: '#1e1e2e', border: '#45475a',
        },
        catppuccinLatte: {
            bg: '#eff1f5', bg2: '#e6e9ef', bg3: '#dce0e8', fg: '#4c4f69', fg2: '#5c5f77', fg3: '#6c6f85',
            brand: '#8839ef', brandHover: '#9a55f2', brandPressed: '#7429d6', onBrand: '#ffffff', border: '#ccd0da',
        },
        tokyoNight: {
            bg: '#1a1b26', bg2: '#24283b', bg3: '#2f3549', fg: '#c0caf5', fg2: '#a9b1d6', fg3: '#7f84a3',
            brand: '#7aa2f7', brandHover: '#8db0f8', brandPressed: '#6690e8', onBrand: '#1a1b26', border: '#3b4261',
        },
        gruvboxDark: {
            bg: '#282828', bg2: '#3c3836', bg3: '#504945', fg: '#ebdbb2', fg2: '#d5c4a1', fg3: '#a89984',
            brand: '#fe8019', brandHover: '#fe9440', brandPressed: '#d65d0e', onBrand: '#282828', border: '#504945',
        },
        gruvboxLight: {
            bg: '#fbf1c7', bg2: '#f2e5bc', bg3: '#ebdbb2', fg: '#3c3836', fg2: '#504945', fg3: '#7c6f64',
            brand: '#af3a03', brandHover: '#c24a0f', brandPressed: '#8f3002', onBrand: '#fbf1c7', border: '#d5c4a1',
        },
        rosePine: {
            bg: '#191724', bg2: '#1f1d2e', bg3: '#26233a', fg: '#e0def4', fg2: '#bfbbd9', fg3: '#908caa',
            brand: '#ebbcba', brandHover: '#f0cbc9', brandPressed: '#d9a3a1', onBrand: '#191724', border: '#403d52',
        },
        oneDark: {
            bg: '#282c34', bg2: '#2f343e', bg3: '#3a3f4b', fg: '#dcdfe4', fg2: '#abb2bf', fg3: '#8b919c',
            brand: '#61afef', brandHover: '#7bbdf2', brandPressed: '#4d9de0', onBrand: '#282c34', border: '#3e4451',
        },
        everforest: {
            bg: '#2d353b', bg2: '#343f44', bg3: '#3d484d', fg: '#d3c6aa', fg2: '#b9b096', fg3: '#939f91',
            brand: '#a7c080', brandHover: '#b5cb93', brandPressed: '#93ab6d', onBrand: '#2d353b', border: '#475258',
        },
        // The palettes of the skins' variants (shared/skins.json has the same colors).
        broadsheetInk: {
            bg: '#f5f3ee', bg2: '#eae7e0', bg3: '#dedad1', fg: '#111111', fg2: '#45423d', fg3: '#5f5b54',
            brand: '#111111', brandHover: '#2b2b2b', brandPressed: '#000000', onBrand: '#f5f3ee', border: '#c9c4b8',
        },
        broadsheetInkNight: {
            bg: '#0f0f0e', bg2: '#1a1a18', bg3: '#262624', fg: '#f2efe8', fg2: '#bdb9b0', fg3: '#96928a',
            brand: '#f2efe8', brandHover: '#ffffff', brandPressed: '#d6d2c9', onBrand: '#0f0f0e', border: '#3b3b37',
        },
        broadsheetColor: {
            bg: '#faf5ea', bg2: '#f1e9d8', bg3: '#e6dcc6', fg: '#1a2433', fg2: '#465264', fg3: '#545e6e',
            brand: '#a8201a', brandHover: '#bf2a22', brandPressed: '#8c1812', onBrand: '#fff8ee', border: '#d8ccb2',
        },
        broadsheetColorNight: {
            bg: '#17130f', bg2: '#221c16', bg3: '#2e261e', fg: '#f1e8d8', fg2: '#c2b6a2', fg3: '#998d7a',
            brand: '#ff8f7a', brandHover: '#ffa391', brandPressed: '#e87a66', onBrand: '#17130f', border: '#43382b',
        },
        sunsetStrip: {
            bg: '#190d1f', bg2: '#24132c', bg3: '#311b3b', fg: '#fff0ea', fg2: '#d3b6c6', fg3: '#a98a9f',
            brand: '#ff7d66', brandHover: '#ff957f', brandPressed: '#ea6a54', onBrand: '#2a0a0a', border: '#4d2c59',
        },
        acid: {
            bg: '#0b0d10', bg2: '#14171c', bg3: '#1e232a', fg: '#f1f4f6', fg2: '#b3bcc6', fg3: '#8a94a0',
            brand: '#c8ff3e', brandHover: '#d6ff6e', brandPressed: '#aee02a', onBrand: '#111a00', border: '#2f363f',
        },
        rootGreen: {
            bg: '#050a06', bg2: '#0b150d', bg3: '#122216', fg: '#b9f5c5', fg2: '#7fd494', fg3: '#58a86c',
            brand: '#39ff6a', brandHover: '#6bff8f', brandPressed: '#22d94f', onBrand: '#031006', border: '#1f4a2a',
        },
        rootAmber: {
            bg: '#0a0700', bg2: '#151004', bg3: '#231a08', fg: '#ffdf9e', fg2: '#dba94a', fg3: '#b08535',
            brand: '#ffb000', brandHover: '#ffc23d', brandPressed: '#db9700', onBrand: '#140d00', border: '#4d3a10',
        },
        slab: {
            bg: '#050505', bg2: '#111111', bg3: '#1f1f1f', fg: '#ffffff', fg2: '#c9c9c9', fg3: '#999999',
            brand: '#ff5630', brandHover: '#ff7757', brandPressed: '#e8431f', onBrand: '#0a0a0a', border: '#3d3d3d',
        },
        beton: {
            bg: '#d2d3d2', bg2: '#c2c4c3', bg3: '#b1b3b2', fg: '#0b0b0b', fg2: '#2e3030', fg3: '#3f4242',
            brand: '#8f2b00', brandHover: '#a63300', brandPressed: '#752300', onBrand: '#ffffff', border: '#8e9190',
        },
        candyBlock: {
            bg: '#f3eeff', bg2: '#e6defc', bg3: '#d8cdf7', fg: '#0d0d0d', fg2: '#3a3644', fg3: '#524d5e',
            brand: '#5a23e0', brandHover: '#6b38e8', brandPressed: '#4a1bc0', onBrand: '#ffffff', border: '#0d0d0d',
        },
        glasshouse: {
            bg: '#eef7ff', bg2: '#dcedfb', bg3: '#c6e0f6', fg: '#0a2540', fg2: '#33506b', fg3: '#3f5871',
            brand: '#0858b0', brandHover: '#0a66c8', brandPressed: '#064a94', onBrand: '#ffffff', border: '#a7c9e8',
        },
        glasshouseNight: {
            bg: '#071626', bg2: '#0e2540', bg3: '#173657', fg: '#eaf6ff', fg2: '#a9c6e0', fg3: '#8fb0d0',
            brand: '#5cc8ff', brandHover: '#80d5ff', brandPressed: '#3fb3ee', onBrand: '#04213a', border: '#24486f',
        },
    };

    // Text on an accent color: dark on light accents (yellow), white on the others.
    const textOn = (hex) => {
        const channel = (start) => parseInt(hex.slice(start, start + 2), 16) / 255;
        const lighten = (value) => (value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4));
        const luminance = 0.2126 * lighten(channel(1)) + 0.7152 * lighten(channel(3)) + 0.0722 * lighten(channel(5));
        return luminance > 0.4 ? '#0f1419' : '#ffffff';
    };

    const brandTokens = (brand, hover, pressed, onBrand) => ({
        '--x-fg-brand': brand,
        '--x-btn-brand': brand,
        '--x-btn-brand-hover': hover,
        '--x-btn-brand-pressed': pressed,
        '--x-blue-500': brand,
        '--x-fg-on-brand': onBrand,
    });

    const themeTokens = (theme) => Object.assign({
        '--x-bg-primary': theme.bg,
        '--x-bg-secondary': theme.bg2,
        '--x-bg-tertiary': theme.bg3,
        '--x-bg-modal': theme.bg2,
        '--x-bg-sheets': theme.bg2,
        '--x-bg-inputs': theme.bg3,
        '--x-fg-primary': theme.fg,
        '--x-fg-secondary': theme.fg2,
        '--x-fg-tertiary': theme.fg3,
        '--x-fg-inverted': theme.bg,
        '--x-fg-on-color': theme.onBrand,
        '--x-btn-primary': theme.fg,
        '--x-btn-primary-hover': 'color-mix(in srgb, ' + theme.fg + ' 85%, ' + theme.bg + ')',
        '--x-btn-primary-pressed': 'color-mix(in srgb, ' + theme.fg + ' 75%, ' + theme.bg + ')',
        '--x-btn-secondary': theme.bg3,
        '--x-border-normal': theme.border,
        '--x-border-divider': theme.border,
        '--x-border-hover': 'color-mix(in srgb, ' + theme.border + ' 80%, ' + theme.fg + ')',
        '--x-border-active': 'color-mix(in srgb, ' + theme.border + ' 65%, ' + theme.fg + ')',
        '--x-hover-subtle': 'color-mix(in srgb, ' + theme.fg + ' 8%, transparent)',
        '--x-hover-faint': 'color-mix(in srgb, ' + theme.fg + ' 4%, transparent)',
    }, brandTokens(theme.brand, theme.brandHover, theme.brandPressed, theme.onBrand));

    let pinnedColor = null;
    // What 𝕏 itself last put in the tag, to give it back when the theme is turned off.
    let pageColor = null;
    const pinnedColors = new Set();
    // 𝕏 rewrites its theme-color meta tag; while a theme is on it keeps the theme's background, which
    // is also what tells the app to color its own title bars and toolbar.
    // Only 𝕏's newer web app has the tokens (its older one would end up half themed), so the page
    // background and the app's bars only change once they're there. --x-blue-000 isn't overridden.
    const hasTokens = () => document.documentElement !== null
        && getComputedStyle(document.documentElement).getPropertyValue('--x-blue-000').trim() !== '';
    const pinThemeColor = () => {
        if (!document.documentElement) return;
        const themed = pinnedColor !== null && hasTokens();
        if (document.documentElement.classList.contains('xdeck-themed') !== themed) {
            document.documentElement.classList.toggle('xdeck-themed', themed);
        }
        const meta = document.querySelector("meta[name='theme-color']");
        if (!meta) return;
        const content = meta.getAttribute('content');
        if (!pinnedColors.has(content)) pageColor = content;
        if (themed && content !== pinnedColor) meta.setAttribute('content', pinnedColor);
    };
    // The document itself, since this can run before its root element exists.
    new MutationObserver(pinThemeColor).observe(document, {
        subtree: true, childList: true, attributes: true, attributeFilter: ['content'],
    });
    // The stylesheet with the tokens loads after this script runs.
    window.addEventListener('load', pinThemeColor);

    // name: a key of `themes`, or anything else for 𝕏's own look. accent: '#rrggbb' or null for the
    // theme's own. accentText: '#rrggbb' for links and accent-colored text when the accent itself is
    // too light to read on the page (the lime on a light page), or null to use the accent.
    window.__xdeckSetTheme = (name, accent, accentText) => {
        const theme = themes[name] || null;
        let tokens = theme ? themeTokens(theme) : {};
        if (accent) {
            const on = textOn(accent);
            Object.assign(tokens, brandTokens(
                accent,
                'color-mix(in srgb, ' + accent + ' 88%, ' + on + ')',
                'color-mix(in srgb, ' + accent + ' 76%, ' + on + ')',
                on
            ));
            if (accentText) {
                tokens['--x-fg-brand'] = accentText;
                tokens['--x-blue-500'] = accentText;
            }
        }
        const declarations = Object.keys(tokens).map((key) => key + ': ' + tokens[key] + ' !important;').join(' ');
        let style = document.getElementById('xdeck-theme');
        if (!style && !document.documentElement) {
            // Too early for any element: try again once the root exists.
            new MutationObserver((records, observer) => {
                if (!document.documentElement) return;
                observer.disconnect();
                window.__xdeckSetTheme(name, accent, accentText);
            }).observe(document, { childList: true });
            return;
        }
        if (!style) {
            style = document.createElement('style');
            style.id = 'xdeck-theme';
            (document.head || document.documentElement).appendChild(style);
        }
        // 𝕏 forces its other mode on some parts of a page (the full-screen video viewer is always dark):
        // those keep 𝕏's own colors, so their text stays readable over the media. A theme's mode comes
        // from its background; with only an accent, accentText means the page is light.
        const pageMode = theme ? (textOn(theme.bg) === '#ffffff' ? 'dark' : 'light') : (accentText ? 'light' : null);
        const scopes = pageMode ? 'html [data-theme="' + pageMode + '"]' : 'html [data-theme]';
        style.textContent = declarations === ''
            ? ''
            : 'html:root, html:root[data-theme], ' + scopes + ' { ' + declarations + ' }'
                + (theme ? ' html.xdeck-themed, html.xdeck-themed body { background-color: ' + theme.bg + ' !important; }' : '');
        const wasPinned = pinnedColor;
        pinnedColor = theme ? theme.bg : null;
        if (pinnedColor) pinnedColors.add(pinnedColor);
        const meta = document.querySelector("meta[name='theme-color']");
        if (meta && wasPinned && !pinnedColor && pageColor) meta.setAttribute('content', pageColor);
        pinThemeColor();
    };
})();
