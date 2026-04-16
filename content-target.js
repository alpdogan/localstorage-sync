(function () {
  if (window.__localStorageSyncTargetInjected) {
    return;
  }

  window.__localStorageSyncTargetInjected = true;

  safeSendMessage({ type: "TOKEN_SYNC_GET_SETTINGS" }, (response) => {
    const targetDomains = response?.settings?.targetDomains;

    if (!Array.isArray(targetDomains) || !targetDomains.includes(window.location.origin)) {
      return;
    }

    injectPageScript("page-target-bridge.js", () => {
      chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
        if (message?.type === "TOKEN_SYNC_TARGET_PING") {
          sendResponse({ ok: true });
          return;
        }

        if (message?.type !== "TOKEN_SYNC_TARGET_APPLY_STORAGE_VALUE") {
          return;
        }

        window.dispatchEvent(
          new window.CustomEvent("TOKEN_SYNC_TARGET_APPLY_STORAGE_VALUE", {
            detail: {
              key: message.key,
              value: message.value,
              shouldPromptReload: Boolean(message.shouldPromptReload)
            }
          })
        );

        sendResponse({ ok: true });
      });

      safeSendMessage({ type: "TOKEN_SYNC_TARGET_READY" });
    });
  });

  function injectPageScript(fileName, onLoad) {
    const script = document.createElement("script");
    script.src = chrome.runtime.getURL(fileName);
    script.async = false;
    script.onload = () => {
      onLoad?.();
      script.remove();
    };
    (document.head || document.documentElement).appendChild(script);
  }

  function safeSendMessage(message, callback) {
    try {
      if (!chrome?.runtime?.id) {
        callback?.(null);
        return;
      }

      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) {
          callback?.(null);
          return;
        }

        callback?.(response);
      });
    } catch {
      callback?.(null);
    }
  }
})();
