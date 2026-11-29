const test = require("node:test");
const assert = require("node:assert");

const {TitleService} = require("../dist/titling/titleService.js");
const {GenerationCancelledError} = require("../dist/generation/engine.js");

const FORMAT = {casing: "sentence", type: "heading"};
const NOTE = "Fed the sourdough starter twice today with rye flour. It doubled in five hours, so the next bake is on Saturday morning.";
const REPLY = "1. Sourdough starter feeding\n2. Rye starter rise time\n3. Saturday bake plan";

const tick = () => new Promise((resolve) => setImmediate(resolve));

/** An engine whose replies finish when the test says, streaming the reply in two pieces. */
function fakeEngine() {
	const calls = [];
	return {
		calls,
		config: () => ({id: "test-model"}),
		generate(request, options) {
			return new Promise((resolve, reject) => {
				const call = {
					request,
					options,
					stream(text) {
						options.onDelta?.(text);
					},
					finish(text = REPLY) {
						resolve({text, stats: {}});
					},
				};
				options.signal?.addEventListener("abort", () => reject(new GenerationCancelledError()), {once: true});
				calls.push(call);
			});
		},
	};
}

function service(engine, untitled = ["Untitled"]) {
	return new TitleService({engine, untitledNames: () => untitled});
}

test("titles stream in as the reply arrives, then resolve complete", async () => {
	const engine = fakeEngine();
	const updates = [];
	const result = service(engine).suggest({markdown: NOTE, currentName: "Untitled", format: FORMAT, lane: "interactive", onTitles: (titles) => updates.push(titles)});
	await tick();

	engine.calls[0].stream("1. Sourdough starter feeding\n2. Rye");
	assert.deepStrictEqual(updates, [["Sourdough starter feeding"]]);
	engine.calls[0].stream(" starter rise time\n3. Saturday bake plan");
	engine.calls[0].finish();

	assert.deepStrictEqual(await result, ["Sourdough starter feeding", "Rye starter rise time", "Saturday bake plan"]);
	assert.strictEqual(engine.calls[0].options.lane, "interactive");
});

test("a repeated request is answered from the cache", async () => {
	const engine = fakeEngine();
	const titles = service(engine);
	const first = titles.suggest({markdown: NOTE, currentName: "Untitled", format: FORMAT, lane: "interactive"});
	await tick();
	engine.calls[0].finish();
	await first;

	const again = await titles.suggest({markdown: NOTE, currentName: "Untitled", format: FORMAT, lane: "background"});
	assert.strictEqual(engine.calls.length, 1);
	assert.strictEqual(again.length, 3);

	const claim = titles.suggest({markdown: NOTE, currentName: "Untitled", format: {...FORMAT, type: "claim"}, lane: "interactive"});
	await tick();
	assert.strictEqual(engine.calls.length, 2, "another format asks the model again");
	engine.calls[1].finish();
	await claim;
});

test("the current name and untitled names are never suggested", async () => {
	const engine = fakeEngine();
	const result = service(engine).suggest({markdown: NOTE, currentName: "Rye starter rise time", format: FORMAT, lane: "interactive"});
	await tick();
	engine.calls[0].finish("1. Rye starter rise time\n2. Untitled\n3. Saturday bake plan");
	assert.deepStrictEqual(await result, ["Saturday bake plan"]);
});

test("overlapping identical requests share one generation, which stops only when both give up", async () => {
	const engine = fakeEngine();
	const titles = service(engine);
	const first = new AbortController();
	const second = new AbortController();

	const a = titles.suggest({markdown: NOTE, currentName: "Untitled", format: FORMAT, lane: "background", signal: first.signal});
	const b = titles.suggest({markdown: NOTE, currentName: "Untitled", format: FORMAT, lane: "interactive", signal: second.signal});
	await tick();
	assert.strictEqual(engine.calls.length, 1);

	first.abort();
	await assert.rejects(a, GenerationCancelledError);
	assert.strictEqual(engine.calls[0].options.signal.aborted, false, "still wanted by the second request");

	second.abort();
	await assert.rejects(b, GenerationCancelledError);
	assert.strictEqual(engine.calls[0].options.signal.aborted, true);
});

test("a request that joins late gets the titles streamed so far", async () => {
	const engine = fakeEngine();
	const titles = service(engine);
	const first = titles.suggest({markdown: NOTE, currentName: "Untitled", format: FORMAT, lane: "background"});
	await tick();
	engine.calls[0].stream("1. Sourdough starter feeding\n");

	const updates = [];
	const second = titles.suggest({markdown: NOTE, currentName: "Untitled", format: FORMAT, lane: "interactive", onTitles: (list) => updates.push(list)});
	assert.deepStrictEqual(updates, [["Sourdough starter feeding"]]);
	engine.calls[0].finish();
	await Promise.all([first, second]);
	assert.strictEqual(updates.at(-1).length, 3);
});

test("a note with next to no text gets no titles, without asking the model", async () => {
	const engine = fakeEngine();
	const titles = service(engine);
	for (const markdown of ["", "---\ntags: [a, b, c, d, e, f]\ncreated: 2024-01-01\n---\n", "```\nconst a = b + c + d + e;\n```", "https://example.com/some/long/page", "Two words"]) {
		assert.deepStrictEqual(await titles.suggest({markdown, currentName: "Untitled", format: FORMAT, lane: "interactive"}), [], JSON.stringify(markdown));
	}
	assert.strictEqual(engine.calls.length, 0);
});

test("asking for more avoids the titles shown, and isn't answered from the cache", async () => {
	const engine = fakeEngine();
	const titles = service(engine);
	const avoid = ["Sourdough starter feeding", "Rye starter rise time"];
	const first = titles.suggest({markdown: NOTE, currentName: "Untitled", format: FORMAT, lane: "interactive", avoid});
	await tick();
	assert.strictEqual(engine.calls[0].request.params.sample, true);
	assert.strictEqual(engine.calls[0].request.messages[2].content, "1. Sourdough starter feeding\n2. Rye starter rise time");
	engine.calls[0].finish("1. Sourdough starter feeding\n2. Saturday bake plan\n3. Hydration notes\n4. Levain timing");
	assert.deepStrictEqual(await first, ["Saturday bake plan", "Hydration notes", "Levain timing"]);

	const again = titles.suggest({markdown: NOTE, currentName: "Untitled", format: FORMAT, lane: "interactive", avoid});
	await tick();
	assert.strictEqual(engine.calls.length, 2, "asked the model again");
	engine.calls[1].finish("1. Saturday bake plan\n2. Hydration notes\n3. Levain timing");
	await again;

	const plain = titles.suggest({markdown: NOTE, currentName: "Untitled", format: FORMAT, lane: "interactive"});
	await tick();
	assert.strictEqual(engine.calls.length, 3, "a plain request isn't answered with a sampled reply");
	assert.strictEqual(engine.calls[2].request.params.sample, false);
	engine.calls[2].finish();
	await plain;
});

test("asking for more asks again, warmer, until three new titles are in", async () => {
	const engine = fakeEngine();
	const updates = [];
	const avoid = ["Sourdough starter feeding", "Rye starter rise time"];
	const result = service(engine).suggest({markdown: NOTE, currentName: "Untitled", format: FORMAT, lane: "interactive", avoid, onTitles: (titles) => updates.push(titles)});
	await tick();
	// The reply only repeats what was shown.
	engine.calls[0].finish("1. Sourdough starter feeding\n2. Rye starter rise time");
	await tick();
	assert.strictEqual(engine.calls.length, 2, "asked again");
	const second = engine.calls[1].request;
	assert.ok(second.params.temperature > engine.calls[0].request.params.temperature, "a little more adventurous");
	assert.strictEqual(second.params.stopAfterItems, 3);

	engine.calls[1].stream("1. Saturday bake plan\n");
	assert.deepStrictEqual(updates.at(-1), ["Saturday bake plan"], "titles stream in from a retry too");
	engine.calls[1].finish("1. Saturday bake plan\n2. Rye starter rise time\n3. Hydration notes");
	await tick();
	assert.strictEqual(engine.calls.length, 3, "still one short");
	const third = engine.calls[2].request;
	assert.strictEqual(third.params.stopAfterItems, 1, "only the one still needed");
	assert.strictEqual(third.messages[2].content, "1. Sourdough starter feeding\n2. Rye starter rise time\n3. Saturday bake plan\n4. Hydration notes", "the new ones count as shown");
	engine.calls[2].finish("1. Hydration notes\n2. Levain timing");

	assert.deepStrictEqual(await result, ["Saturday bake plan", "Hydration notes", "Levain timing"]);
	assert.strictEqual(engine.calls.length, 3);
});

test("asking for more gives up after a few tries", async () => {
	const engine = fakeEngine();
	const {MORE_TITLE_TEMPERATURES} = require("../dist/constants.js");
	const avoid = ["Sourdough starter feeding"];
	const result = service(engine).suggest({markdown: NOTE, currentName: "Untitled", format: FORMAT, lane: "interactive", avoid});
	for (let i = 0; i < MORE_TITLE_TEMPERATURES.length; i++) {
		await tick();
		engine.calls[i].finish("1. Sourdough starter feeding");
	}
	assert.deepStrictEqual(await result, []);
	assert.strictEqual(engine.calls.length, MORE_TITLE_TEMPERATURES.length);
});

test("cancelling while asking for more again stops the retries", async () => {
	const engine = fakeEngine();
	const controller = new AbortController();
	const result = service(engine).suggest({markdown: NOTE, currentName: "Untitled", format: FORMAT, lane: "interactive", avoid: ["Sourdough starter feeding"], signal: controller.signal});
	await tick();
	engine.calls[0].finish("1. Sourdough starter feeding");
	await tick();
	controller.abort();
	await assert.rejects(result, GenerationCancelledError);
	await tick();
	assert.strictEqual(engine.calls.length, 2);
});
