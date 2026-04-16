const sourceDomainsInput = document.getElementById("sourceDomains");
const targetDomainsInput = document.getElementById("targetDomains");
const storageKeysInput = document.getElementById("storageKeys");
const confirmReloadForKeysInput = document.getElementById("confirmReloadForKeys");
const saveButton = document.getElementById("saveButton");
const resetButton = document.getElementById("resetButton");
const statusMessage = document.getElementById("statusMessage");
const EMPTY_DEFAULT_SETTINGS = {
  sourceDomains: [],
  targetDomains: [],
  storageKeys: [],
  confirmReloadForKeys: []
};

let bundledDefaults = EMPTY_DEFAULT_SETTINGS;

initialize();

async function initialize() {
  bundledDefaults = await loadBundledDefaults();
  saveButton.addEventListener("click", saveSettings);
  resetButton.addEventListener("click", () => renderSettings(bundledDefaults));
  loadSettings();
}

function loadSettings() {
  chrome.runtime.sendMessage({ type: "TOKEN_SYNC_GET_SETTINGS" }, (response) => {
    renderSettings(response?.settings || bundledDefaults);
  });
}

function saveSettings() {
  const settings = {
    sourceDomains: parseLines(sourceDomainsInput.value),
    targetDomains: parseLines(targetDomainsInput.value),
    storageKeys: parseLines(storageKeysInput.value),
    confirmReloadForKeys: parseLines(confirmReloadForKeysInput.value)
  };

  chrome.runtime.sendMessage(
    { type: "TOKEN_SYNC_SAVE_SETTINGS", settings },
    (response) => {
      if (!response?.ok) {
        setStatus("Could not save settings.", true);
        return;
      }

      renderSettings(response.settings);
      setStatus("Settings saved.");
    }
  );
}

function renderSettings(settings) {
  sourceDomainsInput.value = formatLines(settings.sourceDomains);
  targetDomainsInput.value = formatLines(settings.targetDomains);
  storageKeysInput.value = formatLines(settings.storageKeys);
  confirmReloadForKeysInput.value = formatLines(settings.confirmReloadForKeys);
}

function parseLines(value) {
  return [...new Set(
    value
      .split("\n")
      .map((item) => item.trim())
      .filter(Boolean)
  )];
}

function formatLines(values) {
  return Array.isArray(values) ? values.join("\n") : "";
}

function setStatus(message, isError = false) {
  statusMessage.textContent = message;
  statusMessage.style.color = isError ? "#dc2626" : "";

  window.clearTimeout(setStatus.timeoutId);
  setStatus.timeoutId = window.setTimeout(() => {
    statusMessage.textContent = "";
    statusMessage.style.color = "";
  }, 2400);
}

async function loadBundledDefaults() {
  const localDefaults = await readPackagedJson("defaults.local.json");

  if (localDefaults) {
    return normalizeSettings(localDefaults);
  }

  const publicDefaults = await readPackagedJson("defaults.public.json");
  return normalizeSettings(publicDefaults || {});
}

async function readPackagedJson(fileName) {
  try {
    const response = await fetch(chrome.runtime.getURL(fileName), {
      cache: "no-store"
    });

    if (!response.ok) {
      return null;
    }

    return await response.json();
  } catch {
    return null;
  }
}

function normalizeSettings(settings) {
  return {
    sourceDomains: normalizeLines(settings.sourceDomains),
    targetDomains: normalizeLines(settings.targetDomains),
    storageKeys: normalizeLines(settings.storageKeys),
    confirmReloadForKeys: normalizeLines(settings.confirmReloadForKeys)
  };
}

function normalizeLines(value) {
  return Array.isArray(value)
    ? [...new Set(value.filter((item) => typeof item === "string").map((item) => item.trim()).filter(Boolean))]
    : [];
}
