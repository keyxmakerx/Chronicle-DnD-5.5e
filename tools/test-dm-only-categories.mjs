// Monsters are the DM's to read: Chronicle keeps a category marked `director`
// out of players' rules pages, search, tooltips and data files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { categories } = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));

test('monsters are the DM’s alone, and nothing a player picks from is', () => {
  assert.deepEqual(categories.filter((c) => c.director === true).map((c) => c.slug), ['monsters']);
});
