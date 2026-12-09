import { logError } from "./log.js";

export const VOLUME_MESSAGE = "zen-media-viz:volume";

function youtubeVolume(document) {
  const player = document.getElementById("movie_player")?.wrappedJSObject;
  if (typeof player?.getVolume !== "function" || typeof player.setVolume !== "function") {
    return null;
  }
  return {
    read: () => {
      try {
        const percent = player.getVolume();
        return Number.isFinite(percent) ? percent / 100 : null;
      } catch {
        return null;
      }
    },
    write: (volume) => {
      try {
        player.setVolume(Math.round(volume * 100));
        return true;
      } catch {
        return false;
      }
    },
  };
}

function syncPageVolume(scope, messageName, volume, findSiteVolume) {
  const media = () => [...scope.content.document.querySelectorAll("audio, video")];
  const playingMedia = () => {
    const elements = media();
    return elements.find(({ paused }) => !paused) ?? elements[0] ?? null;
  };
  const isMedia = ({ localName }) => localName === "audio" || localName === "video";
  const siteVolume = () => findSiteVolume(scope.content.document);
  const report = () => {
    const current = siteVolume()?.read() ?? playingMedia()?.volume ?? null;
    scope.sendAsyncMessage(messageName, { volume: current });
  };
  const followSite = ({ target }) => {
    if (target !== playingMedia()) return;
    if (scope.zenMediaVizChosenVolume !== null) scope.zenMediaVizChosenVolume = target.volume;
    report();
  };
  const keepChosen = ({ target }) => {
    if (!isMedia(target)) return;
    const chosen = scope.zenMediaVizChosenVolume;
    if (chosen !== null && target.volume !== chosen) target.volume = chosen;
    report();
  };
  const choose = (chosen) => {
    scope.zenMediaVizChosenVolume = chosen;
    for (const element of media()) element.volume = chosen;
  };
  scope.zenMediaVizChosenVolume ??= null;
  if (!scope.zenMediaVizListeners) {
    scope.zenMediaVizListeners = {
      volumechange: followSite,
      loadstart: keepChosen,
      play: keepChosen,
    };
    for (const [type, listener] of Object.entries(scope.zenMediaVizListeners)) {
      scope.addEventListener(type, listener, true);
    }
  }
  if (volume !== null && !siteVolume()?.write(volume)) choose(volume);
  report();
}

function releasePageVolume(scope) {
  for (const [type, listener] of Object.entries(scope.zenMediaVizListeners ?? {})) {
    scope.removeEventListener(type, listener, true);
  }
  scope.zenMediaVizListeners = null;
  scope.zenMediaVizChosenVolume = null;
}

export function volumeScriptUrl(volume) {
  const message = JSON.stringify(VOLUME_MESSAGE);
  const source = `(${syncPageVolume})(this, ${message}, ${volume}, ${youtubeVolume})`;
  return `data:,${encodeURIComponent(source)}`;
}

export function releaseVolumeScriptUrl() {
  return `data:,${encodeURIComponent(`(${releasePageVolume})(this)`)}`;
}

function loadScript(browser, url) {
  try {
    browser.messageManager?.loadFrameScript(url, false);
  } catch (error) {
    logError(error);
  }
}

const loadVolumeScript = (browser, volume) => loadScript(browser, volumeScriptUrl(volume));

export const requestVolume = (browser) => loadVolumeScript(browser, null);

export const setVolume = (browser, volume) => loadVolumeScript(browser, volume);

export const releaseVolume = (browser) => loadScript(browser, releaseVolumeScriptUrl());

export function watchVolumes(messageManager, onVolume, { signal }) {
  const listener = ({ target, data }) => onVolume(target, data.volume);
  messageManager.addMessageListener(VOLUME_MESSAGE, listener);
  signal.addEventListener(
    "abort",
    () => messageManager.removeMessageListener(VOLUME_MESSAGE, listener),
    { once: true },
  );
}
