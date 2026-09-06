import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import MemoCapture from './features/ai/MemoCapture';
import './features/ai/memo.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode><MemoCapture /></StrictMode>,
);
