import './styles.css';
import { createRoot } from 'react-dom/client';
import { installBrowserHandlers } from './app/browser';
import { AppController } from './app/controller';
import { App } from './ui/App';

const app = new AppController();
installBrowserHandlers(app);
createRoot(document.getElementById('root')!).render(<App app={app} />);
