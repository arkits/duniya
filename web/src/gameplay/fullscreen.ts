/** Can a page go fullscreen here? Not in an iPhone's browser. */
export const canGoFullscreen = () =>
  !!document.documentElement.requestFullscreen;

/**
 * Fullscreen and a landscape lock, where the browser has them. Call it from a
 * finished tap, as browsers require.
 */
export async function goLandscape() {
  try {
    if (!document.fullscreenElement)
      await document.documentElement.requestFullscreen();
    await screen.orientation.lock("landscape");
  } catch {
    // unsupported or refused: the player turns the phone instead
  }
}
