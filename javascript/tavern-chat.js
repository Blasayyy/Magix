(() => {
    const chatOrigin = "https://magix.apps-de-cours.com";
    const theme = JSON.stringify({
        fontColor: "#f0e1c3",
        backgroundColor: "rgba(33, 29, 24, 0.88)",
        fontSize: "13px",
        hideIcons: true,
        inputBackgroundColor: "#33271e",
        inputFontColor: "#fff1d6",
        padding: "4px",
        memberListFontColor: "#e7c586",
        memberListBackgroundColor: "#2c231b",
        borderColor: "#594331"
    });

    document.addEventListener("load", (event) => {
        const frame = event.target;
        if (!(frame instanceof HTMLIFrameElement) || !frame.matches(".tavern-chat iframe")) {
            return;
        }

        // Give the remote chat app time to register its documented message listener.
        window.setTimeout(() => frame.contentWindow?.postMessage(theme, chatOrigin), 100);
    }, { capture: true });
})();
