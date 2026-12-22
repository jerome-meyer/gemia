import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { DesktopPlayerHud } from './components/DesktopPlayerHud.tsx';
import './index.css';

const isPlayerHud =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('playerHud') === '1';

if (isPlayerHud) {
  document.documentElement.classList.add('player-hud-mode');
  document.body.classList.remove('bg-[#0b0b0e]');
  document.body.style.background = 'transparent';
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>{isPlayerHud ? <DesktopPlayerHud /> : <App />}</StrictMode>,
);
