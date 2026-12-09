const HTML_NS = "http://www.w3.org/1999/xhtml";
const SLIDER_CLASS = "zen-media-viz-volume";
const MUTE_BUTTON_SELECTOR = ".zen-media-mute-button";
const PERCENT = 100;

const findSlider = (card) => card.querySelector(`.${SLIDER_CLASS}`);

function createSlider(card, onVolume) {
  const slider = card.ownerDocument.createElementNS(HTML_NS, "input");
  slider.className = SLIDER_CLASS;
  Object.assign(slider, { type: "range", min: "0", max: String(PERCENT), step: "1" });
  slider.setAttribute("aria-label", "Tab volume");
  slider.addEventListener("input", () => onVolume(card, Number(slider.value) / PERCENT));
  slider.addEventListener("mousedown", (event) => event.stopPropagation());
  return slider;
}

export function showVolumeSlider(card, volume, onVolume) {
  const muteButton = card.querySelector(MUTE_BUTTON_SELECTOR);
  if (!muteButton) return;
  const slider = findSlider(card) ?? createSlider(card, onVolume);
  if (muteButton.nextElementSibling !== slider) muteButton.after(slider);
  if (!slider.matches(":active")) slider.value = String(Math.round(volume * PERCENT));
}

export function removeVolumeSlider(card) {
  findSlider(card)?.remove();
}
