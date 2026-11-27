import { Casing, ChatMessage, TitleFormat } from "../../types";
import { TITLE_COUNT, TITLE_TYPES } from "../../constants";

/** Where the note's text goes in the prompt. The worker fills it in after cutting the note to the model's token budget. */
export const NOTE_MARKER = "{{NOTE}}";

export const CASING_INSTRUCTIONS: Record<Casing, string> = {
	sentence: "Use sentence case.",
	title: "Use Title Case.",
	lower: "Use lowercase.",
};

export type PromptOptions = {
	count?: number;
	/** Name of the note's language, when known, to keep small models from answering in English. */
	languageHint?: string;
	/** Titles offered already, which the reply should not repeat. */
	avoid?: string[];
};

/**
 * The type is what's asked for ("3 different book subtitles"), not a hint beside a request for
 * titles: next to "titles", the model writes headings whatever the hint says. No example titles
 * here: small models copy an example into their answer for unrelated notes.
 */
export function systemPrompt(format: TitleFormat, options: PromptOptions = {}): string {
	const count = options.count ?? TITLE_COUNT;
	const type = TITLE_TYPES[format.type];
	const language = options.languageHint
		? `Write them in ${options.languageHint}, the language of the note.`
		: "Write them in the same language as the note.";
	return [
		`You name notes. Read the note and reply with exactly ${count} different ${type.plural} for it, one per line, numbered 1. to ${count}.`,
		`Each is ${type.description}, about the note as a whole.`,
		CASING_INSTRUCTIONS[format.casing],
		language,
		"Be specific to what this note is about, in your own words rather than a line copied from it.",
		"No quotes, emojis, hashtags or final punctuation. Reply with the list only.",
		...(options.avoid?.length ? [`These titles were suggested already, so give different ones: ${options.avoid.join("; ")}.`] : []),
	].join(" ");
}

export function userPrompt(): string {
	return `<note>\n${NOTE_MARKER}\n</note>`;
}

/** The chat that asks for titles; the note itself goes in at {@link NOTE_MARKER}. */
export function buildTitleMessages(format: TitleFormat, options: PromptOptions = {}): ChatMessage[] {
	return [
		{role: "system", content: systemPrompt(format, options)},
		{role: "user", content: userPrompt()},
	];
}

/** Output budget for one reply: the list, numbering and line breaks included. */
export function maxNewTokens(format: TitleFormat): number {
	return TITLE_TYPES[format.type].maxNewTokens;
}
