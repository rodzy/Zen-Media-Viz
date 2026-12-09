export const VOLUME_MESSAGE = "zen-media-viz:volume";

function youtubeVolume(document) {
  const player = document.getElementById("movie_player")?.wrappedJSObject;
  if (typeof player?.getVolume !== "function" || typeof player.setVolume !== "function") {
    return null;
  }
  return {
    read: () => {
      const percent = player.getVolume();
      return Number.isFinite(percent) ? percent / 100 : null;
    },
    write: (volume) => player.setVolume(Math.round(volume * 100)),
  };
}

function syncPageVolume(scope, messageName, volume, findSiteVolume) {
  const media = () => [...scope.content.document.querySelectorAll("audio, video")];
  const isMedia = ({ localName }) => localName === "audio" || localName === "video";
  const siteVolume = () => findSiteVolume(scope.content.document);
  const report = () => {
    const elements = media();
    const source = elements.find(({ paused }) => !paused) ?? elements[0];
    const current = siteVolume()?.read() ?? source?.volume ?? null;
    scope.sendAsyncMessage(messageName, { volume: current });
  };
  const followSite = ({ target }) => {
    if (!isMedia(target)) return;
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
  if (!scope.zenMediaVizListening) {
    scope.zenMediaVizListening = true;
    scope.addEventListener("volumechange", followSite, true);
    scope.addEventListener("loadstart", keepChosen, true);
    scope.addEventListener("play", keepChosen, true);
  }
  if (volume !== null) {
    const site = siteVolume();
    if (site) site.write(volume);
    else choose(volume);
  }
  report();
}

function forgetPageVolume(scope) {
  scope.zenMediaVizChosenVolume = null;
}

export function volumeScriptUrl(volume) {
  const message = JSON.stringify(VOLUME_MESSAGE);
  const source = `(${syncPageVolume})(this, ${message}, ${volume}, ${youtubeVolume})`;
  return `data:,${encodeURIComponent(source)}`;
}

export function forgetVolumeScriptUrl() {
  return `data:,${encodeURIComponent(`(${forgetPageVolume})(this)`)}`;
}

const loadScript = (browser, url) => browser.messageManager?.loadFrameScript(url, false);

const loadVolumeScript = (browser, volume) => loadScript(browser, volumeScriptUrl(volume));

export const requestVolume = (browser) => loadVolumeScript(browser, null);

export const setVolume = (browser, volume) => loadVolumeScript(browser, volume);

export const forgetVolume = (browser) => loadScript(browser, forgetVolumeScriptUrl());

export function watchVolumes(messageManager, onVolume, { signal }) {
  const listener = ({ target, data }) => onVolume(target, data.volume);
  messageManager.addMessageListener(VOLUME_MESSAGE, listener);
  signal.addEventListener(
    "abort",
    () => messageManager.removeMessageListener(VOLUME_MESSAGE, listener),
    { once: true },
  );
}
