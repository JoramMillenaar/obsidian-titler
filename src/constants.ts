import {
	Casing,
	DeviceSettings,
	GenerationModelConfig,
	GenerationModelId,
	TitlerSettings,
	TitleType,
} from "./types";

// No `obsidian` imports here: the model worker bundles this file.

/** Cache Storage bucket for model weights and ONNX Runtime binaries, kept apart from other plugins'. */
export const MODEL_CACHE_KEY = "titler-models";

/** Download progress for files smaller than this (configs, tokenizers) is not worth showing. */
export const MIN_DOWNLOAD_PROGRESS_BYTES = 1_000_000;

/** The longest the model may stay in memory after it was last used: a day. Unloading terminates its worker. */
export const MAX_UNLOAD_AFTER_SECONDS = 24 * 60 * 60;

/** How many titles one generation asks for. */
export const TITLE_COUNT = 3;

/**
 * Asking for more gets an output budget for this many titles: some repeat ones already shown, so
 * room for a few extra, and the reply stops once TITLE_COUNT new ones are in.
 */
export const MORE_TITLE_COUNT = 5;

/**
 * Asking for more tries until it has TITLE_COUNT new titles, at most once per temperature here,
 * each a little more adventurous than the last. Measured on Qwen3.5 2B (four notes in English and
 * Dutch, headings and FAQ questions, three rounds of "more" each): the first try gave three new
 * titles in about 90% of rounds; with the retries, every round did.
 */
export const MORE_TITLE_TEMPERATURES = [0.7, 0.9, 1.0];

/**
 * Words of actual text (frontmatter, code, links and embeds don't count) a note needs before titles
 * are suggested for it: with fewer, the model has nothing to go on and makes something up.
 */
export const MIN_TITLE_WORDS = 5;

/** The note text is cut to this many characters before the worker cuts it to the model's token budget. */
export const MAX_PROMPT_CHARS = 6000;

/**
 * Longest file name a title may become, in characters: a long FAQ question or claim fits, within
 * the 255 bytes file systems allow a name.
 */
export const MAX_TITLE_CHARS = 150;

export const GENERATION_MODELS: Record<GenerationModelId, GenerationModelConfig> = {
	"qwen3.5-2b": {
		id: "qwen3.5-2b",
		label: "Qwen3.5 2B",
		// The -OPT export: its linear attention uses fused LinearAttention/CausalConvWithState ops. The
		// plain Qwen3.5-2B-ONNX export runs it as a token-by-token Scan loop that WebGPU can't take,
		// so reading a note took ~40 s there instead of under one.
		repoId: "onnx-community/Qwen3.5-2B-ONNX-OPT",
		license: "Apache 2.0",
		languages: "201 languages",
		dtype: {webgpu: "q4f16", webgpuNoF16: "q4", wasm: "q4"},
		wasmSupported: true,
		weightFiles: {
			q4f16: ["onnx/decoder_model_merged_q4f16.onnx_data", "onnx/embed_tokens_q4f16.onnx_data"],
			q4: ["onnx/decoder_model_merged_q4.onnx_data", "onnx/embed_tokens_q4.onnx_data"],
		},
		downloadBytes: {q4f16: 1_383_000_000, q4: 1_533_000_000},
		chatTemplateKwargs: {enable_thinking: false},
		stopTokens: ["<|im_end|>"],
		maxInputTokens: 1200,
		// Qwen's recommended settings for answering without thinking.
		sampling: {temperature: 0.7, topP: 0.8, topK: 20},
	},
};

/**
 * Picked with the title bench (src/dev/bench) on real notes, English and Dutch, against Qwen3.5 0.8B,
 * LFM2.5 350M/1.2B and Gemma 4 E2B: three good titles for every note, in the note's language, in
 * about a second on WebGPU, at half Gemma's download.
 */
export const DEFAULT_MODEL_ID: GenerationModelId = "qwen3.5-2b";

export const TITLE_CASINGS: {id: Casing; label: string}[] = [
	{id: "sentence", label: "Sentence case"},
	{id: "title", label: "Title Case"},
	{id: "lower", label: "lowercase"},
];

export type TitleTypeConfig = {
	label: string;
	/** Shown in settings only: small models copy an example in the prompt into unrelated notes. */
	example: string;
	/** What the prompt asks for: "3 different <plural>". */
	plural: string;
	/** What each one is, in the prompt: "Each is <description>, about the note as a whole." */
	description: string;
	/** A reply item longer than this is a summary, not a title of this type: it's dropped. */
	maxWords: number;
	/**
	 * Output budget for a reply of TITLE_COUNT of them, numbering included, with room for languages
	 * that take more tokens per word than English: the reply stops once it has its titles anyway.
	 */
	maxNewTokens: number;
};

/**
 * The kinds of title to choose from. Each is something the model has seen countless examples of,
 * so naming it sets a title's shape, and with it its length, far better than a word count: asked
 * for "8 to 12 words" or "at least 5 words", Qwen3.5 2B still writes three-word headings, since a
 * title to it is a heading. Asked for book subtitles or FAQ questions, it writes those.
 */
export const TITLE_TYPES: Record<TitleType, TitleTypeConfig> = {
	heading: {
		label: "Heading",
		example: "Sourdough starter care",
		// "Headings" has the model write the note out as sections, a heading over each.
		plural: "titles",
		description: "a short heading that names the note's main topic, the way a section heading would",
		maxWords: 10,
		maxNewTokens: 72,
	},
	headline: {
		label: "Newspaper headline",
		example: "Rye flour revives a sluggish sourdough starter",
		plural: "newspaper headlines",
		description: "the headline of a news story about this note",
		maxWords: 18,
		maxNewTokens: 128,
	},
	subtitle: {
		label: "Book subtitle",
		example: "Sourdough starters: feeding, timing and flour for a lively culture",
		plural: "book subtitles",
		description: "the subtitle of a book about this note",
		maxWords: 20,
		maxNewTokens: 144,
	},
	question: {
		label: "FAQ question",
		example: "How often should you feed a sourdough starter",
		plural: "FAQ questions",
		description: "the question this note answers",
		maxWords: 25,
		maxNewTokens: 176,
	},
	claim: {
		label: "Evergreen note (a claim)",
		example: "Starters need daily feeding at room temperature",
		plural: "evergreen note titles",
		description: "the note's main idea stated as a claim",
		maxWords: 20,
		maxNewTokens: 144,
	},
};

export const DEFAULT_SETTINGS: TitlerSettings = {
	autoTitle: false,
	casing: "sentence",
	titleType: "heading",
	minWords: 30,
	advancedOpen: false,
	modelId: DEFAULT_MODEL_ID,
};

export const DEFAULT_DEVICE_SETTINGS: DeviceSettings = {
	modelDisabled: false,
	forceWasm: false,
	unloadAfterSeconds: 10 * 60,
};

export const DEVICE_SETTINGS_STORAGE_KEY = "titler:device-settings";

export const REPO_URL = "https://github.com/JoramMillenaar/obsidian-titler";

/** How long typing has to pause before an Untitled note is named. */
export const AUTO_TITLE_PAUSE_MS = 5000;
