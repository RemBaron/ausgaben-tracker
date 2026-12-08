import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './app';
import { applyTheme, getTheme } from './ui/theme';
import './styles.css';

applyTheme(getTheme());
registerSW({ immediate: true });

render(<App />, document.getElementById('app')!);
