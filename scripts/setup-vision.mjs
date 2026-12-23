// Puts the MediaPipe files and pose models in public/mediapipe, so the app
// serves them itself. Does nothing if they are already there and correct.
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';

const target = 'public/mediapipe';
const wasmFrom = 'node_modules/@mediapipe/tasks-vision/wasm';
const wasm = ['vision_wasm_internal', 'vision_wasm_module_internal'].flatMap((n) => [`${n}.js`, `${n}.wasm`]);
const models = {
  lite: '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a',
  full: '5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1',
  heavy: '64437af838a65d18e5ba7a0d39b465540069bc8aae8308de3e318aad31fcbc7b',
};

const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const size = (path) => stat(path).then((s) => s.size, () => -1);

async function addModel([name, hash]) {
  const file = `pose_landmarker_${name}.task`;
  const existing = await readFile(`${target}/${file}`).catch(() => null);
  if (existing && sha256(existing) === hash) return;
  const url = `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${name}/float16/1/${file}`;
  console.log(`Downloading ${file}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (sha256(data) !== hash) throw new Error(`${file} is not the expected file. It was not saved.`);
  await writeFile(`${target}/${file}.part`, data);
  await rename(`${target}/${file}.part`, `${target}/${file}`);
}

try {
  await mkdir(target, { recursive: true });
  await Promise.all([
    ...wasm.map(async (file) => {
      const from = `${wasmFrom}/${file}`;
      if ((await size(from)) !== (await size(`${target}/${file}`))) await copyFile(from, `${target}/${file}`);
    }),
    ...Object.entries(models).map(addModel),
  ]);
} catch (error) {
  console.error(`Could not set up the pose tracking files: ${error.message}${error.cause ? ` (${error.cause.message})` : ''}`);
  console.error('Behind a company proxy, set HTTPS_PROXY and NODE_USE_ENV_PROXY=1 in your terminal and try again.');
  process.exitCode = 1;
}
