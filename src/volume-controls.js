import { forgetVolume, requestVolume, setVolume, watchVolumes } from "./tab-volume.js";
import { removeVolumeSlider, showVolumeSlider } from "./volume-slider.js";

export function volumeControls(messageManager, teardown) {
  const volumes = new WeakMap();
  const cardBrowsers = new WeakMap();
  const browserCards = new WeakMap();
  const chosenBrowsers = new WeakSet();

  const onSliderVolume = (card, volume) => {
    const browser = cardBrowsers.get(card);
    if (!browser) return;
    chosenBrowsers.add(browser);
    setVolume(browser, volume);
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
      requestVolume(browser);
      renderSlider(card, browser);
    }
  };
  const release = (browsers) =>
    browsers.filter((browser) => chosenBrowsers.has(browser)).forEach(forgetVolume);
  return { render, release };
}
