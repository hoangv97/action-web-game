import './style.css';
import { Lab } from './lab/lab';
import { App } from './ui/app';

const root = document.getElementById('app')!;
const inLab = location.hash === '#lab';
// The lab and the game are separate pages in one file.
addEventListener('hashchange', () => location.reload());

async function start(): Promise<void> {
  if (inLab) await new Lab(root).start();
  else new App(root).start();
}

start().catch((error: unknown) => {
  console.error(error);
  const message = document.createElement('p');
  message.className = 'fatal';
  message.setAttribute('role', 'alert');
  message.textContent = 'The 3D view could not start. Check that hardware acceleration (WebGL) is on in this browser.';
  root.replaceChildren(message);
});
