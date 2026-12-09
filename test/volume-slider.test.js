// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { removeVolumeSlider, showVolumeSlider } from "../src/volume-slider.js";
import report from "./fixtures/zen-1.24.3b.json" with { type: "json" };

function recordedCard() {
  const toolbar = new DOMParser().parseFromString(report.toolbar.html, "application/xml");
  return toolbar.querySelector("toolbar > .zen-media-card");
}

const slidersOf = (card) => card.querySelectorAll(".zen-media-viz-volume");

function drag(slider, value) {
  slider.value = String(value);
  slider.dispatchEvent(new Event("input"));
}

describe("showVolumeSlider", () => {
  it("adds a range input right after the card's mute button", () => {
    const card = recordedCard();

    showVolumeSlider(card, 1, () => {});

    const [slider] = slidersOf(card);
    expect(slider.previousElementSibling.classList.contains("zen-media-mute-button")).toBe(true);
    expect(slider.type).toBe("range");
    expect(slider.getAttribute("aria-label")).toBe("Tab volume");
  });

  it("shows the tab's volume as a percentage", () => {
    const card = recordedCard();

    showVolumeSlider(card, 0.35, () => {});

    expect(slidersOf(card)[0].value).toBe("35");
  });

  it("reports the new volume while the slider is dragged", () => {
    const card = recordedCard();
    const onVolume = vi.fn();
    showVolumeSlider(card, 1, onVolume);

    drag(slidersOf(card)[0], 30);

    expect(onVolume).toHaveBeenCalledWith(card, 0.3);
  });

  it("keeps pressing the slider from switching to the card's tab", () => {
    const card = recordedCard();
    const onCardPress = vi.fn();
    card.addEventListener("mousedown", onCardPress);
    showVolumeSlider(card, 1, () => {});

    slidersOf(card)[0].dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));

    expect(onCardPress).not.toHaveBeenCalled();
  });

  it("leaves the knob alone while it is being dragged", () => {
    const card = recordedCard();
    showVolumeSlider(card, 0.4, () => {});
    const [slider] = slidersOf(card);
    vi.spyOn(slider, "matches").mockImplementation((selector) => selector === ":active");

    showVolumeSlider(card, 0.9, () => {});

    expect(slider.value).toBe("40");
  });

  it("keeps one slider per card and updates its volume", () => {
    const card = recordedCard();
    const onVolume = vi.fn();
    showVolumeSlider(card, 1, onVolume);

    showVolumeSlider(card, 0.5, onVolume);
    drag(slidersOf(card)[0], 20);

    expect(slidersOf(card)).toHaveLength(1);
    expect(onVolume).toHaveBeenCalledTimes(1);
  });

  it("adds nothing to a card without a mute button", () => {
    const card = recordedCard();
    card.querySelector(".zen-media-mute-button").remove();

    showVolumeSlider(card, 1, () => {});

    expect(slidersOf(card)).toHaveLength(0);
  });
});

describe("removeVolumeSlider", () => {
  it("removes the slider from the card", () => {
    const card = recordedCard();
    showVolumeSlider(card, 1, () => {});

    removeVolumeSlider(card);

    expect(slidersOf(card)).toHaveLength(0);
  });
});
