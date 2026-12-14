// Optional GPU timing (?gpu in the URL): wraps named sections of the frame in
// EXT_disjoint_timer_query_webgl2 queries and keeps a running average in
// globalThis.__gpu (milliseconds). Costs nothing when disabled.
export function createGpuTimer(renderer) {
  let enabled = false;
  try {
    enabled = new URLSearchParams(globalThis.location?.search ?? "").has("gpu");
  } catch {
    enabled = false;
  }
  const gl = renderer.getContext();
  const ext = enabled && gl.getExtension("EXT_disjoint_timer_query_webgl2");
  if (!ext) return { begin() {}, end() {} };
  const pending = [],
    avg = (globalThis.__gpu = {});
  let open = null;
  function poll() {
    while (pending.length) {
      const [name, q] = pending[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      pending.shift();
      if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) {
        const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
        avg[name] = avg[name] === undefined ? ms : avg[name] * 0.95 + ms * 0.05;
      }
      gl.deleteQuery(q);
    }
  }
  return {
    begin(name) {
      poll();
      const q = gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      open = [name, q];
    },
    end() {
      if (!open) return;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      pending.push(open);
      open = null;
    },
  };
}
