import type { LanguageName } from './i18n';

export function formatBytes(bytes: number, language: LanguageName = 'en'): string {
	const formatter = new Intl.NumberFormat(language, {
		minimumFractionDigits: 1,
		maximumFractionDigits: 1,
	});
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${formatter.format(bytes / 1024)} KB`;
	return `${formatter.format(bytes / (1024 * 1024))} MB`;
}

export function formatDimensions(
	width: number,
	height: number,
	language: LanguageName = 'en'
): string {
	const pixels = language === 'zh-CN' ? '像素' : 'pixels';
	return `${width.toLocaleString(language)} x ${height.toLocaleString(language)} ${pixels}`;
}
