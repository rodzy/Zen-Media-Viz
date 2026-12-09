# Manual testing checklist

Unit tests run under Node with fake browser objects. They can't check real layout, the browser's content-security policy or Firefox's real media controller, so run this checklist in a real Zen with Sine before a release, and for any pull request that affects these areas.

Note the Zen version, Sine version and OS you tested on in your pull request.

Items are added as features land.

## Setup

- [ ] The mod installs through Sine and Zen restarts without errors in the Browser Console.

## Spike

- [ ] Pasting the `npm run spike` snippet into the Browser Console logs `[zen-media-viz] Spike report copied to the clipboard.` and the clipboard holds the JSON report.

## Artwork

Allow JavaScript from unofficial sources in Sine's settings, install the mod from this repository, and play a track with artwork (for example on [YouTube Music](https://music.youtube.com)) in one tab while another tab is selected.

- [ ] The media card in the sidebar shows the track's artwork next to the title, and no `[zen-media-viz]` errors appear in the Browser Console.
- [ ] Skipping to the next track replaces the artwork with the new track's.
- [ ] With two tabs playing different tracks, each card shows its own track's artwork.
- [ ] A track without artwork shows no thumbnail and no broken image.
- [ ] Disabling the mod in Sine removes the artwork without a restart; enabling it again brings it back, with only one thumbnail per card.
- [ ] Opening a new window shows artwork there too.

## Artwork styles

Change **Artwork style** in the mod's settings in Sine while a track is playing. Each change should apply without reloading.

- [ ] **Small thumbnail beside the title:** on hover, a 48px square sits left of the title. The start of the title isn't covered or faded, and the artist and close button still fit.
- [ ] **Large cover above the title:** on hover, the card grows smoothly to show a centered square cover with the title, artist and close button below it. Closing is just as smooth.
- [ ] **Artwork behind the whole card:** the artwork sits dimmed behind the resting card. On hover the card grows to a square and the whole cover shows, with the title at the top and the progress bar and controls together at the bottom, all readable.
- [ ] Switching back to the small thumbnail leaves one thumbnail per card and nothing behind the card.
- [ ] Narrowing the sidebar until the card is very thin hides the small thumbnail instead of squeezing the title.
- [ ] Try each style with a light and a dark Zen theme.
- [ ] The pointer turns into a hand over every button on the card (play/pause, previous, next, mute, close, picture-in-picture and the tab button on the left).

## Tab volume

Known limits: only `<audio>` and `<video>` elements in the tab's top-level document are found, so a player inside an iframe or a shadow root (and audio that is never added to the page) shows no slider.

Play a track (for example on [YouTube Music](https://music.youtube.com)) in one tab while another tab is selected, with the site's own volume set to about 40%.

- [ ] Hovering the speaker button on the media card shows a translucent vertical slider above it, inside the card and readable with light and dark Zen themes. Moving the pointer from the button onto the slider keeps it open; moving away hides it.
- [ ] The slider starts at the tab's current volume (about 40%), not at 100%.
- [ ] Pressing and dragging the slider changes the tab's volume smoothly without switching to the tab or muting it. The knob stays under the pointer while dragging.
- [ ] Changing the volume with the site's own control moves the card's slider to match.
- [ ] On YouTube Music, dragging the card's slider moves YouTube Music's own volume slider to the same value, and the next track keeps it.
- [ ] On a site without its own adapter (for example SoundCloud), the card's slider changes the volume and the next track keeps it.
- [ ] With two tabs playing, each card's slider changes only its own tab.
- [ ] Tabbing to the speaker button with the keyboard shows the slider, and arrow keys move it.
- [ ] Disabling the mod in Sine removes the sliders and leaves each tab at the volume it was set to. On a site without its own adapter, the next track after disabling plays at the site's own volume again, and changing the site's volume no longer logs anything from the mod.
