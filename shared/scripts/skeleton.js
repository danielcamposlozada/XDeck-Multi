(() => {
    if (window.__xdeckSkeleton) return;
    // While a column's page loads, covers it with the outline of what's coming (posts, notifications,
    // trends…) in the page's colors, then fades it away once 𝕏 has drawn its first item (or after
    // 10 s, so a column never stays covered). kind: 'timeline', 'notifications', 'search', 'explore',
    // 'profile' or 'page'. bg, fg: '#rrggbb'. delay: seconds the shimmer waits, so columns ripple.
    window.__xdeckSkeleton = (kind, bg, fg, delay) => {
        const shownAt = Date.now();
        const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const block = 'color-mix(in srgb, ' + fg + ' 9%, ' + bg + ')';
        const shine = 'color-mix(in srgb, ' + fg + ' 15%, ' + bg + ')';
        const css = '#xdeck-skeleton { position: fixed; inset: 0; z-index: 2147483647; background: ' + bg + ';'
            + ' overflow: hidden; transition: opacity 200ms ease-out; }'
            + ' #xdeck-skeleton.xdeck-gone { opacity: 0; }'
            + ' #xdeck-skeleton .s { background: ' + block + '; border-radius: 6px; position: relative; overflow: hidden; }'
            + (reduced ? '' : ' #xdeck-skeleton .s::after { content: ""; position: absolute; inset: 0; transform: translateX(-100%);'
                + ' background: linear-gradient(90deg, transparent, ' + shine + ', transparent);'
                + ' animation: xdeck-shimmer 1.4s ease-in-out ' + (Number(delay) || 0) + 's infinite; }'
                + ' @keyframes xdeck-shimmer { to { transform: translateX(100%); } }')
            + ' #xdeck-skeleton .row { display: grid; grid-template-columns: 40px 1fr; gap: 12px; padding: 12px 16px;'
            + ' border-bottom: 1px solid ' + block + '; }'
            + ' #xdeck-skeleton .lines { display: grid; gap: 9px; padding-top: 3px; }'
            + ' #xdeck-skeleton .av { width: 40px; height: 40px; border-radius: 50%; }'
            + ' #xdeck-skeleton .l { height: 10px; }'
            + ' #xdeck-skeleton .media { aspect-ratio: 16 / 9; border-radius: 16px; margin-top: 3px; }'
            + ' #xdeck-skeleton .acts { display: flex; justify-content: space-between; max-width: 85%; margin-top: 3px; }'
            + ' #xdeck-skeleton .acts .s { width: 28px; height: 8px; }'
            + ' #xdeck-skeleton .tabs { display: flex; gap: 28px; padding: 16px; border-bottom: 1px solid ' + block + '; }'
            + ' #xdeck-skeleton .tabs .s { width: 72px; height: 10px; }'
            + ' #xdeck-skeleton .box { height: 40px; border-radius: 999px; margin: 8px 16px; }'
            + ' #xdeck-skeleton .ic { width: 26px; height: 26px; justify-self: end; }'
            + ' #xdeck-skeleton .avs { display: flex; gap: 5px; }'
            + ' #xdeck-skeleton .avs .s { width: 30px; height: 30px; border-radius: 50%; }'
            + ' #xdeck-skeleton .banner { aspect-ratio: 3 / 1; border-radius: 0; }'
            + ' #xdeck-skeleton .pav { width: 84px; height: 84px; border-radius: 50%; margin: -42px 16px 0;'
            + ' outline: 4px solid ' + bg + '; }'
            + ' #xdeck-skeleton .pad { padding: 12px 16px; display: grid; gap: 10px; }';

        const s = (cls, width) => '<div class="s ' + cls + '"' + (width ? ' style="width:' + width + '"' : '') + '></div>';
        const acts = '<div class="acts">' + s('') + s('') + s('') + s('') + '</div>';
        const post = (widths, media) => '<div class="row">' + s('av') + '<div class="lines">'
            + widths.map((width) => s('l', width)).join('') + (media ? s('media') : '') + acts + '</div></div>';
        const notification = (avatars, widths) => '<div class="row">' + s('ic') + '<div class="lines"><div class="avs">'
            + new Array(avatars).fill(s('')).join('') + '</div>' + widths.map((width) => s('l', width)).join('') + '</div></div>';
        const trend = (widths) => '<div class="pad">' + widths.map((width) => s('l', width)).join('') + '</div>';
        const tabs = (count) => '<div class="tabs">' + new Array(count).fill(s('')).join('') + '</div>';
        const posts = post(['55%', '95%', '80%'], true) + post(['45%', '90%', '60%'], false)
            + post(['50%', '85%', '92%', '40%'], false) + post(['40%', '70%'], true);
        const layouts = {
            timeline: tabs(2) + posts,
            notifications: tabs(3) + notification(3, ['85%', '50%']) + notification(1, ['75%'])
                + post(['50%', '92%', '70%'], false) + notification(2, ['80%']) + notification(1, ['65%', '40%']),
            search: s('box') + tabs(4) + posts,
            explore: s('box') + tabs(4) + trend(['30%', '55%', '25%']) + trend(['35%', '45%', '20%'])
                + trend(['25%', '60%', '30%']) + trend(['30%', '50%', '25%']) + trend(['35%', '40%', '20%']),
            profile: s('banner') + s('pav') + '<div class="pad">' + s('l', '45%') + s('l', '30%') + s('l', '85%')
                + s('l', '60%') + '</div>' + tabs(4) + post(['50%', '90%', '70%'], false) + post(['45%', '80%'], true),
            page: '<div class="pad">' + s('l', '40%') + s('l', '95%') + s('l', '90%') + s('l', '70%') + '</div>'
                + '<div class="pad">' + s('media') + s('l', '85%') + s('l', '60%') + '</div>',
        };

        let overlay = null;
        let finished = false;
        const mount = () => {
            if (finished || overlay || !document.documentElement) return;
            const style = document.createElement('style');
            style.id = 'xdeck-skeleton-style';
            style.textContent = css;
            overlay = document.createElement('div');
            overlay.id = 'xdeck-skeleton';
            overlay.setAttribute('aria-hidden', 'true');
            overlay.innerHTML = layouts[kind] || layouts.page;
            document.documentElement.appendChild(style);
            document.documentElement.appendChild(overlay);
        };
        const remove = () => {
            const style = document.getElementById('xdeck-skeleton-style');
            if (overlay) overlay.remove();
            if (style) style.remove();
        };
        const finish = () => {
            if (finished) return;
            finished = true;
            observer.disconnect();
            if (!overlay) return;
            // At least 300 ms on screen, so a fast load doesn't flash it.
            setTimeout(() => {
                if (reduced) return remove();
                overlay.classList.add('xdeck-gone');
                setTimeout(remove, 220);
            }, Math.max(0, 300 - (Date.now() - shownAt)));
        };

        // Ready: 𝕏 drew its first list item, trend or form, or (outside 𝕏) the page loaded.
        const isX = /(^|\.)(x|twitter)\.com$/.test(location.hostname);
        const readySelector = '[data-testid="primaryColumn"] [data-testid="cellInnerDiv"], [data-testid="trend"],'
            + ' [data-testid="primaryColumn"] article, main article, input[name="text"], input[autocomplete="username"]';
        const check = () => {
            mount();
            if (isX ? document.querySelector(readySelector) : document.readyState === 'complete') finish();
        };
        const observer = new MutationObserver(check);
        observer.observe(document, { childList: true, subtree: true });
        window.addEventListener('load', check);
        setTimeout(finish, 10000);
        check();
    };
})();
