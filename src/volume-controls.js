import { releaseVolume, requestVolume, setVolume, watchVolumes } from "./tab-volume.js";
import { removeVolumeSlider, showVolumeSlider } from "./volume-slider.js";

export function volumeControls(messageManager, teardown) {
  const volumes = new WeakMap();
  const cardBrowsers = new WeakMap();
  const browserCards = new WeakMap();
  const connectedBrowsers = new WeakSet();

  const onSliderVolume = (card, volume) => {
    const browser = cardBrowsers.get(card);
    if (browser) setVolume(browser, volume);
  };
  const renderSlider = (card, browser) => {
    const volume = volumes.get(browser) ?? null;
    if (volume === null) removeVolumeSlider(card);
    else showVolumeSlider(card, volume, onSliderVolume);
  };
  const onTabVolume = (browser, volume) => {
    volumes.set(browser, volume);
    const card = browserCards.get(browser);
    if (card && cardBrowsers.get(card) === browser) renderSlider(card, browser);
  };
  watchVolumes(messageManager, onTabVolume, teardown);

  const render = (cards, matches) => {
    for (const card of cards) {
      const browser = matches.get(card)?.browser;
      if (!browser) {
        cardBrowsers.delete(card);
        removeVolumeSlider(card);
        continue;
      }
      cardBrowsers.set(card, browser);
      browserCards.set(browser, card);
      connectedBrowsers.add(browser);
      requestVolume(browser);
      renderSlider(card, browser);
    }
  };
  const release = (browsers) =>
    browsers.filter((browser) => connectedBrowsers.has(browser)).forEach(releaseVolume);
  return { render, release };
}
