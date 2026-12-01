import { Images, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useMergerStore } from '../store';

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
	const setTheme = useMergerStore((state) => state.setTheme);
	return (
		<header className="site-header">
			<div className="header-inner">
				<a className="brand" href="./" aria-label="Merge Images home">
					<span className="brand-mark">
						<Images size={22} strokeWidth={2.2} />
					</span>
					<span>
						<strong>Merge Images</strong>
						<small>Local stitching studio</small>
					</span>
				</a>
				<div className="header-actions">
					<span className="privacy-pill">
						<ShieldCheck size={15} />
						100% local
					</span>
					<a
						className="icon-button"
						href="https://github.com/Junxiao-Liao/Merge-Images-Web"
						target="_blank"
						rel="noreferrer"
						aria-label="GitHub repository"
					>
						<GitHubIcon />
					</a>
					<button
						className="icon-button"
						type="button"
						onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
						aria-label="Toggle theme"
					>
						{theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
					</button>
				</div>
			</div>
		</header>
	);
}
