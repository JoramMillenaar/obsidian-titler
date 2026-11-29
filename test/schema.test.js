const test = require("node:test");
const assert = require("node:assert");

const {normalizeDeviceSettings, normalizePluginData, normalizeSettings} = require("../dist/core/rules/schema.js");
const {DEFAULT_DEVICE_SETTINGS, DEFAULT_SETTINGS, MAX_UNLOAD_AFTER_SECONDS} = require("../dist/constants.js");

test("missing or broken data gives the defaults", () => {
	assert.deepStrictEqual(normalizePluginData(undefined), {settings: DEFAULT_SETTINGS});
	assert.deepStrictEqual(normalizeSettings({casing: "shouty", minWords: -3, modelId: "gpt-9"}), DEFAULT_SETTINGS);
});

test("valid values are kept", () => {
	const settings = normalizeSettings({casing: "title", titleType: "subtitle", minWords: 12.4, autoTitle: true});
	assert.strictEqual(settings.casing, "title");
	assert.strictEqual(settings.titleType, "subtitle");
	assert.strictEqual(settings.minWords, 12);
	assert.strictEqual(settings.autoTitle, true);
});

test("titles are only generated automatically once that's turned on", () => {
	assert.strictEqual(DEFAULT_SETTINGS.autoTitle, false);
	assert.strictEqual(normalizeSettings({}).autoTitle, false);
});

test("a length and style from before title types become the closest type", () => {
	const typeOf = (legacy) => normalizeSettings(legacy).titleType;
	assert.strictEqual(typeOf({length: "short", style: "topic"}), "heading");
	assert.strictEqual(typeOf({length: "medium", style: "topic"}), "heading");
	assert.strictEqual(typeOf({length: "long", style: "topic"}), "subtitle");
	assert.strictEqual(typeOf({length: "short", style: "claim"}), "claim");
	assert.strictEqual(typeOf({length: "long", style: "question"}), "question");
	assert.strictEqual(typeOf({titleType: "headline", style: "question"}), "headline", "a title type wins over a leftover style");
	assert.strictEqual(typeOf({titleType: "haiku"}), DEFAULT_SETTINGS.titleType);
	const migrated = normalizeSettings({length: "long", style: "topic"});
	assert.ok(!("length" in migrated) && !("style" in migrated));
});

test("settings that are gone are dropped", () => {
	assert.ok(!("extraUntitledNames" in normalizeSettings({extraUntitledNames: ["Draft"]})));
});

test("device settings default to enabled on the GPU, unloading after 10 minutes", () => {
	assert.deepStrictEqual(normalizeDeviceSettings(null), {modelDisabled: false, forceWasm: false, unloadAfterSeconds: 600});
	assert.deepStrictEqual(normalizeDeviceSettings({forceWasm: true}), {modelDisabled: false, forceWasm: true, unloadAfterSeconds: 600});
});

test("the unload delay is kept in whole seconds, up to a day; broken values give the default", () => {
	assert.strictEqual(normalizeDeviceSettings({unloadAfterSeconds: 0}).unloadAfterSeconds, 0);
	assert.strictEqual(normalizeDeviceSettings({unloadAfterSeconds: 29.6}).unloadAfterSeconds, 30);
	assert.strictEqual(normalizeDeviceSettings({unloadAfterSeconds: 1e9}).unloadAfterSeconds, MAX_UNLOAD_AFTER_SECONDS);
	for (const broken of [-1, NaN, Infinity, "60", null]) {
		assert.strictEqual(normalizeDeviceSettings({unloadAfterSeconds: broken}).unloadAfterSeconds, DEFAULT_DEVICE_SETTINGS.unloadAfterSeconds);
	}
});
