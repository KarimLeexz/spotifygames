import { render } from 'preact';
import '@fontsource-variable/archivo/wdth.css';
import './index.css';
import { App } from './app';

render(<App />, document.getElementById('app')!);
