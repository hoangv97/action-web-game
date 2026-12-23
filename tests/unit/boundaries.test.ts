import { ESLint } from 'eslint';
import { expect, it } from 'vitest';

const eslint = new ESLint();

async function blocked(filePath: string, module: string): Promise<boolean> {
  const [result] = await eslint.lintText(`import '${module}';\n`, { filePath });
  return result!.messages.some(({ ruleId }) => ruleId === 'no-restricted-imports');
}

it('keeps games away from vision, and rules away from 3D code', async () => {
  expect(await blocked('src/games/demo/view.ts', '../../vision/types')).toBe(true);
  expect(await blocked('src/games/demo/rules.ts', '../../vision/types')).toBe(true);
  expect(await blocked('src/games/demo/rules.ts', 'three')).toBe(true);
  expect(await blocked('src/games/demo/view.ts', 'three')).toBe(false);
}, 30_000);
