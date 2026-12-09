// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { startMediaViz } from "../src/runtime.js";
import { ARTWORK_STYLE_PREF } from "../src/settings.js";
import { VOLUME_MESSAGE, releaseVolumeScriptUrl, volumeScriptUrl } from "../src/tab-volume.js";
import report from "./fixtures/zen-1.24.3b.json" with { type: "json" };

const [recorded] = report.controllers.active;
const COVER = "https://a.test/cover.jpg";
const OTHER_COVER = "https://a.test/other.jpg";

class FakeController extends EventTarget {
  constructor(metadata) {
    super();
    this.metadata = metadata;
  }

  getMetadata() {
    return this.metadata;
  }

  change(metadata) {
    this.metadata = metadata;
    this.dispatchEvent(new Event("metadatachange"));
  }
}

function track(title, artist, src = COVER) {
  return { title, artist, album: "", artwork: [{ src, sizes: "96x96", type: "image/jpeg" }] };
}

function tab(controller) {
  controller.browser = {
    browsingContext: { mediaController: controller },
    messageManager: { loadFrameScript: vi.fn() },
  };
  return { linkedBrowser: controller.browser };
}

const sentScripts = ({ browser }) =>
  browser.messageManager.loadFrameScript.mock.calls.map(([url]) => url);
const sliderOf = (card) => card.querySelector(".zen-media-viz-volume");

function drag(slider, percent) {
  slider.value = String(percent);
  slider.dispatchEvent(new Event("input"));
}

function mountToolbar() {
  const parsed = new DOMParser().parseFromString(report.toolbar.html, "application/xml");
  const toolbar = document.importNode(parsed.documentElement, true);
  document.body.replaceChildren(toolbar);
  return toolbar;
}

const cardOf = (toolbar) => toolbar.querySelector(":scope > .zen-media-card");
const artworkSrc = (card) =>
  card.querySelector(".zen-media-viz-artwork")?.getAttribute("src") ?? null;
const settle = () => new Promise((resolve) => setTimeout(resolve));

function addCard(toolbar, title, artist) {
  const card = cardOf(toolbar).cloneNode(true);
  card.querySelector(".zen-media-viz-artwork")?.remove();
  card.querySelector(".zen-media-title").textContent = title;
  card.querySelector(".zen-media-artist").textContent = artist;
  toolbar.append(card);
  return card;
}

let running = null;

function fakePrefs(style) {
  let observer = null;
  return {
    getStringPref: (name, fallback) => style ?? fallback,
    addObserver: (name, added) => {
      observer = added;
    },
    removeObserver: () => {
      observer = null;
    },
    setStyle(next) {
      style = next;
      observer?.observe(null, "nsPref:changed", ARTWORK_STYLE_PREF);
    },
  };
}

function fakeMediaQueries() {
  const queries = [];
  vi.spyOn(window, "matchMedia").mockImplementation((media) => {
    const query = Object.assign(new EventTarget(), { media, matches: true });
    queries.push(query);
    return query;
  });
  return queries;
}

function fakeWindowMessageManager() {
  const listeners = new Map();
  return {
    addMessageListener: (name, listener) => listeners.set(name, listener),
    removeMessageListener: (name) => listeners.delete(name),
    report: ({ browser }, volume) =>
      listeners.get(VOLUME_MESSAGE)?.({ target: browser, data: { volume } }),
  };
}

let messageManager = null;

function start(controllers, prefs = fakePrefs()) {
  messageManager = fakeWindowMessageManager();
  window.messageManager = messageManager;
  running = startMediaViz({ window, gBrowser: { tabs: controllers.map(tab) }, prefs });
  return running;
}

afterEach(() => {
  running?.destroy();
  running = null;
  vi.restoreAllMocks();
});

describe("startMediaViz", () => {
  it("shows artwork on the card of the playing tab", () => {
    const toolbar = mountToolbar();

    start([new FakeController(recorded.metadata)]);

    expect(artworkSrc(cardOf(toolbar))).toMatch(/^https:\/\/yt3\.googleusercontent\.com\//);
  });

  it.each([
    [1, "=w60-h60"],
    [2, "=w120-h120"],
    [4, "=w226-h226"],
  ])("picks an image big enough at a pixel density of %d", (ratio, size) => {
    const toolbar = mountToolbar();
    vi.spyOn(window, "devicePixelRatio", "get").mockReturnValue(ratio);

    start([new FakeController(recorded.metadata)]);

    expect(artworkSrc(cardOf(toolbar))).toContain(size);
  });

  it("asks for a sharper image again when the window moves to a denser screen", () => {
    const toolbar = mountToolbar();
    const queries = fakeMediaQueries();
    const ratio = vi.spyOn(window, "devicePixelRatio", "get").mockReturnValue(1);
    start([new FakeController(recorded.metadata)]);

    ratio.mockReturnValue(4);
    queries.at(-1).dispatchEvent(new Event("change"));

    expect(artworkSrc(cardOf(toolbar))).toContain("=w226-h226");
    expect(queries.at(-1).media).toBe("(resolution: 4dppx)");
  });

  it("marks the toolbar with the chosen artwork style", () => {
    const toolbar = mountToolbar();

    start([], fakePrefs("large"));

    expect(toolbar.getAttribute("zen-media-viz-style")).toBe("large");
  });

  it("puts the artwork behind the whole card in the background style", () => {
    const toolbar = mountToolbar();

    start([new FakeController(recorded.metadata)], fakePrefs("background"));

    expect(cardOf(toolbar).firstElementChild.classList.contains("zen-media-viz-artwork")).toBe(
      true,
    );
  });

  it.each(["large", "background"])("picks a cover-sized image in the %s style", (style) => {
    const toolbar = mountToolbar();
    vi.spyOn(window, "devicePixelRatio", "get").mockReturnValue(1);

    start([new FakeController(recorded.metadata)], fakePrefs(style));

    expect(artworkSrc(cardOf(toolbar))).toContain("=w544-h544");
  });

  it("restyles the cards when the artwork style setting changes", () => {
    const toolbar = mountToolbar();
    const prefs = fakePrefs();
    start([new FakeController(recorded.metadata)], prefs);

    prefs.setStyle("background");

    expect(toolbar.getAttribute("zen-media-viz-style")).toBe("background");
    expect(cardOf(toolbar).firstElementChild.classList.contains("zen-media-viz-artwork")).toBe(
      true,
    );
  });

  it("updates the artwork when the tab's metadata changes", () => {
    const toolbar = mountToolbar();
    const controller = new FakeController(track("Flames of Fate", "DJ Noriken"));
    start([controller]);

    controller.change(track("Flames of Fate", "DJ Noriken", OTHER_COVER));

    expect(artworkSrc(cardOf(toolbar))).toBe(OTHER_COVER);
  });

  it("follows the card when it switches to another track", async () => {
    const toolbar = mountToolbar();
    const controller = new FakeController(track("Flames of Fate", "DJ Noriken"));
    start([controller]);

    controller.metadata = track("Next Song", "Band", OTHER_COVER);
    cardOf(toolbar).querySelector(".zen-media-title").textContent = "Next Song";
    cardOf(toolbar).querySelector(".zen-media-artist").textContent = "Band";
    await settle();

    expect(artworkSrc(cardOf(toolbar))).toBe(OTHER_COVER);
  });

  it("adds artwork to a card that appears later", async () => {
    const toolbar = mountToolbar();
    start([
      new FakeController(track("Flames of Fate", "DJ Noriken")),
      new FakeController(track("Other Song", "Other Band", OTHER_COVER)),
    ]);

    const card = addCard(toolbar, "Other Song", "Other Band");
    await settle();

    expect(artworkSrc(card)).toBe(OTHER_COVER);
  });

  it("removes the artwork when the card no longer matches a playing tab", async () => {
    const toolbar = mountToolbar();
    start([new FakeController(track("Flames of Fate", "DJ Noriken"))]);

    cardOf(toolbar).querySelector(".zen-media-title").textContent = "Unknown";
    await settle();

    expect(artworkSrc(cardOf(toolbar))).toBeNull();
  });

  it("does not reread metadata when only the playback time changes", async () => {
    const toolbar = mountToolbar();
    const controller = new FakeController(track("Flames of Fate", "DJ Noriken"));
    start([controller]);
    const getMetadata = vi.spyOn(controller, "getMetadata");

    cardOf(toolbar).querySelector(".zen-media-current-time").textContent = "1:34";
    await settle();

    expect(getMetadata).not.toHaveBeenCalled();
  });

  it("keeps working and logs when reading metadata fails", async () => {
    const toolbar = mountToolbar();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const controller = new FakeController(track("Flames of Fate", "DJ Noriken"));
    start([controller]);
    const failure = new TypeError("boom");
    vi.spyOn(controller, "getMetadata").mockImplementationOnce(() => {
      throw failure;
    });

    controller.dispatchEvent(new Event("metadatachange"));
    controller.change(track("Flames of Fate", "DJ Noriken", OTHER_COVER));

    expect(error).toHaveBeenCalledWith("[zen-media-viz]", failure);
    expect(artworkSrc(cardOf(toolbar))).toBe(OTHER_COVER);
  });

  it("asks the playing tab for its volume", () => {
    mountToolbar();
    const controller = new FakeController(track("Flames of Fate", "DJ Noriken"));

    start([controller]);

    expect(sentScripts(controller)).toContain(volumeScriptUrl(null));
  });

  it("shows a volume slider at the volume the tab reports", () => {
    const toolbar = mountToolbar();
    const controller = new FakeController(track("Flames of Fate", "DJ Noriken"));
    start([controller]);

    messageManager.report(controller, 0.4);

    expect(sliderOf(cardOf(toolbar)).value).toBe("40");
  });

  it("shows no slider until the tab reports a volume", () => {
    const toolbar = mountToolbar();

    start([new FakeController(track("Flames of Fate", "DJ Noriken"))]);

    expect(sliderOf(cardOf(toolbar))).toBeNull();
  });

  it("follows volume changes made on the site", () => {
    const toolbar = mountToolbar();
    const controller = new FakeController(track("Flames of Fate", "DJ Noriken"));
    start([controller]);
    messageManager.report(controller, 0.4);

    messageManager.report(controller, 0.75);

    expect(sliderOf(cardOf(toolbar)).value).toBe("75");
  });

  it("sets the playing tab's volume when its slider moves", () => {
    const toolbar = mountToolbar();
    const controller = new FakeController(track("Flames of Fate", "DJ Noriken"));
    start([controller]);
    messageManager.report(controller, 0.4);

    drag(sliderOf(cardOf(toolbar)), 30);

    expect(sentScripts(controller).at(-1)).toBe(volumeScriptUrl(0.3));
  });

  it("removes the slider when the card no longer matches a playing tab", async () => {
    const toolbar = mountToolbar();
    const controller = new FakeController(track("Flames of Fate", "DJ Noriken"));
    start([controller]);
    messageManager.report(controller, 0.4);

    cardOf(toolbar).querySelector(".zen-media-title").textContent = "Unknown";
    await settle();

    expect(sliderOf(cardOf(toolbar))).toBeNull();
  });

  it("keeps working and logs when a tab can't take a script", async () => {
    const toolbar = mountToolbar();
    const broken = new FakeController(track("Flames of Fate", "DJ Noriken"));
    const working = new FakeController(track("Other Song", "Other Band"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    start([broken, working]);
    broken.browser.messageManager.loadFrameScript.mockImplementation(() => {
      throw new Error("dead browser");
    });
    const card = addCard(toolbar, "Other Song", "Other Band");
    await settle();

    messageManager.report(working, 0.4);

    expect(error).toHaveBeenCalledWith("[zen-media-viz]", expect.any(Error));
    expect(sliderOf(card).value).toBe("40");
  });

  it("throws when the media toolbar is missing", () => {
    document.body.replaceChildren();

    expect(() => start([])).toThrow("#zen-media-controls-toolbar");
  });
});

describe("destroy", () => {
  it("removes the style mark from the toolbar", () => {
    const toolbar = mountToolbar();

    start([], fakePrefs("large")).destroy();

    expect(toolbar.hasAttribute("zen-media-viz-style")).toBe(false);
  });

  it("stops reacting to the artwork style setting", () => {
    const toolbar = mountToolbar();
    const prefs = fakePrefs();
    start([], prefs).destroy();

    prefs.setStyle("large");

    expect(toolbar.hasAttribute("zen-media-viz-style")).toBe(false);
  });

  it("stops reacting to pixel density changes", () => {
    mountToolbar();
    const queries = fakeMediaQueries();
    const controller = new FakeController(recorded.metadata);
    start([controller]).destroy();
    const getMetadata = vi.spyOn(controller, "getMetadata");

    queries.at(-1).dispatchEvent(new Event("change"));

    expect(getMetadata).not.toHaveBeenCalled();
  });

  it("removes the artwork from every card", () => {
    const toolbar = mountToolbar();
    const viz = start([new FakeController(track("Flames of Fate", "DJ Noriken"))]);

    viz.destroy();

    expect(artworkSrc(cardOf(toolbar))).toBeNull();
  });

  it("removes the volume slider from every card", () => {
    const toolbar = mountToolbar();
    const controller = new FakeController(track("Flames of Fate", "DJ Noriken"));
    const viz = start([controller]);
    messageManager.report(controller, 0.4);

    viz.destroy();

    expect(sliderOf(cardOf(toolbar))).toBeNull();
  });

  it("releases the volume listeners in every tab it asked for a volume", () => {
    mountToolbar();
    const controller = new FakeController(track("Flames of Fate", "DJ Noriken"));
    const viz = start([controller]);

    viz.destroy();

    expect(sentScripts(controller).at(-1)).toBe(releaseVolumeScriptUrl());
  });

  it("leaves tabs it never asked for a volume alone", () => {
    mountToolbar();
    const silent = new FakeController(track("Other Song", "Other Band"));
    const viz = start([new FakeController(track("Flames of Fate", "DJ Noriken")), silent]);

    viz.destroy();

    expect(sentScripts(silent)).toEqual([]);
  });

  it("stops listening for tab volumes", () => {
    const toolbar = mountToolbar();
    const controller = new FakeController(track("Flames of Fate", "DJ Noriken"));
    start([controller]).destroy();

    messageManager.report(controller, 0.4);

    expect(sliderOf(cardOf(toolbar))).toBeNull();
  });

  it("stops reacting to metadata changes", () => {
    const toolbar = mountToolbar();
    const controller = new FakeController(track("Flames of Fate", "DJ Noriken"));
    start([controller]).destroy();

    controller.change(track("Flames of Fate", "DJ Noriken", OTHER_COVER));

    expect(artworkSrc(cardOf(toolbar))).toBeNull();
  });

  it("stops reacting to card changes", async () => {
    const toolbar = mountToolbar();
    start([new FakeController(track("Other Song", "Other Band"))]).destroy();

    const card = addCard(toolbar, "Other Song", "Other Band");
    await settle();

    expect(artworkSrc(card)).toBeNull();
  });
});
