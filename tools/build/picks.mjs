// Writes what a class, background or species lets a new hero pick into its
// entry (`pick_grants`, which Chronicle's hero creator asks), from the words
// and tables already in the data. Run it after editing classes, spells,
// backgrounds or species: node tools/build/picks.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const url = (f) => new URL(`../../data/${f}.json`, import.meta.url);
const read = (f) => JSON.parse(readFileSync(url(f), 'utf8'));

export const SKILLS = {
  Acrobatics: 'Dexterity', 'Animal Handling': 'Wisdom', Arcana: 'Intelligence', Athletics: 'Strength', Deception: 'Charisma',
  History: 'Intelligence', Insight: 'Wisdom', Intimidation: 'Charisma', Investigation: 'Intelligence', Medicine: 'Wisdom',
  Nature: 'Intelligence', Perception: 'Wisdom', Performance: 'Charisma', Persuasion: 'Charisma', Religion: 'Intelligence',
  'Sleight of Hand': 'Dexterity', Stealth: 'Dexterity', Survival: 'Wisdom',
};
const skillOption = (name) => ({ name, value: name, description: `${SKILLS[name]}.` });
const named = (text) => Object.keys(SKILLS).filter((s) => String(text).includes(s));

// The spells of one class at one level, as options.
function spellOptions(spells, cls, level) {
  return spells
    .filter((s) => s.properties.level === level && s.properties.classes.split(', ').includes(cls))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => ({ name: s.name, value: s.name, group: s.properties.school, description: s.summary }));
}

export function classGrants(cls, spells) {
  const p = cls.properties;
  const out = [];
  const m = /^Choose (?:any )?(\d+)/.exec(p.proficiency_choices);
  const list = named(p.proficiency_choices);
  out.push({ label: cls.name, count: Number(m[1]), options: (list.length ? list : Object.keys(SKILLS)).map(skillOption) });
  const first = p.level_table[0];
  if (first.cantrips) {
    out.push({ label: cls.name, kind: 'ability', noun: ['cantrip', 'cantrips'], count: first.cantrips, options: spellOptions(spells, cls.name, 0) });
  }
  if (first.prepared_spells) {
    out.push({ label: cls.name, kind: 'ability', noun: ['level 1 spell', 'level 1 spells'], count: first.prepared_spells, options: spellOptions(spells, cls.name, 1) });
  }
  return out;
}

export function backgroundGrants(b) {
  return [{ label: b.name, gives: named(b.properties.skill_proficiencies).map((name) => ({ name, value: name })) }];
}

// The two species whose traits let a hero choose a skill.
export function speciesGrants(r) {
  for (const t of r.properties.species_traits) {
    if (/proficiency in the .*\bor\b.* skill/.test(t.description)) return [{ label: r.name, count: 1, options: named(t.description).map(skillOption) }];
    if (/proficiency in one skill of your choice/.test(t.description)) return [{ label: r.name, count: 1, options: Object.keys(SKILLS).map(skillOption) }];
  }
  return null;
}

export function build() {
  const spells = read('spells');
  const set = (e, grants) => {
    const { pick_grants: _old, ...rest } = e.properties;
    return { ...e, properties: grants ? { ...rest, pick_grants: grants } : rest };
  };
  return {
    classes: read('classes').map((c) => set(c, classGrants(c, spells))),
    backgrounds: read('backgrounds').map((b) => set(b, backgroundGrants(b))),
    races: read('races').map((r) => set(r, speciesGrants(r))),
  };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  for (const [f, list] of Object.entries(build())) writeFileSync(url(f), `${JSON.stringify(list, null, 2)}\n`);
}
