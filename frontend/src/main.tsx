import { createRoot } from 'react-dom/client';
import App from './App';
import HomeFeedbackProvider from './features/mascot/HomeFeedbackProvider';
import './style.css';
import './responsive.css';
import './home.css';
import './canvas.css';

createRoot(document.getElementById('root')!).render(
  <HomeFeedbackProvider>
    <App />
  </HomeFeedbackProvider>,
);
