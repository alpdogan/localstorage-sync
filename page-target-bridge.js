(function () {
  const TARGET_APPLY_EVENT = "TOKEN_SYNC_TARGET_APPLY_STORAGE_VALUE";

  let refreshPromptShown = false;

  window.addEventListener(TARGET_APPLY_EVENT, (event) => {
    const key = event?.detail?.key;
    const incomingValue = event?.detail?.value;
    const shouldPromptReload = Boolean(event?.detail?.shouldPromptReload);

    if (typeof key !== "string" || !key || typeof incomingValue !== "string") {
      return;
    }

    const currentValue = window.localStorage.getItem(key);

    if (currentValue === incomingValue) {
      return;
    }

    window.localStorage.setItem(key, incomingValue);

    if (!shouldPromptReload || refreshPromptShown) {
      return;
    }

    refreshPromptShown = true;

    window.setTimeout(() => {
      try {
        const shouldReload = window.confirm(
          `${key} was updated. Would you like to reload the page?`
        );

        if (shouldReload) {
          window.location.reload();
        }
      } finally {
        refreshPromptShown = false;
      }
    }, 100);
  });
})();
