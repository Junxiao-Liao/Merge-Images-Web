import { Moon, Sun } from 'lucide-react';
import { useMergerStore } from '../store';
import { useI18n } from '../lib/useI18n';
import type { LanguageName } from '../lib/i18n';

function GitHubIcon() {
	return (
		<svg
			width="19"
			height="19"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.45.28-2.98 0-4.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.55-.3 3.11 0 4.5-.73 1.02-1.08 2.25-1 3.5 0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
			<path d="M9 18c-4.51 2-5-2-7-2" />
		</svg>
	);
}

export default function Header() {
	const theme = useMergerStore((state) => state.theme);
	const language = useMergerStore((state) => state.language);
	const setTheme = useMergerStore((state) => state.setTheme);
	const setLanguage = useMergerStore((state) => state.setLanguage);
	const { t } = useI18n();
	return (
		<header className="site-header">
			<div className="header-inner">
				<a className="brand" href="./" aria-label={t('app.home')}>
					<span className="brand-mark" aria-hidden="true">
						M
					</span>
					<span>
						<strong>Merge Images</strong>
						<small>{t('app.tagline')}</small>
					</span>
				</a>
				<div className="header-actions">
					<select
						className="language-select"
						data-testid="language-select"
						aria-label={t('header.language')}
						value={language}
						onChange={(event) => setLanguage(event.target.value as LanguageName)}
					>
						<option value="en">English</option>
						<option value="zh-CN">简体中文</option>
					</select>
					<a
						className="icon-button"
						href="https://github.com/Junxiao-Liao/Merge-Images-Web"
						target="_blank"
						rel="noreferrer"
						aria-label={t('header.githubRepository')}
					>
						<GitHubIcon />
					</a>
					<button
						className="icon-button"
						type="button"
						onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
						aria-label={t('header.toggleTheme')}
					>
						{theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
					</button>
				</div>
			</div>
		</header>
	);
}
