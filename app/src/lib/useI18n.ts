import { useMergerStore } from '../store';
import { translate, type TranslationKey, type TranslationParams } from './i18n';

export function useI18n() {
	const language = useMergerStore((state) => state.language);
	return {
		language,
		t: (key: TranslationKey, params?: TranslationParams) => translate(language, key, params),
	};
}
