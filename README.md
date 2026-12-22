<h1 align="center">D&amp;D 5th Edition (SRD 5.2 / 5.1) for Chronicle</h1>

<p align="center">
  <b>D&amp;D 5e page types, a DM Screen layout and Foundry VTT sync for <a href="https://github.com/keyxmakerx/Chronicle">Chronicle</a>.</b><br>
  Character options (species, classes, backgrounds) from the SRD 5.2, the 2024 rules; spells, monsters, magic items and conditions from the SRD 5.1, the 2014 rules. Both under CC-BY-4.0.
</p>

## What it adds

- **Page types**: Character, Monster, Spell and Magic Item. The character sheet carries all five coins (cp, sp, ep, gp, pp).
- **DM Screen**: each hero's Hit Points (current and max, flagged below half) and Armor Class, the class under the hero's name, and the conditions from the Conditions reference.
- **Encounter totals**: a panel in the encounter builder that sums the fight: the heroes and their levels, and the creatures and their XP (from each monster page's challenge rating, using the SRD 5.1 table). Type the XP your party takes on comfortably once per campaign, and every encounter's bar fills against it. The panel never labels a fight easy or deadly, and lists a figure a page doesn't give as not counted.
- **Shop checks**: haggling (Charisma) and looking closer (Wisdom) in a Chronicle shop roll a d20 against DC 10, 15 or 20.
- **Relation types**: ally, enemy, patron, leader, mentor, worships, created and owns (with quantity and equipped details).
- **Reference data**: all nine species, all twelve classes and the four backgrounds of the SRD 5.2, so the hero builder offers a species, class and background step. All fifteen conditions. Spells, monsters and magic items are a small starter sample from the SRD 5.1 that shows the format; they are not a rules reference. Players never see the monster entries: only the DM and co-DMs can open or search them.

### Foundry VTT sync

Needs the [Chronicle Sync module](https://github.com/keyxmakerx/Chronicle-Foundry-Module). There is nothing else to set up.

- **Characters**: ability scores, hit points and coins sync both ways. Level, Armor Class, speed and proficiency bonus are read from Foundry and never written back, because Foundry works them out.
- **Species and background** are the race and background items on the Foundry sheet. A pick made in Chronicle puts that item on the sheet (from a compendium when one has it), and the item on the sheet is what Chronicle shows.
- **Class, alignment and player name** stay in Chronicle. Class drives Foundry's own level-up steps, so set it there too.
- **Monsters** become Foundry NPC actors when they are used: a fight places one, or **Add to Foundry** on the page. Size, type and subtype, alignment, challenge rating, hit points, armor class, walking speed, ability scores and environment go across. Chronicle owns the stat block and nothing is sent back.

## Install

You need to be a site admin. Chronicle installs a package from its GitHub releases. **This repository has not published a release yet, so there is nothing to install until the first one is out.** Once it is:

1. In Chronicle's admin sidebar, open **Game systems & modules** and press **Add package**.
2. Paste `https://github.com/keyxmakerx/Chronicle-DnD-5.5e`, leave the type on **Game system** and add it. Chronicle installs the newest stable release.
3. In your campaign, open **Campaign settings > Game & features** and pick **D&D 5th Edition** in the **Game system** card.

To update, install the newer version from the same admin page. At its next start Chronicle adds any sheet fields the new version brings to the hero and creature types of campaigns using this system. It never brings back a field an owner deleted, and it does not create page types or change existing fields.

## Contributing

To add more SRD content:

1. Add entries to the matching `data/*.json` file.
2. Follow the existing entry format: `id`, `name`, `summary`, `description`, `properties`, `tags`, `source`. The character field keyed `race` is labelled Species, and its file is still `races.json`.
3. Use only SRD content: the SRD 5.2 for `races.json`, `classes.json` and `backgrounds.json`, the SRD 5.1 for the other files, so each file stays on one ruleset and under one licence.
4. Put `"source": "SRD 5.2"` or `"SRD 5.1"` on every entry to match its file.
5. Keep every property a string or number; the hero builder and the reference pages cannot show nested values.

Tests run with Node 20 or later: `node --test tools/*.mjs`.

## License

Two parts, with different sources:

- **Reference content in `data/`**: species, classes and backgrounds come from the System Reference Document 5.2, the rest from the System Reference Document 5.1, both by Wizards of the Coast LLC and used under CC-BY-4.0.
- **This package's own work** (`widgets/`, `tools/`, `manifest.json`, this README) is CC-BY-4.0.

[LICENSE](LICENSE) carries the required attribution.
