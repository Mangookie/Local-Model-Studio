import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
test('Windows PowerShell 5 launcher script has a UTF-8 BOM for Russian UI text', async () => {
  const source = await readFile(new URL('../../launcher/Open-Launcher.ps1', import.meta.url));
  assert.deepEqual([...source.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  const text = new TextDecoder('utf-8', { fatal: true }).decode(source);
  assert.match(text, /[\u0400-\u04ff]/u);
});