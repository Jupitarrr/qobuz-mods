# Qobuz Desktop (macOS) crashes when the system output is an AirPlay device

**Qobuz Desktop 8.3.0-b028** · macOS 27.0.1 (26A434) · Apple M1 Max

## Description

When a HomePod mini is selected as the Mac's sound output, Qobuz crashes within a few
seconds of launch. Relaunching crashes again. Switching the system output back to a local
device (Mac speakers, Studio Display, etc.) makes Qobuz start normally.

If the app does survive long enough to play through the HomePod, playback is glitchy —
chopped, with a saw-like drone.

## Steps to reproduce

1. Select a HomePod (or any AirPlay output) as the Mac's sound output, e.g. via
   Control Centre → AirPlay.
2. Launch Qobuz Desktop.
3. The app crashes within a few seconds; relaunching crashes again.

## Expected

Qobuz starts and plays to the selected system output.

## Actual

Qobuz crashes on launch, repeatedly, until the system output is changed to a local device.

## Notes

- Reproduces with a stock, unmodified copy of 8.3.0-b028.
- The crash happens while the app's native audio engine is initialising, before the UI is
  usable, so it is not related to the audio-output picker.
- The AirPlay output disappears from macOS when another output is selected, which is why
  changing the output is also what stops the crashes.
