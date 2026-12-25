// The hero sheet's figures, worked out from this package's own data, and what
// its markup lets each reader do.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { build } from './build/picks.mjs';

const S = createRequire(import.meta.url)('../widgets/hero-sheet.js');
const read = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const files = { classes: 'classes', features: 'class-features', feats: 'feats', races: 'races', spells: 'spells', equipment: 'equipment' };
const refs = S.refsFrom(Object.keys(files), Object.values(files).map((f) => read(`data/${f}.json`)));
const manifest = read('manifest.json');
const names = (...n) => JSON.stringify(n);
const wizard = { class: 'Wizard', subclass: 'Evoker', race: 'Human', background: 'Sage', level: 5, str: 8, dex: 14, con: 14, int: 16, wis: 13, cha: 10,
  hp_max: 32, hp_current: 27, ac: 12, slots_1: 2, skills_json: names('Arcana', 'History'),
  spells_json: names('Fire Bolt', 'Fireball', 'Misty Step', 'Shield'), weapons_json: names('Dagger') };
const lines = (l) => l.map((x) => [x.name, x.chip || '', x.figures]);

test('a wizard’s turn reads as the signed picture does', () => {
  const t = S.turnOf(wizard, refs);
  assert.deepEqual(lines(t.action).slice(0, 3), [['Fire Bolt', '', '+6 · 2d10 fire'], ['Fireball', '3rd slot', 'Dex 14 · 8d6 fire'], ['Dagger', '', '+5 · 1d4+2 piercing']]);
  assert.deepEqual(lines(t.bonus)[0], ['Misty Step', '2nd slot', '']);
  assert.deepEqual(lines(t.reaction)[0], ['Shield', '1st slot', '+5 AC']);
  assert.deepEqual(S.slotsOf(wizard, refs).map((s) => [s.left, s.max]), [[2, 4], [3, 3], [2, 2]]);
  const c = S.casting(wizard, refs);
  assert.deepEqual([c.ability, c.dc, c.attack], ['int', 14, 6]);
  assert.deepEqual(S.savesOf(wizard, refs).map((s) => s.bonus), [-1, 2, 2, 6, 4, 0]);
});

test('a monk uses the better score and its own die; a fighter is trained with every weapon', () => {
  const monk = { class: 'Monk', level: 5, str: 10, dex: 16, wis: 14 };
  assert.equal(S.turnOf(monk, refs).action.find((l) => l.name === 'Unarmed Strike').figures, '+6 · 1d8+3 bludgeoning');
  const f = { class: 'Fighter', level: 1, str: 17, dex: 14 };
  assert.equal(S.weaponLine({ name: 'Longsword' }, f, refs).figures, '+5 · 1d8+3 slashing');
  assert.equal(S.weaponLine({ name: 'Old Family Blade', base: 'longsword', bonus: 1 }, f, refs).figures, '+6 · 1d8+4 slashing', 'a named weapon Foundry says is a longsword +1');
  for (const [base, dice] of [['lightcrossbow', '1d8'], ['handcrossbow', '1d6'], ['heavycrossbow', '1d10'], ['lighthammer', '1d4'], ['warpick', '1d8'], ['light-crossbow', '1d8']]) {
    assert.match(S.weaponLine({ name: 'Old Family Heirloom', base }, f, refs).figures, new RegExp(`\\b${dice}\\b`), `renamed, Foundry base ${base}`);
  }
  assert.equal(S.weaponLine({ name: 'Mystery', base: '' }, f, refs).figures, '');
  assert.equal(S.weaponLine({ name: 'Longsword' }, { ...f, class: 'Wizard' }, refs).figures, '+3 · 1d8+3 slashing', 'no proficiency');
  assert.equal(S.weaponLine({ name: 'Moon Spoon' }, f, refs).figures, '', 'nothing is invented');
});

test('no score, no figure', () => {
  const t = S.turnOf({ class: 'Wizard', spells_json: names('Fire Bolt'), weapons_json: names('Dagger') }, refs);
  assert.deepEqual(lines(t.action).map((l) => l[2]), ['1d10 fire', '1d4 piercing']);
});

test('a spell’s figures never call a helpful save one to beat, nor a caster’s own harm its damage', () => {
  const fig = (n) => S.spellFigures(refs.spells[n], { dc: 14, attack: 6, mod: 3 }, 5);
  for (const n of ['haste', 'beacon of hope', 'dimension door', 'teleport', 'wish', 'meld into stone']) assert.equal(fig(n), '', n);
  assert.equal(fig('cure wounds'), '2d8+3 healed');
  for (const k of Object.keys(refs.spells)) assert.doesNotMatch(fig(k), /undefined|NaN|null/, k);
});

test('what Foundry sends counts beside what is picked here', () => {
  const f = { ...wizard, foundry_skills_json: JSON.stringify({ ste: { value: 1 }, arc: { value: 2 } }),
    spells_json: JSON.stringify([{ name: 'Fireball', level: 3, prepared: 0 }, { name: 'Homemade Hex', level: 1, prepared: 1 }]),
    weapons_json: JSON.stringify([{ name: 'Dagger', equipped: false }]) };
  const rank = Object.fromEntries(S.skillsOf(f).map((s) => [s.name, s.rank]));
  assert.deepEqual([rank.Stealth, rank.Arcana, rank.History, rank.Nature], [1, 2, 1, 0]);
  const all = Object.values(S.turnOf(f, refs)).flat().map((l) => l.name);
  assert.ok(!all.includes('Fireball') && !all.includes('Dagger'), 'not prepared, not in hand');
  assert.deepEqual(JSON.parse(S.stored(S.toggled(S.listOf(f.spells_json), 'Shield'))),
    [{ name: 'Fireball', level: 3, prepared: 0 }, { name: 'Homemade Hex', level: 1, prepared: 1 }, 'Shield'], 'a pick leaves Foundry’s objects whole');
  assert.deepEqual(S.slotsOf({ ...wizard, slots_1: 6 }, refs)[0], { field: 'slots_1', level: 1, left: 6, max: 6 });
});

test('damage takes temporary hit points first, and healing stops at the most', () => {
  assert.deepEqual(S.hurt({ cur: 20, max: 30, temp: 5 }, 8), { hp_temp: 0, hp_current: 17 });
  assert.deepEqual(S.hurt({ cur: 3, max: 30, temp: 0 }, 8), { hp_temp: 0, hp_current: 0 });
  assert.deepEqual(S.heal({ cur: 25, max: 30, temp: 0 }, 8), { hp_current: 30 });
});

test('only who may change the hero gets controls, and text is escaped', () => {
  const d = { name: '<img src=x>', campaignId: 'c', entityId: 'e', fields: { ...wizard, race: '<b>x</b>', weapons_json: names('<script>') } };
  const plain = S.sheetHtml(d, refs), mine = S.sheetHtml({ ...d, isOwner: true, canEdit: true }, refs);
  assert.doesNotMatch(plain, /data-dh-open|data-dh-pick/);
  assert.match(mine, /data-dh-open="hp"[\s\S]*data-dh-open="ac"[\s\S]*data-dh-pick="spells"/);
  assert.doesNotMatch(S.sheetHtml({ ...d, isOwner: true, foundryLinked: true }, refs), /data-dh-open="ac"/, 'Foundry works Armor Class out');
  assert.doesNotMatch(mine, /<img|<script|<b>x/);
});

test('the picks written in the data are what the script gives from the spell list and the class words', () => {
  for (const [f, list] of Object.entries(build())) assert.deepEqual(read(`data/${f}.json`), list, `${f}: run node tools/build/picks.mjs`);
  const wiz = refs.classes.wizard.properties.pick_grants;
  assert.deepEqual(wiz.map((g) => [g.noun?.[0] || 'skill', g.count]), [['skill', 2], ['cantrip', 3], ['level 1 spell', 4]]);
  assert.deepEqual(refs.classes.bard.properties.pick_grants[0].options.length, 18, 'a bard picks from every skill');
});

test('the sheet writes only to fields the manifest lets a hero’s player change', () => {
  const fields = Object.fromEntries(manifest.entity_presets.find((p) => p.slug === 'dnd5e-character').fields.map((f) => [f.key, f]));
  for (const k of ['hp_current', 'hp_temp', 'ac', 'pact_slots', ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `slots_${n}`)]) assert.deepEqual([fields[k].play.edit, fields[k].play.kind], ['owner', 'counter'], k);
  for (const k of ['spells_json', 'weapons_json', 'expertise_json']) assert.deepEqual([fields[k].play.edit, fields[k].play.kind], ['owner', 'names'], k);
  for (const r of manifest.renderers) assert.ok(manifest.widgets.some((w) => w.slug === r.widget), r.widget);
});
