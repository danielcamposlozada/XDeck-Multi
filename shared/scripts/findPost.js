((element) => {
    // The post under a right click, for Reply Later: its address and what it says. A quoted post
    // has no link of its own, so the one that quotes it counts.
    let post = element?.closest?.('article');
    while (post) {
        const own = (selector) => [...post.querySelectorAll(selector)].filter((item) => item.closest('article') === post);
        const links = own('a[href*="/status/"]');
        const link = links.find((item) => item.querySelector('time')) ?? links[0];
        if (link) {
            // A post 𝕏 translated has no language on its text: then it's the longest one outside a link.
            const said = own('div[lang]:not([lang=""])')[0]?.innerText
                ?? own('[dir="auto"]').filter((item) => !item.closest('a')).map((item) => item.innerText)
                    .reduce((longest, text) => (text.length > longest.length ? text : longest), '');
            return { url: link.href, text: said };
        }
        post = post.parentElement?.closest('article');
    }
    return null;
})
