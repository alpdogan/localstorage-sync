const EMPTY_DEFAULT_SETTINGS = {
  sourceDomains: [],
  targetDomains: [],
  storageKeys: [],
  confirmReloadForKeys: []
};
const USER_SETTINGS_FLAG_KEY = "hasUserConfiguredSettings";

let bundledDefaultsPromise = null;
let latestValuesByKey = {};

chrome.runtime.onInstalled.addListener(async () => {
  await ensureSettings();
  await injectOpenTabs();
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureSettings();
  await injectOpenTabs();
});

chrome.action.onClicked.addListener(() => {
  chrome.runtime.openOptionsPage();
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "TOKEN_SYNC_SOURCE_STORAGE_CHANGED") {
    handleSourceStorageChanged(message, sender)
      .then((ok) => sendResponse({ ok }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message?.type === "TOKEN_SYNC_TARGET_READY") {
    handleTargetReady(sender)
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message?.type === "TOKEN_SYNC_GET_SETTINGS") {
    getSettings().then((settings) => sendResponse({ ok: true, settings }));
    return true;
  }

  if (message?.type === "TOKEN_SYNC_SAVE_SETTINGS") {
    saveSettings(message.settings)
      .then((settings) => sendResponse({ ok: true, settings }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== "complete") {
    return;
  }

  handleTabUpdated(tabId, tab).catch(() => {});
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    await ensureContentScriptInjected(tab);
    await handleTabUpdated(tabId, tab);
  } catch {
    // Ignore transient tab errors.
  }
});

async function handleSourceStorageChanged(message, sender) {
  const settings = await getSettings();
  const senderOrigin = getOriginFromUrl(sender.tab?.url);
  const { key, value } = message;

  if (!senderOrigin || !settings.sourceDomains.includes(senderOrigin)) {
    return false;
  }

  if (!settings.storageKeys.includes(key)) {
    return false;
  }

  if (typeof value !== "string" || value.length === 0) {
    return false;
  }

  latestValuesByKey[key] = value;
  await broadcastValueToTargets(settings, key, value);
  return true;
}

async function handleTargetReady(sender) {
  const settings = await getSettings();
  const senderOrigin = getOriginFromUrl(sender.tab?.url);

  if (!senderOrigin || !settings.targetDomains.includes(senderOrigin)) {
    return;
  }

  for (const key of settings.storageKeys) {
    const value = latestValuesByKey[key];

    if (typeof value !== "string" || value.length === 0) {
      continue;
    }

    sendValueToTab(sender.tab?.id, key, value, settings.confirmReloadForKeys);
  }
}

async function handleTabUpdated(tabId, tab) {
  const settings = await getSettings();
  const tabOrigin = getOriginFromUrl(tab.url);

  if (!tabOrigin || !settings.targetDomains.includes(tabOrigin)) {
    return;
  }

  await ensureTargetTabReady(tabId, tabOrigin);

  for (const key of settings.storageKeys) {
    const value = latestValuesByKey[key];

    if (typeof value !== "string" || value.length === 0) {
      continue;
    }

    sendValueToTab(tabId, key, value, settings.confirmReloadForKeys);
  }
}

async function broadcastValueToTargets(settings, key, value) {
  const tabs = await chrome.tabs.query({});

  for (const tab of tabs) {
    const tabOrigin = getOriginFromUrl(tab.url);

    if (!tabOrigin || !settings.targetDomains.includes(tabOrigin)) {
      continue;
    }

    await ensureTargetTabReady(tab.id, tabOrigin);
    sendValueToTab(tab.id, key, value, settings.confirmReloadForKeys);
  }
}

function sendValueToTab(tabId, key, value, confirmReloadForKeys) {
  if (!tabId) {
    return;
  }

  chrome.tabs.sendMessage(tabId, {
    type: "TOKEN_SYNC_TARGET_APPLY_STORAGE_VALUE",
    key,
    value,
    shouldPromptReload: confirmReloadForKeys.includes(key)
  });
}

async function ensureSettings() {
  const bundledDefaults = await getBundledDefaults();
  const stored = await chrome.storage.sync.get(null);
  const normalized = resolveEffectiveSettings(stored, bundledDefaults);
  await chrome.storage.sync.set({
    ...normalized,
    [USER_SETTINGS_FLAG_KEY]: Boolean(stored[USER_SETTINGS_FLAG_KEY])
  });
  return normalized;
}

async function getSettings() {
  const bundledDefaults = await getBundledDefaults();
  const stored = await chrome.storage.sync.get(null);
  return resolveEffectiveSettings(stored, bundledDefaults);
}

async function saveSettings(settings) {
  const bundledDefaults = await getBundledDefaults();
  const normalized = normalizeSettings(settings || {}, bundledDefaults);
  await chrome.storage.sync.set({
    ...normalized,
    [USER_SETTINGS_FLAG_KEY]: true
  });
  return normalized;
}

function normalizeSettings(settings, defaults) {
  return {
    sourceDomains: normalizeOriginList(
      settings.sourceDomains,
      defaults.sourceDomains
    ),
    targetDomains: normalizeOriginList(
      settings.targetDomains,
      defaults.targetDomains
    ),
    storageKeys: normalizeStringList(
      settings.storageKeys,
      defaults.storageKeys
    ),
    confirmReloadForKeys: normalizeStringList(
      settings.confirmReloadForKeys,
      defaults.confirmReloadForKeys
    )
  };
}

async function getBundledDefaults() {
  if (!bundledDefaultsPromise) {
    bundledDefaultsPromise = loadBundledDefaults();
  }

  return bundledDefaultsPromise;
}

function resolveEffectiveSettings(storedSettings, bundledDefaults) {
  if (
    !storedSettings[USER_SETTINGS_FLAG_KEY] &&
    hasAnyConfiguredSettings(bundledDefaults)
  ) {
    return normalizeSettings(bundledDefaults, EMPTY_DEFAULT_SETTINGS);
  }

  return normalizeSettings(storedSettings, EMPTY_DEFAULT_SETTINGS);
}

async function loadBundledDefaults() {
  const localDefaults = await readPackagedJson("defaults.local.json");

  if (localDefaults) {
    return normalizeSettings(localDefaults, EMPTY_DEFAULT_SETTINGS);
  }

  const publicDefaults = await readPackagedJson("defaults.public.json");
  return normalizeSettings(publicDefaults || {}, EMPTY_DEFAULT_SETTINGS);
}

function hasAnyConfiguredSettings(settings) {
  return (
    settings.sourceDomains.length > 0 ||
    settings.targetDomains.length > 0 ||
    settings.storageKeys.length > 0 ||
    settings.confirmReloadForKeys.length > 0
  );
}

async function injectOpenTabs() {
  const tabs = await chrome.tabs.query({});

  for (const tab of tabs) {
    await ensureContentScriptInjected(tab);
  }
}

async function ensureContentScriptInjected(tab) {
  const settings = await getSettings();
  const origin = getOriginFromUrl(tab.url);

  if (!tab.id || !origin) {
    return;
  }

  if (settings.sourceDomains.includes(origin)) {
    await executeContentScript(tab.id, "content-source.js");
  }

  if (settings.targetDomains.includes(origin)) {
    await executeContentScript(tab.id, "content-target.js");
  }
}

async function ensureTargetTabReady(tabId, origin) {
  if (!tabId || !origin) {
    return;
  }

  try {
    const response = await chrome.tabs.sendMessage(tabId, {
      type: "TOKEN_SYNC_TARGET_PING"
    });

    if (response?.ok) {
      return;
    }
  } catch {
    // Content script may not be injected yet.
  }

  await executeContentScript(tabId, "content-target.js");
}

async function executeContentScript(tabId, file) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: [file]
    });
  } catch {
    // Ignore restricted pages and duplicate injections.
  }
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

function normalizeStringList(value, fallback) {
  const list = Array.isArray(value) ? value : fallback;
  return [
    ...new Set(
      list
        .map((item) => (typeof item === "string" ? item.trim() : ""))
        .filter(Boolean)
    )
  ];
}

function normalizeOriginList(value, fallback) {
  const list = Array.isArray(value) ? value : fallback;
  const normalized = [];

  for (const item of list) {
    if (typeof item !== "string" || item.trim().length === 0) {
      continue;
    }

    try {
      normalized.push(new URL(item.trim()).origin);
    } catch {
      continue;
    }
  }

  return normalized.length > 0
    ? [...new Set(normalized)]
    : [...new Set(fallback)];
}

function getOriginFromUrl(url) {
  if (typeof url !== "string" || url.length === 0) {
    return null;
  }

  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}
