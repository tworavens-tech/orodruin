import { useEffect, useMemo, useRef, useState } from "react";
import { assessment, defaultPreset, enabledForPreset, finite, groupedLayers } from "./rfViewHelpers.js";

const POLL_MS = 15000;
const dB = (value) => finite(value) ? `${value.toFixed(1)} dB` : "not available";
const dBm = (value) => finite(value) ? `${value.toFixed(1)} dBm` : "not available";
const age = (value) => {
  const time = typeof value === "number" ? value : Date.parse(value || "");
  const seconds = Math.round((Date.now() - time) / 1000);
  return Number.isFinite(seconds) && seconds >= 0 ? `${seconds}s ago` : "unknown time";
};

function MarginBars({ budget, link, color }) {
  const rows = [
    ["Clean margin", budget?.clean_margin_db ?? link.clean_margin_db, "#22c55e"],
    ["Jammed margin", budget?.jammed_margin_db ?? link.margin_db, color],
    ["Design reserve", budget?.reserve_db, "#60a5fa"],
  ];
  const values = rows.map(([, value]) => value).filter(finite).concat(0);
  if (!values.length) return <p className="rfsim-note">No link-margin values were supplied.</p>;
  const low = Math.min(-1, ...values), high = Math.max(1, ...values), width = Math.max(1, high - low);
  const x = (value) => ((value - low) / width) * 100;
  return <div className="rf-margins">
    <div className="rf-margin-axis"><span>{low.toFixed(0)} dB</span><span style={{ left: `${x(0)}%` }}>0 closure</span><span>{high.toFixed(0)} dB</span></div>
    {rows.map(([label, value, rowColor]) => <div className="rf-margin-row" key={label}>
      <span>{label}</span><div className="rf-margin-track"><i style={{ left: `${x(0)}%` }} />{finite(value) && <b style={{ left: `${Math.min(x(value), x(0))}%`, width: `${Math.abs(x(value) - x(0))}%`, background: rowColor }} />}</div><strong>{dB(value)}</strong>
    </div>)}
  </div>;
}

function RangeCurve({ curve, reserve }) {
  const points = Array.isArray(curve) ? curve : [];
  const valid = points.filter((point) => finite(point.distance_km) && finite(point.margin_db));
  if (valid.length < 2) return <p className="rfsim-note">No numeric native EMS range-margin curve was supplied.</p>;
  const actualMaxX = Math.max(...valid.map((point) => point.distance_km));
  const maxX = Math.max(actualMaxX, .001);
  const values = valid.map((point) => point.margin_db).concat(0, finite(reserve) ? reserve : []);
  const low = Math.min(...values), high = Math.max(...values), span = Math.max(1, high - low);
  const y = (value) => 58 - ((value - low) / span) * 48;
  const x = (value) => 8 + (value / maxX) * 184;
  const segments = [];
  let segment = [];
  for (const point of points) {
    if (finite(point.distance_km) && finite(point.margin_db)) segment.push(`${x(point.distance_km)},${y(point.margin_db)}`);
    else if (segment.length) { segments.push(segment); segment = []; }
  }
  if (segment.length) segments.push(segment);
  const labelX = actualMaxX < 10 ? `${actualMaxX.toFixed(1)} km` : `${actualMaxX.toFixed(0)} km`;
  return <svg className="rf-range-curve" viewBox="0 0 200 72" role="img" aria-label="Native EMS free-space range margin curve">
    <line x1="8" y1={y(0)} x2="192" y2={y(0)} />
    {finite(reserve) && <line className="reserve" x1="8" y1={y(reserve)} x2="192" y2={y(reserve)} />}
    {segments.map((line, index) => <polyline points={line.join(" ")} key={index} />)}
    <text x="8" y="10">{high.toFixed(1)} dB</text><text x="8" y="62">{low.toFixed(1)} dB</text><text x="8" y="71">0 km</text><text x="150" y="71">{labelX}</text>
  </svg>;
}

function RFOverlayKey({ snapshot, enabled, opacity }) {
  const heatmaps = snapshot.layers.filter(layer =>
    (enabled[layer.id] ?? layer.visible ?? true) && layer.image_data_url);
  return <details className="rf-overlay-key" open>
    <summary>RF Overlay Key</summary>
    <div className="rf-overlay-key-content">
      <h4>Link health · line colors</h4>
      {(snapshot.status_legend ?? []).map(item => <div className="rf-key-row" key={item.id}>
        <i className={`rf-key-line${['unknown', 'unavailable'].includes(item.id) ? ' dashed' : ''}`} style={{ color: item.color }} />
        <span><strong>{item.label}</strong> — {item.description}</span>
      </div>)}
      <h4>Assets and range colors</h4>
      <div className="rf-key-assets">{(snapshot.asset_legend ?? []).map(item => <span key={item.id}>
        <i className={`rf-key-dot${item.id === 'receiver' ? ' ring' : ''}`} style={{ color: item.color }} />{item.label}
      </span>)}</div>
      <div className="rf-key-row"><span className="rf-key-symbol" aria-hidden="true">◎</span><span>Rings show range or planning extent. Directional cones follow antenna heading; circular rings are omnidirectional.</span></div>
      <p>Planning rings are not guaranteed coverage. Sensor range outlines mark the farthest eligible sample; gaps may exist.</p>
      <h4>Visible heatmaps · numeric scales</h4>
      {!heatmaps.length && <p>No heatmaps enabled. Choose Coverage, Interference, Detection, or another RF view to see its scale here.</p>}
      {heatmaps.map(layer => <section className="rf-key-surface" key={layer.id}>
        <strong>{layer.title}</strong>
        <div className="rf-key-units">{layer.units || 'Unitless'} · {Math.round((opacity[layer.id] ?? layer.opacity ?? .25) * 100)}% opacity</div>
        {(layer.legend ?? []).map(item => <div className="rf-key-row" key={item.label}>
          <i className="rf-key-swatch" style={{ background: item.color }} /><span>{item.label}</span>
        </div>)}
        {layer.scale_note && <p>{layer.scale_note}</p>}
      </section>)}
      <p>Colors apply to the labeled metric: purple detection is not link health; J/S is jammer-to-signal power, not proof of link loss. Transparent cells can mean masked or missing data.</p>
    </div>
  </details>;
}

function LayerControls({ layers, enabled, opacity, update }) {
  return <details className="rfsim-details"><summary>Advanced layers ({layers.length})</summary>
    {Object.entries(groupedLayers({ layers })).map(([group, entries]) => <details className="rf-layer-group" key={group}><summary>{group} ({entries.length})</summary><div className="rfsim-layers">
      {entries.map((layer) => {
        const visible = enabled[layer.id] ?? layer.visible ?? true;
        const alpha = opacity[layer.id] ?? layer.opacity ?? (layer.image_data_url ? .25 : .85);
        return <div className="rfsim-layer" key={layer.id}>
          <label title={layer.description || layer.title}><input type="checkbox" checked={visible} onChange={(event) => update(layer.id, { enabled: event.target.checked })} /> {layer.title}</label>
          <input aria-label={`${layer.title} opacity`} type="range" min="0" max="1" step=".05" value={alpha} onChange={(event) => update(layer.id, { opacity: Number(event.target.value) })} />
          <span>{Math.round(alpha * 100)}%</span><small>{layer.scale_note || layer.description || "Simulated RF output"}</small>
        </div>;
      })}
    </div></details>)}
  </details>;
}

export default function RFSimPanel({ onSnapshot }) {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState("");
  const [enabled, setEnabled] = useState({});
  const [opacity, setOpacity] = useState({});
  const [selectedId, setSelectedId] = useState(null);
  const [presetId, setPresetId] = useState("");
  const [lastContact, setLastContact] = useState(null);
  const controls = useRef({ enabled, opacity });
  const prior = useRef(null);
  const controller = useRef(null);
  const initialized = useRef(false);
  controls.current = { enabled, opacity };

  useEffect(() => {
    let disposed = false;
    let running = false;
    async function refresh() {
      if (running) return;
      running = true;
      let timeout;
      try {
        controller.current?.abort();
        const request = new AbortController();
        controller.current = request;
        timeout = window.setTimeout(() => request.abort(), 125000);
        const response = await fetch("/api/rfsim/snapshot", { signal: request.signal });
        if (!response.ok) throw new Error(`gateway returned ${response.status}`);
        const next = await response.json();
        if (!next || next.schema_version !== "1" || typeof next.snapshot_id !== "string") throw new Error("gateway returned an invalid RF snapshot");
        if (disposed) return;
        const changed = prior.current?.snapshot_id !== next.snapshot_id;
        if (changed) { prior.current = next; setSnapshot(next); }
        setError(""); setLastContact(Date.now());
        if (!initialized.current) {
          initialized.current = true;
          const view = defaultPreset(next), link = next.links?.[0], nextEnabled = enabledForPreset(next, link, view);
          setPresetId(view); setSelectedId(link?.id || null); setEnabled(nextEnabled);
          onSnapshot(changed ? next : prior.current, false, nextEnabled, controls.current.opacity);
        } else onSnapshot(changed ? next : prior.current, false, controls.current.enabled, controls.current.opacity);
      } catch (caught) {
        if (!disposed) { setError(caught instanceof Error ? caught.message : "RF gateway unavailable"); onSnapshot(null, true, controls.current.enabled, controls.current.opacity); }
      } finally { window.clearTimeout(timeout); running = false; }
    }
    refresh();
    const interval = window.setInterval(refresh, POLL_MS);
    return () => { disposed = true; controller.current?.abort(); window.clearInterval(interval); };
  }, [onSnapshot]);

  const active = useMemo(() => (snapshot?.links || []).find((link) => link.id === selectedId) || snapshot?.links?.[0], [snapshot, selectedId]);
  function publish(nextEnabled = enabled, nextOpacity = opacity, fit = false) { setEnabled(nextEnabled); setOpacity(nextOpacity); onSnapshot(snapshot, undefined, nextEnabled, nextOpacity, fit); }
  function choosePreset(id) { publish(enabledForPreset(snapshot, active, id), opacity); setPresetId(id); }
  function chooseLink(id) { const link = snapshot.links.find((item) => item.id === id); setSelectedId(id); publish(enabledForPreset(snapshot, link, presetId || defaultPreset(snapshot)), opacity); }
  function updateLayer(id, patch) { publish(patch.enabled === undefined ? enabled : { ...enabled, [id]: patch.enabled }, patch.opacity === undefined ? opacity : { ...opacity, [id]: patch.opacity }); }

  if (!snapshot) return <section className="rfsim-panel"><div className="section-title">RF simulation</div><p className="rfsim-status">{error ? `Stale / unavailable: ${error}` : "Loading simulated RF layers…"}</p></section>;
  const summary = assessment(active);
  const budget = active?.budget;
  const ems = budget?.ems_reference;
  return <section className="rfsim-panel" aria-label="Simulated RF and EMS budget views">
    <div className="section-title">RF simulation</div>
    <p className="rfsim-status">SIMULATED · {snapshot.model || "RF model"} · {error ? "stale" : `contact ${age(lastContact)}`}</p>
    <p className="rfsim-note">Generated {age(snapshot.generated_at)}. {snapshot.model_summary?.description || "Calculated propagation results; not live measurements."}</p>
    <div className="rf-view-tabs">{(snapshot.view_presets || []).map((view) => <button key={view.id} className={presetId === view.id ? "on" : ""} onClick={() => choosePreset(view.id)}>{view.label}</button>)}</div>
    <p className="rfsim-note">{(snapshot.view_presets || []).find((view) => view.id === presetId)?.description || "Selected simulation view."}</p>
    <button className="rfsim-fit" onClick={() => onSnapshot(snapshot, undefined, enabled, opacity, true)}>Fit RF scenario</button>
    <RFOverlayKey snapshot={snapshot} enabled={enabled} opacity={opacity} />
    {active && <>
      <label className="rfsim-link-label">Simulated link<select value={active.id} onChange={(event) => chooseLink(event.target.value)}>{(snapshot.links || []).map((link) => <option key={link.id} value={link.id}>{link.tx_label || link.tx_entity} → {link.rx_label || link.rx_entity}</option>)}</select></label>
      <div className="rf-assessment" style={{ borderColor: summary.color }}><strong style={{ color: summary.color }}>{summary.label}</strong><span>{active.tx_label || active.tx_entity} → {active.rx_label || active.rx_entity}. {summary.reason}</span></div>
      <MarginBars budget={budget} link={active} color={summary.color} />
      <details className="rfsim-details"><summary>Power budget and native EMS reference</summary>
        {budget?.available ? <><div className="rf-budget"><b>Calculated RF power budget (dBm)</b>{(budget.terms || []).map((term) => <div key={term.label}><span>{term.label}</span><strong>{dBm(term.value_dbm)}</strong></div>)}<div><span>Noise floor</span><strong>{dBm(budget.noise_floor_dbm)}</strong></div><div><span>Received power</span><strong>{dBm(budget.received_power_dbm)}</strong></div><div><span>Clean required signal</span><strong>{dBm(budget.required_signal_dbm)}</strong></div><div><span>Jammed required signal</span><strong>{dBm(budget.jammed_required_signal_dbm)}</strong></div></div><p className="rfsim-note">Clean SNR {dB(budget.clean_snr_db)} · jammed SINR {dB(budget.jammed_sinr_db)} · required SNR {dB(budget.required_snr_db)} · processing gain {dB(budget.processing_gain_db)}.</p></> : <p className="rfsim-note">No calculated RF budget: {budget?.reason || budget?.source || "the host did not provide one."}</p>}
        {ems?.available ? <div className="rf-ems"><b>{ems.label || "Native EMS free-space reference"}</b><p>{ems.source} · native margin {dB(ems.native_margin_db)} · processing-gain-adjusted margin {dB(ems.margin_db)} · clean terrain-aware margin {dB(budget?.clean_margin_db)} · jammed terrain-aware margin {dB(budget?.jammed_margin_db)}</p><RangeCurve curve={ems.range_curve} reserve={budget?.reserve_db} /><p className="rfsim-note">Reference assumptions: free space, no terrain, no jamming, fixed antenna gains, processing-gain adjustment. It is a comparison, not the terrain-aware result.</p>{(ems.notes || []).map((note) => <p className="rfsim-note" key={note}>{note}</p>)}</div> : <p className="rfsim-note">Native EMS reference unavailable: {ems?.reason || "the native calculation did not provide this comparison."}</p>}
      </details>
      <a className="rf-ems-link" href="http://127.0.0.1:8000/tools/ems-resilience.html" target="_blank" rel="noreferrer">Open RF EMS resilience analyses ↗</a>
    </>}
    <LayerControls layers={snapshot.layers || []} enabled={enabled} opacity={opacity} update={updateLayer} />
  </section>;
}
