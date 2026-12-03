import assert from "node:assert/strict";
import { assessment, enabledForPreset, filterRFGeoJSON, presetLayers } from "./rfViewHelpers.js";

const snapshot = { view_presets: [{ id: "health", layer_ids: ["assets", "links"] }], layers: [{ id: "assets" }, { id: "links" }, { id: "rings", source_layer: "assets" }] };
assert.deepEqual([...presetLayers(snapshot, null, "health")], ["assets", "links"]);
assert.deepEqual(enabledForPreset(snapshot, null, "health"), { assets: true, links: true, rings: true });
assert.deepEqual(enabledForPreset({ layers: [{ id: "legacy", visible: true }, { id: "hidden", visible: false }] }, null, "health"), { legacy: true, hidden: false });
assert.equal(assessment({ status: "denied" }).id, "interference_loss");
assert.deepEqual(filterRFGeoJSON({ layers: [{ id: "a", visible: false }] }, { geojson: { features: [{ properties: { source_layer: "a" } }, { properties: {} }] } }, {}).features, [{ properties: {} }]);
