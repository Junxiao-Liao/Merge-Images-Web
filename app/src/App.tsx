import { useEffect } from 'react';
import Header from './components/Header';
import Editor from './components/Editor';
import ResultView from './components/ResultView';
import ErrorDialog from './components/ErrorDialog';
import BuildDiagnostics from './components/BuildDiagnostics';
import PwaUpdatePrompt from './components/PwaUpdatePrompt';
import { useMergerStore } from './store';
import type { ViewName } from './shared/types';

function basePath(): string {
	return import.meta.env.BASE_URL.replace(/\/$/, '');
}

function pathFor(view: ViewName): string {
	const base = basePath();
	return view === 'result' ? `${base}/preview` : `${base}/`;
}

function isPreviewPath(): boolean {
	return window.location.pathname.replace(/\/$/, '').endsWith('/preview');
}

export default function App() {
	const view = useMergerStore((state) => state.view);
	const result = useMergerStore((state) => state.result);
	const theme = useMergerStore((state) => state.theme);
	const language = useMergerStore((state) => state.language);
	const setView = useMergerStore((state) => state.setView);

	useEffect(() => {
		document.documentElement.lang = language;
	}, [language]);

	useEffect(() => {
		document.documentElement.dataset.theme = theme;
		document
			.querySelector("meta[name='theme-color']")
			?.setAttribute('content', theme === 'light' ? '#f4f4f0' : '#111111');
	}, [theme]);

	useEffect(() => {
		if (isPreviewPath() && useMergerStore.getState().result) setView('result');
		const handlePopState = () => {
			if (isPreviewPath() && useMergerStore.getState().result) setView('result');
			else setView('editor');
		};
		window.addEventListener('popstate', handlePopState);
		return () => window.removeEventListener('popstate', handlePopState);
	}, [setView]);

	useEffect(() => {
		if (view === 'result' && !result) {
			setView('editor');
			return;
		}
		const nextPath = pathFor(view);
		if (window.location.pathname !== nextPath) {
			window.history.pushState({}, '', nextPath);
		}
	}, [view, result, setView]);

	const resultVisible = view === 'result' && result !== null;
	return (
		<div className={resultVisible ? 'app-shell app-shell-result' : 'app-shell app-shell-editor'}>
			<Header />
			<main className="app-main">{resultVisible ? <ResultView /> : <Editor />}</main>
			<ErrorDialog />
			<BuildDiagnostics />
			<PwaUpdatePrompt />
		</div>
	);
}
