import type { LanguageName } from './i18n';

export function isLanguageName(value: string | null): value is LanguageName {
	return value === 'en' || value === 'zh-CN';
}

export function initialLanguage(): LanguageName {
	const stored = localStorage.getItem('merge-images-language');
	if (isLanguageName(stored)) return stored;
	const candidates = navigator.languages?.length ? navigator.languages : [navigator.language];
	return candidates.some((language) => language.toLowerCase().startsWith('zh')) ? 'zh-CN' : 'en';
}
