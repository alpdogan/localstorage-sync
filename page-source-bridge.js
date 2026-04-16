(function () {
  const CONFIG_EVENT = "TOKEN_SYNC_SOURCE_CONFIG";
  const STORAGE_CHANGED_EVENT = "TOKEN_SYNC_SOURCE_STORAGE_CHANGED";
  const lastValuesByKey = new Map();
  let observedKeys = [];
  let watcherStarted = false;

  window.addEventListener(CONFIG_EVENT, (event) => {
    const incomingKeys = event?.detail?.storageKeys;

    if (Array.isArray(incomingKeys) && incomingKeys.length > 0) {
      observedKeys = incomingKeys.filter(
        (key) => typeof key === "string" && key.trim().length > 0
      );
    }

    if (!watcherStarted) {
      watcherStarted = true;
      emitAllKeysIfChanged(observedKeys);
      window.setInterval(() => emitAllKeysIfChanged(observedKeys), 1000);
    }
  });

  const originalSetItem = window.localStorage.setItem.bind(window.localStorage);
  window.localStorage.setItem = function patchedSetItem(key, value) {
    originalSetItem(key, value);
    emitKeyIfChanged(key);
  };

  function emitAllKeysIfChanged(keys) {
    for (const key of keys) {
      emitKeyIfChanged(key);
    }
  }

  function emitKeyIfChanged(key) {
    if (typeof key !== "string" || !key) {
      return;
    }

    const currentValue = window.localStorage.getItem(key);

    if (typeof currentValue !== "string" || !currentValue) {
      return;
    }

    if (currentValue === lastValuesByKey.get(key)) {
      return;
    }

    lastValuesByKey.set(key, currentValue);

    window.dispatchEvent(
      new window.CustomEvent(STORAGE_CHANGED_EVENT, {
        detail: { key, value: currentValue }
      })
    );
  }
})();
