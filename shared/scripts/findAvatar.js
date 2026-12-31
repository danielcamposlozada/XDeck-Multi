(() => {
    // The photo of the account the page is signed in as, for the Replies sheet. 𝕏 names every
    // photo "@name", so the app can tell whose it is and drops any that isn't the user's.
    let tries = 0;
    const look = () => {
        const photo = [...document.querySelectorAll('header img[alt^="@"], nav img[alt^="@"]')]
            .find((image) => image.src.startsWith('https://pbs.twimg.com/profile_images/'));
        if (photo) {
            const message = JSON.stringify({ type: "avatar", body: `${photo.alt} ${photo.src}` });
            webkit.messageHandlers.handler.postMessage(message);
        } else if (++tries < 30) {
            setTimeout(look, 2000);
        }
    };
    look();
})();
