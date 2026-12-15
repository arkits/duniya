// Measure rendered frames against the rAF clock. The simulation step is
// capped for stability, so using 1 / dt would never report less than 20 FPS.
export function frameRate(label: HTMLElement) {
  let start: number,
    frames = 0;
  return (now: number) => {
    if (now == null || start == null) {
      start = now;
      frames = 0;
      return;
    }
    frames++;
    const elapsed = now - start;
    if (elapsed < 500) return;
    label.textContent = Math.round((frames * 1000) / elapsed) + " FPS";
    start = now;
    frames = 0;
  };
}
