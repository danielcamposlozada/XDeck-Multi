((element) => {
    // The post under a right click, for Reply Later: its address and what it says. A quoted post
    // has no link of its own, so the one that quotes it counts.
    let post = element?.closest?.('article');
    while (post) {
        const own = (selector) => [...post.querySelectorAll(selector)].filter((item) => item.closest('article') === post);
        const links = own('a[href*="/status/"]');
        const link = links.find((item) => item.querySelector('time')) ?? links[0];
        if (link) return { url: link.href, text: own('div[lang]:not([lang=""])')[0]?.innerText ?? '' };
        post = post.parentElement?.closest('article');
    }
    return null;
})
