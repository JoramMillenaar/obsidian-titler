import { TitleFormat } from "../../types";
import { MORE_TITLE_COUNT, TITLE_COUNT } from "../../constants";
import { GenerationRequest } from "../../generation/protocol";
import { detectLanguage } from "../text/language";
import { buildTitleMessages, maxNewTokens, NOTE_MARKER } from "./prompt";

/**
 * How much of the note decides its language: the opening, which sets the topic. A note that starts
 * in English and quotes a long Dutch message is an English note about that message.
 */
const LANGUAGE_SAMPLE_CHARS = 2000;

export type TitleRequestOptions = {
	/**
	 * Asking for more: the titles offered already, which the reply shouldn't repeat. The model sees
	 * them as its own earlier reply and is asked for more; the reply is sampled, with room for a
	 * few extra in case some repeat anyway.
	 */
	avoid?: string[];
	/** Titles that won't be offered whatever the model says: the note's current name, "Untitled". */
	exclude?: string[];
	/** How many new titles the reply stops at: fewer than TITLE_COUNT when an earlier try found some. */
	needed?: number;
	/** When asking for more: the sampling temperature, else the model's own. */
	temperature?: number;
};

/**
 * The request that asks the model for titles for `noteText` (plain text, see toPlainText). The
 * prompt names the note's language when it can be told, since some models otherwise answer in English.
 * The reply stops once it holds `needed` titles that will be offered, not counting ones filtered out.
 */
export function buildTitleRequest(format: TitleFormat, noteText: string, {avoid, exclude = [], needed = TITLE_COUNT, temperature}: TitleRequestOptions = {}): GenerationRequest {
	const more = avoid !== undefined;
	return {
		messages: buildTitleMessages(format, {languageHint: detectLanguage(noteText.slice(0, LANGUAGE_SAMPLE_CHARS))?.name, previous: avoid}),
		note: {marker: NOTE_MARKER, text: noteText},
		params: {
			maxNewTokens: Math.ceil(maxNewTokens(format) * (more ? MORE_TITLE_COUNT : TITLE_COUNT) / TITLE_COUNT),
			stopAfterItems: needed,
			countTitles: {format, exclude: [...exclude, ...(avoid ?? [])]},
			sample: more,
			...(more && temperature !== undefined && {temperature}),
		},
	};
}
