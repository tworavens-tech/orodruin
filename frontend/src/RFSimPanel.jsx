import { useEffect, useRef, useState } from "react";

const POLL_MS = 15000;

function age(iso) {
  const stamp = typeof iso === "number" ? iso : Date.parse(iso || "");
  const ms = Date.now() - stamp;
  return Number.isFinite(ms) && ms >= 0 ? `${Math.round(ms / 1000)}s ago` : "unknown time";
}

export default function RFSimPanel({ onSnapshot }) {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState("");
  const [enabled, setEnabled] = useState({});
  const [opacity, setOpacity] = useState({});
  const [selected, setSelected] = useState(null);
  const [lastContact, setLastContact] = useState(null);
  const controlsRef = useRef({ enabled, opacity });
  const snapshotRef = useRef(null);
  const controllerRef = useRef(null);
  controlsRef.current = { enabled, opacity };

  useEffect(() => {
    let disposed = false;
    let running = false;
    async function refresh() {
      if (running) return;
      running = true;
      let timeout;
      try {
        controllerRef.current?.abort();
        const controller = new AbortController();
        controllerRef.current = controller;
        timeout = window.setTimeout(() => controller.abort(), 125000);
        const response = await fetch("/api/rfsim/snapshot", { signal: controller.signal });
        if (!response.ok) throw new Error(`gateway returned ${response.status}`);
        const next = await response.json();
        if (!next || next.schema_version !== "1" || typeof next.snapshot_id !== "string") throw new Error("gateway returned an invalid RF snapshot");
        if (!disposed) {
          const changed = snapshotRef.current?.snapshot_id !== next.snapshot_id;
          if (changed) { snapshotRef.current = next; setSnapshot(next); }
          setError(""); setLastContact(Date.now()); onSnapshot(changed ? next : snapshotRef.current, false, controlsRef.current.enabled, controlsRef.current.opacity);
        }
      } catch (err) {
        if (!disposed) { setError(err instanceof Error ? err.message : "RF gateway unavailable"); onSnapshot(null, true, controlsRef.current.enabled, controlsRef.current.opacity); }
      } finally { window.clearTimeout(timeout); running = false; }
    }
    refresh();
    const timer = window.setInterval(refresh, POLL_MS);
    return () => { disposed = true; controllerRef.current?.abort(); window.clearInterval(timer); };
  // onSnapshot intentionally supplied from App with a stable useCallback.
  }, [onSnapshot]);

  function updateLayer(id, patch) {
    const nextEnabled = patch.enabled === undefined ? enabled : { ...enabled, [id]: patch.enabled };
    const nextOpacity = patch.opacity === undefined ? opacity : { ...opacity, [id]: patch.opacity };
    setEnabled(nextEnabled); setOpacity(nextOpacity);
    onSnapshot(snapshot, undefined, nextEnabled, nextOpacity);
  }
  if (!snapshot) return <section className="rfsim-panel"><div className="section-title">RF simulation</div><p className="rfsim-status">{error ? `Stale / unavailable: ${error}` : "Loading simulated RF layers…"}</p></section>;
  const active = (snapshot.links || []).find((link) => link.id === selected) || snapshot.links?.[0];
  return <section className="rfsim-panel" aria-label="Simulated RF layers">
    <div className="section-title">RF simulation</div>
    <p className="rfsim-status">SIMULATED · {snapshot.model || "RF model"} · {error ? "stale" : `contact ${age(lastContact)}`}</p>
    <button className="rfsim-fit" onClick={() => onSnapshot(snapshot, undefined, enabled, opacity, true)}>Fit RF scenario</button>
    <p className="rfsim-note">Generated {age(snapshot.generated_at)}. {(snapshot.notes || []).slice(0, 2).join(" ")} {snapshot.terrain?.attribution || ""}</p>
    {active && <><label className="rfsim-link-label">Link metric
      <select value={active.id} onChange={(e) => setSelected(e.target.value)}>
        {(snapshot.links || []).map((link) => <option key={link.id} value={link.id}>{link.id} · {link.status}</option>)}
      </select>
    </label>
    <div className="rfsim-metric">{active.status} · margin {Number.isFinite(active.margin_db) ? `${active.margin_db.toFixed(1)} dB` : "n/a"} · J/S {Number.isFinite(active.j_to_s_db) ? `${active.j_to_s_db.toFixed(1)} dB` : "n/a"}</div></>}
    <details className="rfsim-details"><summary>Layers and opacity ({(snapshot.layers || []).length})</summary><div className="rfsim-layers">
      {(snapshot.layers || []).map((layer) => {
        const on = enabled[layer.id] ?? layer.visible ?? true;
        const value = opacity[layer.id] ?? layer.opacity ?? (layer.image_data_url ? 0.25 : 0.85);
        return <div className="rfsim-layer" key={layer.id}>
          <label><input type="checkbox" checked={on} onChange={(e) => updateLayer(layer.id, { enabled: e.target.checked })} /> {layer.title}</label>
          <input aria-label={`${layer.title} opacity`} type="range" min="0" max="1" step="0.05" value={value} onChange={(e) => updateLayer(layer.id, { opacity: Number(e.target.value) })} />
          <span>{Math.round(value * 100)}%</span>
          {(layer.legend || []).slice(0, 3).map((item) => <span className="rfsim-key" key={item.label}><i style={{ background: item.color }} />{item.label}</span>)}
        </div>;
      })}
    </div></details>
  </section>;
}
