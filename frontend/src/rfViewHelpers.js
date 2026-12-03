export function finite(value) {
  return typeof value === "number" && Number.isFinite(value);
}

export function defaultPreset(snapshot) {
  return snapshot?.default_view || snapshot?.view_presets?.[0]?.id || "health";
}

export function presetLayers(snapshot, link, presetId) {
  const preset = (snapshot?.view_presets || []).find((item) => item.id === presetId);
  const ids = link?.view_layer_ids?.[presetId] || preset?.layer_ids || [];
  return new Set(Array.isArray(ids) ? ids : []);
}

export function enabledForPreset(snapshot, link, presetId) {
  const wanted = presetLayers(snapshot, link, presetId);
  const enabled = {};
  const hasDeclaredPreset = (snapshot?.view_presets || []).some((item) => item.id === presetId);
  for (const layer of snapshot?.layers || []) {
    const source = layer.source_layer || layer.metadata?.source_layer;
    enabled[layer.id] = hasDeclaredPreset
      ? wanted.has(layer.id) || (!!source && wanted.has(source))
      : layer.visible !== false;
  }
  return enabled;
}

export function assessment(link) {
  const a = link?.assessment;
  if (a && typeof a === "object") return a;
  const status = link?.status || "unknown";
  const fallback = {
    ok: ["healthy", "Healthy", "#22c55e"], denied: ["interference_loss", "Interference-caused loss", "#ef4444"],
    degraded: ["reduced_margin", "Reduced margin", "#f59e0b"], unavailable: ["baseline_failed", "Already failed baseline", "#6b7280"],
  }[status] || ["unknown", "Unknown", "#64748b"];
  return { id: fallback[0], label: fallback[1], color: fallback[2], reason: "No host assessment reason was supplied." };
}

export function groupedLayers(snapshot, exclude = new Set()) {
  return (snapshot?.layers || []).filter((layer) => !exclude.has(layer.id)).reduce((groups, layer) => {
    const group = layer.group || "Additional RF layers";
    (groups[group] ||= []).push(layer);
    return groups;
  }, {});
}

export function filterRFGeoJSON(snapshot, layer, enabled = {}) {
  const geojson = layer?.geojson;
  if (!geojson || !Array.isArray(geojson.features)) return geojson;
  const sourceById = new Map((snapshot?.layers || []).map((item) => [item.id, item]));
  return { ...geojson, features: geojson.features.filter((feature) => {
    const source = feature?.properties?.source_layer;
    if (!source) return true;
    return enabled[source] ?? sourceById.get(source)?.visible ?? true;
  }) };
}
