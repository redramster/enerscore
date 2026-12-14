import '@fontsource/source-sans-3/latin-400.css';
import '@fontsource/source-sans-3/latin-500.css';
import '@fontsource/source-sans-3/latin-600.css';
import '@fontsource/noto-sans-hebrew/hebrew-400.css';
import '@fontsource/noto-sans-hebrew/hebrew-500.css';
import '@fontsource/noto-sans-hebrew/hebrew-600.css';
import './styles.css';
import { createRoot } from 'react-dom/client';
import { installBrowserHandlers } from './app/browser';
import { AppController } from './app/controller';
import { App } from './ui/App';

const app = new AppController();
installBrowserHandlers(app);
createRoot(document.getElementById('root')!).render(<App app={app} />);
