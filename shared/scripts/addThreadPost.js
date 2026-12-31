(async (text, hasFiles) => {
    // Adds the next post of a thread to 𝕏's composer, as its + button does, and writes its text there. It
    // never presses Post. False when 𝕏's page isn't as expected.
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const until = async (seconds, isDone) => {
        const end = Date.now() + seconds * 1000;
        while (!isDone() && Date.now() < end) await wait(100);
        return isDone();
    };
    const fields = () => [...document.querySelectorAll('[role="dialog"] form textarea')];
    const count = fields().length;
    if (count === 0) return false;
    // The files of the post before come first: its form has more than the account's photo by then.
    const form = () => fields().at(-1)?.closest('form');
    if (hasFiles) await until(20, () => form()?.querySelectorAll('img, video').length > 1);
    // The + has no name that's the same in every language: it's the button right before Post.
    const findAdd = () => {
        const buttons = [...(form()?.querySelectorAll('button') ?? [])].filter((button) => button.offsetWidth > 0);
        const post = buttons.findLast((button) => !button.hasAttribute('aria-label') && button.textContent.trim() !== '');
        const add = buttons[buttons.indexOf(post) - 1];
        if (!add?.hasAttribute('aria-label') || add.disabled) return null;
        const gap = post.getBoundingClientRect().left - add.getBoundingClientRect().right;
        return gap >= 0 && gap < 30 ? add : null;
    };
    fields().at(-1).focus();
    if (!(await until(10, () => findAdd() !== null))) return false;
    findAdd().click();
    if (!(await until(5, () => fields().length === count + 1))) return false;
    await wait(300);
    const field = fields().at(-1);
    field.focus();
    if (text === '') return true;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, text);
    field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    await wait(300);
    return fields().at(-1).value.trim() === text.trim();
})
