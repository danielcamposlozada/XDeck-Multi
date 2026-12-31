(() => {
    // What the Replies sheet shows around 𝕏's reply: whether it's still being written, as whom, and
    // the posts linked on the page, where the new one appears. The texts go back to the draft. It only reads.
    const dialog = document.querySelector('[role="dialog"]');
    const photo = [...(dialog?.querySelectorAll('form img[alt^="@"]') ?? [])].at(-1);
    return JSON.stringify({
        isWriting: Boolean(dialog?.querySelector('textarea, [role="textbox"]')),
        account: photo?.alt ?? '',
        photo: photo?.src ?? '',
        texts: [...(dialog?.querySelectorAll('form textarea') ?? [])].map((field) => field.value),
        posts: [...new Set([...document.querySelectorAll('a[href*="/status/"]')].map((link) => link.href))].slice(0, 300),
    });
})();
