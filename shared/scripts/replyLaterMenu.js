(() => {
    // Reply Later at the top of a post's three-dots menu. The item is a copy of one of 𝕏's own, so it
    // looks like the rest; 𝕏 drops it with the menu. If 𝕏 changes that menu, nothing is added.
    const findPost = __FIND_POST__;
    const makeItem = (menu, model, post, dots) => {
        const item = model.cloneNode(true);
        for (const part of [item, ...item.querySelectorAll('*')]) {
            for (const name of ['id', 'data-highlighted', 'aria-disabled', 'data-disabled']) part.removeAttribute(name);
        }
        item.dataset.xdeckReplyLater = '';
        const texts = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
        let isNamed = false;
        while (texts.nextNode()) {
            texts.currentNode.data = isNamed ? '' : 'Reply Later';
            isNamed = true;
        }
        if (!isNamed) return null;
        const icon = item.querySelector('svg');
        if (icon) {
            const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            const look = {
                fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round',
                'stroke-linejoin': 'round', d: 'M12 7v5l3 2M21 12a9 9 0 1 1-4-7.5',
            };
            for (const name in look) path.setAttribute(name, look[name]);
            icon.setAttribute('viewBox', '0 0 24 24');
            icon.replaceChildren(path);
        }
        const light = (isOn) => {
            item.style.backgroundColor = isOn ? 'color-mix(in srgb, currentColor 10%, transparent)' : '';
        };
        item.addEventListener('pointerenter', () => light(true));
        item.addEventListener('pointerleave', () => light(false));
        const choose = (event) => {
            if (!event.isTrusted) return;
            event.preventDefault();
            event.stopPropagation();
            const message = JSON.stringify({ type: "replyLater", body: JSON.stringify(post) });
            webkit.messageHandlers.handler.postMessage(message);
            menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
            // In case Escape doesn't close it.
            setTimeout(() => {
                if (menu.isConnected && dots.getAttribute('aria-expanded') === 'true') dots.click();
            }, 400);
        };
        item.addEventListener('click', choose);
        item.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') choose(event);
        });
        return item;
    };
    document.addEventListener('click', (event) => {
        const dots = event.target instanceof Element ? event.target.closest('article button[aria-haspopup="menu"]') : null;
        const article = dots?.closest('article');
        // The three dots come first in a post; Repost and Share open menus too.
        if (!article || article.querySelector('button[aria-haspopup="menu"]') !== dots) return;
        const post = findPost(dots);
        if (!post) return;
        const until = performance.now() + 1500;
        const add = () => {
            const menu = [...document.querySelectorAll('[role="menu"]')].find(
                (one) => (dots.id && one.getAttribute('aria-labelledby') === dots.id)
                    || (one.id && dots.getAttribute('aria-controls') === one.id));
            const first = menu?.querySelector('[role="menuitem"]');
            if (first && !menu.querySelector('[data-xdeck-reply-later]')) {
                const item = makeItem(menu, first, post, dots);
                if (item) first.before(item);
            }
            // 𝕏 may draw the menu again while it opens.
            if (performance.now() < until) requestAnimationFrame(add);
        };
        add();
    }, true);
})();
