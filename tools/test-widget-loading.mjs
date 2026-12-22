// Pins which scripts Chronicle loads only on sight. A script no page asks for
// by name must say which Chronicle widget it adds to, or it never loads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { widgets } = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const code = (f) => readFileSync(join(root, f), 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');

test('every script loads on sight', () => {
  assert.deepEqual(widgets.filter((w) => w.on_sight !== true).map((w) => w.slug), []);
});

test('a script Chronicle mounts itself loads with the widget it adds to', () => {
  for (const w of widgets) {
    if (w.host_mounted) assert.ok(w.loads_with?.length, `${w.slug} never loads without loads_with`);
    if (/chronicle:encounter-draft/.test(code(w.script_file))) {
      assert.ok(w.loads_with?.includes('encounters'), `${w.slug} listens to the encounter builder`);
    }
  }
});
