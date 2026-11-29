const test = require("node:test");
const assert = require("node:assert");

const {buildTitleMessages, maxNewTokens, NOTE_MARKER, systemPrompt} = require("../dist/core/title/prompt.js");

test("the prompt asks for the configured count, title type and casing", () => {
	const prompt = systemPrompt({casing: "title", type: "question"});
	assert.match(prompt, /exactly 3 different FAQ questions/);
	assert.match(prompt, /the question this note answers, about the note as a whole/);
	assert.match(prompt, /Title Case/);
	assert.match(prompt, /same language as the note/);
});

test("each title type asks for that kind of title, not titles with a hint", () => {
	const {TITLE_TYPES} = require("../dist/constants.js");
	for (const [type, config] of Object.entries(TITLE_TYPES)) {
		assert.ok(systemPrompt({casing: "sentence", type}).includes(`exactly 3 different ${config.plural} for it`), type);
	}
	assert.match(systemPrompt({casing: "sentence", type: "subtitle"}), /book subtitles/);
	assert.doesNotMatch(systemPrompt({casing: "sentence", type: "heading"}), /headings/, "asked for headings, the model writes the note out as sections");
});

test("a language hint names the language", () => {
	assert.match(systemPrompt({casing: "sentence", type: "subtitle"}, {languageHint: "Dutch"}), /in Dutch/);
});

test("asking for more gives the titles shown as the model's own reply, then asks for more, sampled", () => {
	const {buildTitleRequest} = require("../dist/core/title/request.js");
	const format = {casing: "sentence", type: "heading"};
	const first = buildTitleRequest(format, "Notes about feeding a sourdough starter", {exclude: ["Untitled"]});
	const more = buildTitleRequest(format, "Notes about feeding a sourdough starter", {avoid: ["Starter feeding", "Rye flour ratios"], exclude: ["Untitled"], temperature: 0.9});
	assert.deepStrictEqual(more.messages.map((message) => message.role), ["system", "user", "assistant", "user"]);
	assert.strictEqual(more.messages[0].content, first.messages[0].content, "the instructions don't list them: the model copied that list back");
	assert.strictEqual(more.messages[2].content, "1. Starter feeding\n2. Rye flour ratios");
	assert.match(more.messages[3].content, /Give 3 more, different from all of those above/);
	assert.strictEqual(more.params.sample, true);
	assert.strictEqual(more.params.temperature, 0.9);
	assert.strictEqual(more.params.stopAfterItems, 3, "stops at three new ones");
	assert.ok(more.params.maxNewTokens > first.params.maxNewTokens, "room for titles that repeat");
	assert.deepStrictEqual(more.params.countTitles, {format, exclude: ["Untitled", "Starter feeding", "Rye flour ratios"]});

	assert.deepStrictEqual(first.messages.map((message) => message.role), ["system", "user"]);
	assert.match(first.messages[0].content, /exactly 3 different titles/);
	assert.strictEqual(first.params.sample, false);
	assert.strictEqual(first.params.temperature, undefined);
	assert.deepStrictEqual(first.params.countTitles, {format, exclude: ["Untitled"]});
});

test("a retry that found some titles already stops at the ones still needed", () => {
	const {buildTitleRequest} = require("../dist/core/title/request.js");
	const retry = buildTitleRequest({casing: "sentence", type: "heading"}, "Notes about feeding a sourdough starter", {avoid: ["Starter feeding"], needed: 1});
	assert.strictEqual(retry.params.stopAfterItems, 1);
});

test("the note goes in the user message at the marker", () => {
	const messages = buildTitleMessages({casing: "sentence", type: "claim"});
	assert.deepStrictEqual(messages.map((message) => message.role), ["system", "user"]);
	assert.ok(messages[1].content.includes(NOTE_MARKER));
});

test("longer kinds of title get a bigger output budget", () => {
	const budget = (type) => maxNewTokens({casing: "sentence", type});
	assert.ok(budget("heading") < budget("headline") && budget("headline") < budget("question"));
});

test("the prompt holds no example title a model could copy", () => {
	const {TITLE_TYPES} = require("../dist/constants.js");
	for (const type of Object.keys(TITLE_TYPES)) {
		assert.doesNotMatch(systemPrompt({casing: "sentence", type}), /for example|e\.g\.|sourdough/i);
	}
});

test("a title request names the note's language when it can be told", () => {
	const {buildTitleRequest} = require("../dist/core/title/request.js");
	const format = {casing: "sentence", type: "heading"};
	const dutch = buildTitleRequest(format, "Vandaag gebeld met het energiebedrijf over de eindafrekening. Er staat nog een bedrag open, maar dat klopt niet.");
	assert.match(dutch.messages[0].content, /in Dutch/);
	assert.strictEqual(dutch.params.stopAfterItems, 3);
	const unknown = buildTitleRequest(format, "Kubernetes Helm charts");
	assert.match(unknown.messages[0].content, /same language as the note/);
});

test("the note's opening decides its language", () => {
	const {buildTitleRequest} = require("../dist/core/title/request.js");
	const format = {casing: "sentence", type: "heading"};
	const english = "Jan asked me to sponsor him and I want to think about what that means for the both of us. ".repeat(25);
	const dutch = "Hij vraagt of ik hem wil steunen en dat is een grote stap voor ons, maar ik wil er goed over nadenken. ".repeat(60);
	assert.match(buildTitleRequest(format, english + dutch).messages[0].content, /in English/);
});
