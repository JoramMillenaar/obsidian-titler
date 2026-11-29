import { DeviceSettings, TitlerPluginData, TitlerSettings, TitleType } from "../../types";
import {
	DEFAULT_DEVICE_SETTINGS,
	DEFAULT_SETTINGS,
	GENERATION_MODELS,
	MAX_UNLOAD_AFTER_SECONDS,
	TITLE_CASINGS,
	TITLE_TYPES,
} from "../../constants";

function oneOf<T extends string>(value: unknown, allowed: readonly string[], fallback: T): T {
	return typeof value === "string" && allowed.includes(value) ? value as T : fallback;
}

/** Settings from before title types: a length and a style, which the type replaced. */
type LegacySettings = {length?: unknown; style?: unknown};

function titleTypeOf(value: (Partial<TitlerSettings> & LegacySettings) | undefined): TitleType {
	if (value?.titleType !== undefined) return oneOf(value.titleType, Object.keys(TITLE_TYPES), DEFAULT_SETTINGS.titleType);
	if (value?.style === "question") return "question";
	if (value?.style === "claim") return "claim";
	if (value?.style === "topic" && value.length === "long") return "subtitle";
	return DEFAULT_SETTINGS.titleType;
}

export function normalizeSettings(
	value: (Partial<TitlerSettings> & LegacySettings) | undefined,
): TitlerSettings {
	const minWords = value?.minWords;

	return {
		autoTitle: typeof value?.autoTitle === "boolean"
			? value.autoTitle
			: DEFAULT_SETTINGS.autoTitle,
		casing: oneOf(value?.casing, TITLE_CASINGS.map((casing) => casing.id), DEFAULT_SETTINGS.casing),
		titleType: titleTypeOf(value),
		minWords: typeof minWords === "number" && Number.isFinite(minWords) && minWords >= 1
			? Math.round(minWords)
			: DEFAULT_SETTINGS.minWords,
		advancedOpen: typeof value?.advancedOpen === "boolean"
			? value.advancedOpen
			: DEFAULT_SETTINGS.advancedOpen,
		modelId: oneOf(value?.modelId, Object.keys(GENERATION_MODELS), DEFAULT_SETTINGS.modelId),
	};
}

export function normalizePluginData(
	value: Partial<TitlerPluginData> | undefined,
): TitlerPluginData {
	return {settings: normalizeSettings(value?.settings)};
}

export function normalizeDeviceSettings(
	value: Partial<DeviceSettings> | null | undefined,
): DeviceSettings {
	const unloadAfterSeconds = value?.unloadAfterSeconds;

	return {
		modelDisabled: typeof value?.modelDisabled === "boolean"
			? value.modelDisabled
			: DEFAULT_DEVICE_SETTINGS.modelDisabled,
		forceWasm: typeof value?.forceWasm === "boolean"
			? value.forceWasm
			: DEFAULT_DEVICE_SETTINGS.forceWasm,
		unloadAfterSeconds: typeof unloadAfterSeconds === "number" && Number.isFinite(unloadAfterSeconds) && unloadAfterSeconds >= 0
			? Math.min(MAX_UNLOAD_AFTER_SECONDS, Math.round(unloadAfterSeconds))
			: DEFAULT_DEVICE_SETTINGS.unloadAfterSeconds,
	};
}
