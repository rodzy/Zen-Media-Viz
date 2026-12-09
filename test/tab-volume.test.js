// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import {
  VOLUME_MESSAGE,
  releaseVolume,
  releaseVolumeScriptUrl,
  requestVolume,
  setVolume,
  volumeScriptUrl,
  watchVolumes,
} from "../src/tab-volume.js";

function fakeFrameScope() {
  const page = document.implementation.createHTMLDocument();
  return {
    content: { document: page },
    sendAsyncMessage: vi.fn(),
    addEventListener: (type, listener, capture) => page.addEventListener(type, listener, capture),
    removeEventListener: (type, listener, capture) =>
      page.removeEventListener(type, listener, capture),
  };
}

function mediaIn({ content: { document } }, { volume, paused = true }) {
  const element = document.createElement("audio");
  element.volume = volume;
  Object.defineProperty(element, "paused", { value: paused });
  document.body.append(element);
  return element;
}

function youtubePlayerIn({ content: { document } }, siteVolume) {
  const element = document.createElement("div");
  element.id = "movie_player";
  const player = {
    getVolume: () => siteVolume,
    setVolume: vi.fn((volume) => {
      siteVolume = volume;
    }),
  };
  element.wrappedJSObject = player;
  document.body.append(element);
  return player;
}

function runFrameScript(url, scope) {
  const source = decodeURIComponent(url.slice("data:,".length));
  new Function(source).call(scope);
}

function siteSetsVolume(element, volume) {
  element.volume = volume;
  element.dispatchEvent(new Event("volumechange"));
}

const reported = (scope) => scope.sendAsyncMessage.mock.calls.map(([, { volume }]) => volume);

describe("volumeScriptUrl", () => {
  it("reports the volume of the media playing in the tab", () => {
    const scope = fakeFrameScope();
    mediaIn(scope, { volume: 0.2 });
    mediaIn(scope, { volume: 0.6, paused: false });

    runFrameScript(volumeScriptUrl(null), scope);

    expect(scope.sendAsyncMessage).toHaveBeenCalledWith(VOLUME_MESSAGE, { volume: 0.6 });
  });

  it("reports no volume for a tab without media", () => {
    const scope = fakeFrameScope();

    runFrameScript(volumeScriptUrl(null), scope);

    expect(reported(scope)).toEqual([null]);
  });

  it("sets the volume of every media element in the tab", () => {
    const scope = fakeFrameScope();
    const elements = [mediaIn(scope, { volume: 1 }), mediaIn(scope, { volume: 0.8 })];

    runFrameScript(volumeScriptUrl(0.3), scope);

    expect(elements.map(({ volume }) => volume)).toEqual([0.3, 0.3]);
    expect(reported(scope)).toEqual([0.3]);
  });

  it("reports again whenever the site changes the volume", () => {
    const scope = fakeFrameScope();
    const element = mediaIn(scope, { volume: 0.5 });
    runFrameScript(volumeScriptUrl(null), scope);

    siteSetsVolume(element, 0.9);

    expect(reported(scope)).toEqual([0.5, 0.9]);
  });

  it("starts a new track at the volume chosen with the slider", () => {
    const scope = fakeFrameScope();
    mediaIn(scope, { volume: 0.85 });
    runFrameScript(volumeScriptUrl(0.2), scope);
    const nextTrack = mediaIn(scope, { volume: 0.85 });

    nextTrack.dispatchEvent(new Event("loadstart"));

    expect(nextTrack.volume).toBe(0.2);
  });

  it("follows the site's own volume control after a volume was chosen", () => {
    const scope = fakeFrameScope();
    const element = mediaIn(scope, { volume: 0.85 });
    runFrameScript(volumeScriptUrl(0.2), scope);
    siteSetsVolume(element, 0.6);
    const nextTrack = mediaIn(scope, { volume: 0.85 });

    nextTrack.dispatchEvent(new Event("play"));

    expect(nextTrack.volume).toBe(0.6);
  });

  it("leaves new tracks at the site's volume until a volume is chosen", () => {
    const scope = fakeFrameScope();
    runFrameScript(volumeScriptUrl(null), scope);
    const nextTrack = mediaIn(scope, { volume: 0.85 });

    nextTrack.dispatchEvent(new Event("loadstart"));

    expect(nextTrack.volume).toBe(0.85);
  });

  it("ignores volume events from elements that aren't media", () => {
    const scope = fakeFrameScope();
    mediaIn(scope, { volume: 0.85 });
    runFrameScript(volumeScriptUrl(0.2), scope);
    const decoy = scope.content.document.createElement("div");
    scope.content.document.body.append(decoy);
    decoy.dispatchEvent(new Event("volumechange"));
    decoy.dispatchEvent(new Event("play"));
    const nextTrack = mediaIn(scope, { volume: 0.85 });

    nextTrack.dispatchEvent(new Event("loadstart"));

    expect(nextTrack.volume).toBe(0.2);
  });

  it("stops holding the chosen volume once released", () => {
    const scope = fakeFrameScope();
    mediaIn(scope, { volume: 0.85 });
    runFrameScript(volumeScriptUrl(0.2), scope);
    runFrameScript(releaseVolumeScriptUrl(), scope);
    const nextTrack = mediaIn(scope, { volume: 0.85 });

    nextTrack.dispatchEvent(new Event("loadstart"));

    expect(nextTrack.volume).toBe(0.85);
  });

  it("can still hold a volume chosen after being released", () => {
    const scope = fakeFrameScope();
    runFrameScript(releaseVolumeScriptUrl(), scope);
    runFrameScript(volumeScriptUrl(0.2), scope);
    const nextTrack = mediaIn(scope, { volume: 0.85 });

    nextTrack.dispatchEvent(new Event("loadstart"));

    expect(nextTrack.volume).toBe(0.2);
  });

  it("stops reporting volume changes once released", () => {
    const scope = fakeFrameScope();
    const element = mediaIn(scope, { volume: 0.5 });
    runFrameScript(volumeScriptUrl(null), scope);
    runFrameScript(releaseVolumeScriptUrl(), scope);

    siteSetsVolume(element, 0.9);

    expect(reported(scope)).toEqual([0.5]);
  });

  it("ignores volume changes on media that isn't the one playing", () => {
    const scope = fakeFrameScope();
    mediaIn(scope, { volume: 0.85, paused: false });
    const fadingOut = mediaIn(scope, { volume: 0.85 });
    runFrameScript(volumeScriptUrl(0.3), scope);
    siteSetsVolume(fadingOut, 0);
    const nextTrack = mediaIn(scope, { volume: 0.85 });

    nextTrack.dispatchEvent(new Event("loadstart"));

    expect(nextTrack.volume).toBe(0.3);
  });

  it("falls back to the media when YouTube's player throws", () => {
    const scope = fakeFrameScope();
    const player = youtubePlayerIn(scope, 5);
    player.getVolume = () => {
      throw new Error("not ready");
    };
    player.setVolume.mockImplementation(() => {
      throw new Error("not ready");
    });
    const element = mediaIn(scope, { volume: 0.4, paused: false });

    runFrameScript(volumeScriptUrl(0.2), scope);

    expect(element.volume).toBe(0.2);
    expect(reported(scope)).toEqual([0.2]);
  });

  it("reads YouTube's own volume where the page has YouTube's player", () => {
    const scope = fakeFrameScope();
    youtubePlayerIn(scope, 5);
    mediaIn(scope, { volume: 0.0426, paused: false });

    runFrameScript(volumeScriptUrl(null), scope);

    expect(reported(scope)).toEqual([0.05]);
  });

  it("falls back to the media's volume when YouTube's player reports nonsense", () => {
    const scope = fakeFrameScope();
    youtubePlayerIn(scope, "loud");
    mediaIn(scope, { volume: 0.4, paused: false });

    runFrameScript(volumeScriptUrl(null), scope);

    expect(reported(scope)).toEqual([0.4]);
  });

  it("sets the volume through YouTube's player so its own slider follows", () => {
    const scope = fakeFrameScope();
    const player = youtubePlayerIn(scope, 5);
    const element = mediaIn(scope, { volume: 0.0426 });

    runFrameScript(volumeScriptUrl(0.3), scope);

    expect(player.setVolume).toHaveBeenCalledWith(30);
    expect(element.volume).toBe(0.0426);
    expect(reported(scope)).toEqual([0.3]);
  });

  it("leaves new tracks to YouTube's player", () => {
    const scope = fakeFrameScope();
    youtubePlayerIn(scope, 5);
    runFrameScript(volumeScriptUrl(0.3), scope);
    const nextTrack = mediaIn(scope, { volume: 0.2556 });

    nextTrack.dispatchEvent(new Event("loadstart"));

    expect(nextTrack.volume).toBe(0.2556);
  });

  it("listens for volume changes only once per tab", () => {
    const scope = fakeFrameScope();
    const element = mediaIn(scope, { volume: 0.5 });
    runFrameScript(volumeScriptUrl(null), scope);
    runFrameScript(volumeScriptUrl(0.4), scope);

    siteSetsVolume(element, 0.7);

    expect(reported(scope)).toEqual([0.5, 0.4, 0.7]);
  });
});

function fakeBrowser() {
  return { messageManager: { loadFrameScript: vi.fn() } };
}

const loadedScripts = (browser) =>
  browser.messageManager.loadFrameScript.mock.calls.map(([url]) => url);

describe("requestVolume, setVolume and releaseVolume", () => {
  it("tells the tab to release its volume listeners", () => {
    const browser = fakeBrowser();

    releaseVolume(browser);

    expect(loadedScripts(browser)).toEqual([releaseVolumeScriptUrl()]);
  });

  it("asks the tab for its volume", () => {
    const browser = fakeBrowser();

    requestVolume(browser);

    expect(loadedScripts(browser)).toEqual([volumeScriptUrl(null)]);
  });

  it("sends the tab a new volume", () => {
    const browser = fakeBrowser();

    setVolume(browser, 0.4);

    expect(loadedScripts(browser)).toEqual([volumeScriptUrl(0.4)]);
  });
});

function fakeWindowMessageManager() {
  const listeners = new Map();
  return {
    addMessageListener: (name, listener) => listeners.set(name, listener),
    removeMessageListener: (name) => listeners.delete(name),
    deliver: (target, volume) => listeners.get(VOLUME_MESSAGE)?.({ target, data: { volume } }),
  };
}

describe("watchVolumes", () => {
  it("passes each tab's reported volume on", () => {
    const messageManager = fakeWindowMessageManager();
    const onVolume = vi.fn();
    const browser = fakeBrowser();
    watchVolumes(messageManager, onVolume, new AbortController());

    messageManager.deliver(browser, 0.7);

    expect(onVolume).toHaveBeenCalledWith(browser, 0.7);
  });

  it("stops listening when aborted", () => {
    const messageManager = fakeWindowMessageManager();
    const onVolume = vi.fn();
    const teardown = new AbortController();
    watchVolumes(messageManager, onVolume, teardown);

    teardown.abort();
    messageManager.deliver(fakeBrowser(), 0.7);

    expect(onVolume).not.toHaveBeenCalled();
  });
});
