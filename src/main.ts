import './style.css';
import { Lab } from './lab/lab';

async function start(): Promise<void> {
  await new Lab().start();
}

start().catch((error: unknown) => {
  console.error(error);
  const message = document.getElementById('error')!;
  message.textContent = 'The 3D view could not start. Check that hardware acceleration (WebGL) is on in this browser.';
  message.hidden = false;
});
