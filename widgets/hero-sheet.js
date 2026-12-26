/**
 * D&D 5e hero sheet — replaces the content of a hero's page.
 *
 * The page is read as one turn: hit points, Armor Class, speed and spell slots
 * on top, the six scores, then what the hero can do as an action, a bonus
 * action and a reaction. Saves, skills, spells, weapons, features and money
 * are one quiet line at the foot, each opening a panel. Chronicle's sheet
 * engine (Chronicle.sheetMotion) owns the looks and the movement.
 *
 * What the hero has comes from its page; what each thing does comes from this
 * package's data files, or from the campaign's own entries. Figures are worked
 * out only where the rules text gives them. A figure the text does not give is
 * left out, never guessed.
 *
 * Layout: pure rules first (exported for node tests), then the markup, then
 * the page glue.
 */
var DndHeroSheet = (function () {
  'use strict';

  var SYSTEM_ID = 'dnd5e';
  var ABILITIES = [
    ['str', 'Strength', 'Str'], ['dex', 'Dexterity', 'Dex'], ['con', 'Constitution', 'Con'],
    ['int', 'Intelligence', 'Int'], ['wis', 'Wisdom', 'Wis'], ['cha', 'Charisma', 'Cha']
  ];
  // Each skill with the ability it uses and the id Foundry knows it by.
  var SKILLS = [
    ['Acrobatics', 'dex', 'acr'], ['Animal Handling', 'wis', 'ani'], ['Arcana', 'int', 'arc'],
    ['Athletics', 'str', 'ath'], ['Deception', 'cha', 'dec'], ['History', 'int', 'his'],
    ['Insight', 'wis', 'ins'], ['Intimidation', 'cha', 'itm'], ['Investigation', 'int', 'inv'],
    ['Medicine', 'wis', 'med'], ['Nature', 'int', 'nat'], ['Perception', 'wis', 'prc'],
    ['Performance', 'cha', 'prf'], ['Persuasion', 'cha', 'per'], ['Religion', 'int', 'rel'],
    ['Sleight of Hand', 'dex', 'slt'], ['Stealth', 'dex', 'ste'], ['Survival', 'wis', 'sur']
  ];
  var COINS = [['pp', 'Platinum'], ['gp', 'Gold'], ['ep', 'Electrum'], ['sp', 'Silver'], ['cp', 'Copper']];
  var MINUS = '\u2212';

  // ── Reading the page ───────────────────────────────────────────────

  function lower(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
  // Names are matched with straight quotes, since typed and book apostrophes differ.
  function key(s) { return lower(s).replace(/[\u2018\u2019]/g, "'"); }
  function numOf(v) {
    if (v == null || v === '') return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }
  function num(fields, k, fallback) {
    var n = numOf(fields[k]);
    return n == null ? fallback : n;
  }
  function signed(n) { return (n < 0 ? MINUS : '+') + Math.abs(n); }
  function ordinal(n) { return n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'); }

  // A stored list: JSON text or a list, of names or of objects with a name.
  function listOf(v) {
    var a = v;
    if (typeof v === 'string') {
      if (!v.trim()) return [];
      try { a = JSON.parse(v); } catch (e) { return []; }
    }
    if (!Array.isArray(a)) return [];
    return a.map(function (x) { return typeof x === 'string' ? { name: x } : x; })
      .filter(function (x) { return x && typeof x.name === 'string' && x.name.trim(); });
  }
  function byName(list) {
    var m = {};
    (list || []).forEach(function (e) { if (e && e.name && !m[key(e.name)]) m[key(e.name)] = e; });
    // A campaign's entry also answers to its old names and to the printed name
    // it takes the place of, since a hero may still store either.
    (list || []).forEach(function (e) {
      if (e && e.name) [e.standsForName].concat(e.oldNames || []).forEach(function (n) { if (n && !m[key(n)]) m[key(n)] = e; });
    });
    return m;
  }
  function props(e) { return (e && e.properties) || {}; }

  function levelOf(fields) { return Math.max(1, Math.min(20, Math.floor(num(fields, 'level', 1)))); }
  function proficiency(fields) { return num(fields, 'proficiency_bonus', 2 + Math.floor((levelOf(fields) - 1) / 4)); }
  // A score not set yet has no modifier: null, so nothing is worked out from it.
  function modOf(fields, ability) {
    var s = numOf(fields[ability]);
    return s == null ? null : Math.floor((s - 10) / 2);
  }
  function abilityKey(word) {
    var w = lower(word);
    for (var i = 0; i < ABILITIES.length; i++) if (lower(ABILITIES[i][1]) === w || ABILITIES[i][0] === w) return ABILITIES[i][0];
    return '';
  }
  function abilityShort(k) {
    for (var i = 0; i < ABILITIES.length; i++) if (ABILITIES[i][0] === k) return ABILITIES[i][2];
    return '';
  }

  // ── What the class gives ───────────────────────────────────────────

  function classRow(refs, fields) {
    var table = props(refs.classes[key(fields['class'])]).level_table, lv = levelOf(fields), row = null;
    (Array.isArray(table) ? table : []).forEach(function (r) { if (r && Number(r.level) === lv) row = r; });
    return row || {};
  }

  // The features a hero has: those its page lists, and those its class and
  // subclass give by its level, so a hero that came from Foundry shows them
  // too. An option (a metamagic, an invocation) counts only when listed.
  function featuresOf(fields, refs) {
    var out = [], seen = {}, lv = levelOf(fields), cls = key(fields['class']), sub = key(fields.subclass);
    var mine = (refs.features || []).filter(function (f) {
      var p = props(f);
      return cls && key(p['class']) === cls && (!p.subclass || key(p.subclass) === sub);
    });
    var known = byName(mine), feats = byName(refs.feats);
    function add(name, e, listed) {
      if (seen[key(name)]) return;
      seen[key(name)] = true;
      out.push({ name: name, description: (listed && listed.description) || (e && e.description) || '', level: Number(props(e).level || (listed && listed.level)) || 0 });
    }
    listOf(fields.features_json).forEach(function (f) { add(f.name, known[key(f.name)] || feats[key(f.name)], f); });
    mine.forEach(function (f) {
      var p = props(f);
      if ((p.kind || 'feature') === 'feature' && Number(p.level) <= lv) add(f.name, f, null);
    });
    return out.sort(function (a, b) { return a.level - b.level; });
  }
  function speciesTraits(fields, refs) {
    var t = props(refs.races[key(fields.race)]).species_traits;
    return (Array.isArray(t) ? t : []).filter(function (x) { return x && x.name; });
  }

  // The ability a class casts with, as its Spellcasting feature says it.
  function castingAbility(fields, refs) {
    var cls = key(fields['class']), found = '';
    (refs.features || []).forEach(function (f) {
      if (found || key(props(f)['class']) !== cls) return;
      var m = /(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) is your spellcasting ability/.exec(f.description || '');
      if (m) found = abilityKey(m[1]);
    });
    return found;
  }
  function casting(fields, refs) {
    var ab = castingAbility(fields, refs), mod = ab ? modOf(fields, ab) : null;
    if (mod == null) return null;
    return { ability: ab, mod: mod, dc: 8 + proficiency(fields) + mod, attack: proficiency(fields) + mod };
  }

  // Spell slots by level: what is left and the most the class table gives. A
  // hero holding more than the table (one with two classes in Foundry) shows
  // what it holds as its most, so a slot is never hidden.
  function slotsOf(fields, refs) {
    var row = classRow(refs, fields), out = [];
    for (var i = 1; i <= 9; i++) {
      var max = Number(row['level_' + i + '_spell_slots']) || 0, left = num(fields, 'slots_' + i, null);
      if (left == null) left = max;
      max = Math.max(max, left);
      if (max > 0) out.push({ field: 'slots_' + i, level: i, left: Math.max(0, left), max: max });
    }
    var pact = Number(row.spell_slots) || 0, held = num(fields, 'pact_slots', null);
    if (held == null) held = pact;
    pact = Math.max(pact, held);
    if (pact > 0) out.push({ field: 'pact_slots', level: Number(row.slot_level) || 0, left: Math.max(0, held), max: pact, pact: true });
    return out;
  }
  // The highest spell level a hero can prepare.
  function topSpellLevel(fields, refs) {
    return slotsOf(fields, refs).reduce(function (n, s) { return Math.max(n, s.level); }, 0);
  }

  function savesOf(fields, refs) {
    var good = String(props(refs.classes[key(fields['class'])]).saving_throws || '').split(',').map(abilityKey);
    return ABILITIES.map(function (a) {
      var m = modOf(fields, a[0]), p = good.indexOf(a[0]) >= 0;
      return { key: a[0], label: a[1], short: a[2], proficient: p, bonus: m == null ? null : m + (p ? proficiency(fields) : 0) };
    });
  }

  // Skills: picked in Chronicle (a list of names), or trained in Foundry (its
  // own skills, by id). A hero has a skill when either says so.
  function foundrySkills(fields) {
    var v = fields.foundry_skills_json, o = v;
    if (typeof v === 'string') { try { o = JSON.parse(v); } catch (e) { o = null; } }
    return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  }
  function skillsOf(fields) {
    var picked = byName(listOf(fields.skills_json)), expert = byName(listOf(fields.expertise_json)), fv = foundrySkills(fields);
    var pb = proficiency(fields);
    return SKILLS.map(function (s) {
      var f = fv[s[2]], rank = Math.max(picked[key(s[0])] ? 1 : 0, expert[key(s[0])] ? 2 : 0, Number(f && f.value) || 0);
      var m = modOf(fields, s[1]);
      return { name: s[0], ability: s[1], rank: rank, inFoundry: Number(f && f.value) || 0, bonus: m == null ? null : m + Math.floor(pb * rank) };
    });
  }

  // ── What a line on the sheet says ──────────────────────────────────

  var DICE = '\\d+d\\d+(?:\\s*[+\u2212-]\\s*\\d+)?';
  function tidyDice(d) { return d.replace(/\s+/g, '').replace('-', MINUS); }

  // The dice a cantrip rolls at this level, from its own "Cantrip Upgrade" line.
  function cantripDice(text, dice, level) {
    var up = /Cantrip Upgrade\.\*\*([^\n]*)/.exec(text);
    if (!up || level < 5) return dice;
    var at = [5, 11, 17].filter(function (n) { return level >= n; }).pop();
    var m = new RegExp('\\b' + at + '\\s*\\((\\d+d\\d+)\\)').exec(up[1]);
    return m ? m[1] : dice;
  }

  // What a spell does in figures, read from its own words before any upgrade
  // paragraph: the roll to hit or the save, and the first damage it names.
  function spellFigures(e, cast, level) {
    var full = String(e.description || ''), text = full.split(/\*\*(?:Using a Higher-Level|Cantrip Upgrade)/)[0], out = [];
    if (/spell attack/i.test(text)) { if (cast) out.push(signed(cast.attack)); }
    else {
      // Only a save someone must make: Haste's better saves are no save to beat.
      var save = /\b(?:makes?|making|succeeds? on|succeeding on|repeats?) an? (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throw/.exec(text);
      if (save) out.push(abilityShort(abilityKey(save[1])) + (cast ? ' ' + cast.dc : ' save'));
    }
    var dmg = new RegExp('(' + DICE + ') (Acid|Bludgeoning|Cold|Fire|Force|Lightning|Necrotic|Piercing|Poison|Psychic|Radiant|Slashing|Thunder) damage').exec(text);
    // Damage to the caster (a teleport gone wrong) is no figure of the spell's.
    var line = dmg ? text.slice(text.lastIndexOf('.', dmg.index) + 1, dmg.index + dmg[0].length + 8) : '';
    if (dmg && (out.length || !/\byou\b[^.]*\btakes?\b|teleporting creature|damage to you/i.test(line))) out.push((Number(props(e).level) ? tidyDice(dmg[1]) : cantripDice(full, tidyDice(dmg[1]), level)) + ' ' + dmg[2].toLowerCase());
    else {
      var heal = new RegExp('regains?[^.]*?Hit Points equal to (\\d+d\\d+)( plus your spellcasting ability modifier)?').exec(text);
      if (heal) out.push(heal[1] + (heal[2] && cast && cast.mod ? (cast.mod > 0 ? '+' : MINUS) + Math.abs(cast.mod) : '') + ' healed');
      var ac = /\+(\d+) bonus to AC/.exec(text);
      if (ac && !out.length) out.push('+' + ac[1] + ' AC');
    }
    return out.join(' \u00b7 ');
  }
  function feet(s) { return String(s || '').replace(/\bfeet\b|\bfoot\b/g, 'ft'); }
  function firstSentence(s) {
    var m = /^[\s\S]*?[.!?](?=\s|$)/.exec(String(s || '').replace(/\*\*[^*]+\*\*\s*/, '').trim());
    return m ? m[0] : '';
  }
  function spellWhen(e) {
    var t = lower(props(e).casting_time);
    return /^bonus action/.test(t) ? 'bonus' : /^reaction/.test(t) ? 'reaction' : /^action/.test(t) ? 'action' : '';
  }
  function spellSub(e) {
    var p = props(e), text = String(e.description || ''), bits = [];
    if (Number(p.level) === 0) bits.push('Cantrip');
    if (p.range) bits.push(feet(p.range));
    var area = /(\d+)-foot(?:-radius|-long|-wide)?,? (?:\d+-foot-(?:high|wide|tall) )?(Sphere|Cone|Cube|Line|Emanation|Cylinder)/.exec(text);
    if (area) bits.push(area[1] + ' ft ' + area[2].toLowerCase());
    if (/half as much damage/.test(text)) bits.push('half on a save');
    if (lower(p.concentration) === 'yes' || p.concentration === true || /^concentration/i.test(p.duration || '')) bits.push('concentration');
    return bits.join(' \u00b7 ');
  }

  // Whether a class is trained with a weapon, from its own words: "Simple
  // weapons and Martial weapons that have the Finesse or Light property".
  function trained(text, kind, properties) {
    var t = String(text || '');
    if (/Simple/.test(kind)) return /Simple/.test(t);
    if (!/Martial/.test(kind) || !/Martial/.test(t)) return false;
    var only = /Martial weapons that have the ([^.]*?) propert/.exec(t);
    return !only || only[1].split(/,| or | and /).some(function (w) { return w.trim() && new RegExp('\\b' + w.trim() + '\\b').test(properties); });
  }
  // A renamed weapon is known by its base, which Foundry writes with no
  // spaces ("lightcrossbow").
  function weaponEntry(w, refs) {
    function tight(s) { return key(s).replace(/[\s-]/g, ''); }
    var named = refs.equipment[key(w.name)], base = tight(w.base || '');
    if (named || !base) return named;
    return refs.equipment[Object.keys(refs.equipment).filter(function (k) { return tight(k) === base; })[0]];
  }
  function weaponLine(w, fields, refs) {
    var e = weaponEntry(w, refs), p = props(e);
    if (!p.damage) return { name: w.name, figures: '', sub: 'Weapon', text: (e && e.description) || w.description || '' };
    var str = modOf(fields, 'str'), dex = modOf(fields, 'dex'), list = String(p.weapon_properties || ''), kind = String(p.kind || '');
    var ranged = /Ranged/.test(kind), monk = classRow(refs, fields).martial_arts;
    var monkWeapon = monk && !ranged && (/Simple/.test(kind) || /\bLight\b/.test(list));
    var mod = ranged ? dex : str;
    if ((/Finesse/.test(list) || monkWeapon) && str != null && dex != null) mod = Math.max(str, dex);
    var plus = Number(w.bonus) || 0, cls = refs.classes[key(fields['class'])];
    var bits = String(p.damage).split(' '), dice = bits[0], type = bits.slice(1).join(' ').toLowerCase();
    if (monkWeapon) dice = biggerDie(dice, String(monk));
    var figures = mod == null ? dice + ' ' + type
      : signed(mod + plus + (trained(props(cls).weapon_proficiencies, kind, list) ? proficiency(fields) : 0)) + ' \u00b7 ' + dice + (mod + plus ? signed(mod + plus) : '') + ' ' + type;
    var range = /Range (\d+\/\d+)/.exec(list);
    var sub = ranged ? 'Ranged ' + (range ? range[1] : '') : 'Melee' + (/Thrown/.test(list) && range ? ' or thrown ' + range[1] : /Reach/.test(list) ? ', 10 ft' : '');
    var both = /Versatile \((\d+d\d+)\)/.exec(list);
    if (both) sub += ' \u00b7 ' + both[1] + ' with two hands';
    return { name: w.name, figures: figures, sub: sub, text: [list && list + '.', p.mastery && 'Mastery: ' + p.mastery + '.'].filter(Boolean).join(' ') };
  }
  function biggerDie(a, b) {
    function top(d) { var m = /(\d+)d(\d+)/i.exec(d); return m ? m[1] * m[2] : Number(d) || 0; }
    return top(b) > top(a) ? lower(b) : a;
  }
  // Everyone can strike with a fist: 1 plus Strength, or a monk's own die.
  function unarmed(fields, refs) {
    var str = modOf(fields, 'str'), dex = modOf(fields, 'dex'), die = classRow(refs, fields).martial_arts, mod = die && dex != null ? Math.max(str || 0, dex) : str;
    if (mod == null) return null;
    return { name: 'Unarmed Strike', sub: 'Melee', text: 'You can also use it to grapple or shove a creature.',
      figures: signed(mod + proficiency(fields)) + ' \u00b7 ' + (die ? lower(die) + (mod ? signed(mod) : '') : Math.max(0, 1 + mod)) + ' bludgeoning' };
  }

  // Which part of a turn a feature uses, by the first words that say so. "The
  // Bonus Action you take to Rage" names another feature's action, so only
  // "as a", "use a" and "take a Reaction" count.
  function featureWhen(text) {
    var m = /\b(?:as|use) an? (Bonus Action|Reaction|Magic action)\b|\btake a (Reaction)\b/i.exec(String(text || ''));
    var w = m && lower(m[1] || m[2]);
    return !w ? '' : w === 'bonus action' ? 'bonus' : w === 'reaction' ? 'reaction' : 'action';
  }
  // The sentence that says so, which tells a reader more than the first one.
  function actionSentence(text) {
    var found = (String(text || '').replace(/\*\*[^*]+\*\*\s*/g, '').match(/[^.!?]+(?:[.!?](?!\s|$)[^.!?]*)*[.!?]*/g) || []).filter(featureWhen)[0];
    return (found && found.trim()) || firstSentence(text);
  }
  // How often a feature can be used, when the class table has a column for it.
  var USES = { 'rage': 'rages', 'second wind': 'second_wind', 'channel divinity': 'channel_divinity', 'wild shape': 'wild_shape' };
  function featureUses(name, fields, refs) {
    var n = Number(classRow(refs, fields)[USES[key(name)]]);
    return n > 0 ? n + (n === 1 ? ' use' : ' uses') : '';
  }

  // Every line of a hero's turn, by part of the turn.
  function turnOf(fields, refs) {
    var out = { action: [], bonus: [], reaction: [] }, cast = casting(fields, refs), lv = levelOf(fields);
    var spells = spellsOf(fields, refs);
    function spell(s) {
      var w = spellWhen(s.entry);
      if (!w || !s.ready) return;
      var sl = Number(props(s.entry).level) || 0, fig = spellFigures(s.entry, cast, lv), sub = spellSub(s.entry);
      out[w].push({ name: s.name, chip: sl ? ordinal(sl) + ' slot' : '', figures: fig, sub: fig ? sub : [sub, firstSentence(s.entry.summary || s.entry.description)].filter(Boolean).join(' \u00b7 '), text: s.entry.description || '' });
    }
    spells.filter(function (s) { return s.level === 0; }).forEach(spell);
    spells.filter(function (s) { return s.level > 0; }).forEach(spell);
    var weapons = listOf(fields.weapons_json).filter(function (w) { return w.equipped !== false; });
    weapons.forEach(function (w) { out.action.push(weaponLine(w, fields, refs)); });
    var fist = unarmed(fields, refs);
    if (fist && (!weapons.length || classRow(refs, fields).martial_arts)) out.action.push(fist);
    featuresOf(fields, refs).concat(speciesTraits(fields, refs)).forEach(function (f) {
      var w = featureWhen(f.description);
      if (w) out[w].push({ name: f.name, chip: featureUses(f.name, fields, refs), figures: '', sub: actionSentence(f.description), text: f.description });
    });
    return out;
  }

  // A hero's spells with the entry each names. One from Foundry says whether
  // it is prepared; one picked here is on the list because it is.
  function spellsOf(fields, refs) {
    return listOf(fields.spells_json).map(function (s) {
      var e = refs.spells[key(s.name)] || { name: s.name, description: s.description || '', properties: { level: Number(s.level) || 0, casting_time: '' } };
      var level = Number(props(e).level) || 0, p = s.prepared;
      return { name: s.name, entry: e, level: level, ready: level === 0 || p == null || p === true || Number(p) > 0 };
    }).sort(function (a, b) { return a.level - b.level || (a.name < b.name ? -1 : 1); });
  }

  // ── Markup ─────────────────────────────────────────────────────────

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  // A description: paragraphs, with the book's bold and italic marks.
  function prose(text) {
    return String(text || '').split(/\n{2,}/).filter(function (p) { return p.trim(); }).map(function (p) {
      return '<p>' + esc(p.trim()).replace(/\{@\w+ ([^}|]+)(?:\|([^}]+))?\}/g, function (_, a, b) { return b || a; })
        .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*\n]+)\*/g, '<i>$1</i>').replace(/\n/g, '<br>') + '</p>';
    }).join('');
  }
  function fold(cls, head, body) {
    if (!body) return '<div class="dh-ab ' + cls + ' is-flat"><div class="dh-sum">' + head + '</div></div>';
    return '<details class="dh-ab ' + cls + '" data-sheet-fold><summary class="dh-sum">' + head + '</summary>' +
      '<div class="fold-body"><div class="fold-in" data-move="fold"><div class="dh-text">' + body + '</div></div></div></details>';
  }
  function lineHtml(l) {
    return fold('', '<b>' + esc(l.name) + (l.chip ? '<span class="dh-chip">' + esc(l.chip) + '</span>' : '') + '</b>' +
      (l.figures ? '<span class="dh-n">' + esc(l.figures) + '</span>' : '') + (l.sub ? '<span class="dh-m">' + esc(l.sub) + '</span>' : ''), prose(l.text));
  }

  // Who may change the numbers of a turn: the hero's player and the Directors.
  function mayPlay(d) { return !!(d.campaignId && d.entityId && (d.isOwner || d.isGm || d.canEdit)); }
  function mayPick(d) { return !!(d.campaignId && d.entityId && d.canEdit); }
  // Armor Class is Foundry's to work out on a linked hero, so it is only read there.
  function mayChange(d, what) { return mayPlay(d) && !(what === 'ac' && d.foundryLinked); }

  // A number that can change. Pressing it opens its controls under the band.
  function live(d, what, shown, label) {
    if (!mayChange(d, what)) return shown;
    return '<button type="button" class="dh-live" data-dh-open="' + esc(what) + '" aria-expanded="false" aria-label="' + esc(label + '. Press to change it') + '">' + shown + '</button>';
  }
  function hpOf(f) {
    var max = num(f, 'hp_max', null), cur = num(f, 'hp_current', max);
    return { max: max, cur: cur, temp: Math.max(0, num(f, 'hp_temp', 0)) };
  }
  function pips(left, max) {
    var out = '';
    for (var i = 0; i < max; i++) out += i < left ? '\u25cf' : '\u25cb';
    return out;
  }
  function slotText(s) { return (s.pact ? 'Pact' + (s.level ? ', ' + ordinal(s.level) : '') : ordinal(s.level)); }
  function slotHtml(d, s) {
    return '<span class="dh-slot">' + live(d, s.field, '<span>' + slotText(s) + '</span> <span class="dh-pips" data-v="' + s.field + '" aria-hidden="true">' + pips(s.left, s.max) + '</span>',
      slotText(s) + ' level slots, ' + s.left + ' of ' + s.max + ' left') + (mayPlay(d) ? '' : '<span class="dh-sr"> ' + s.left + ' of ' + s.max + ' left</span>') + '</span>';
  }

  function turnBand(d, refs) {
    var f = d.fields, hp = hpOf(f), pct = hp.max > 0 ? Math.max(0, Math.min(100, hp.cur / hp.max * 100)) : 0;
    var init = modOf(f, 'dex'), speed = String(f.speed == null ? '' : f.speed).trim() || String(props(refs.races[key(f.race)]).speed || '');
    var sp = /^(\d+)\s*(?:ft\.?|feet)?$/i.exec(speed), cast = casting(f, refs), slots = slotsOf(f, refs), ac = num(f, 'ac', null);
    var conds = conditionsOf(f);
    var cell = function (k, v) { return '<div><div class="dh-k">' + k + '</div><div class="dh-v">' + v + '</div></div>'; };
    var dash = '<span class="dh-none">\u2013</span>';
    return '<section class="dh-turn" aria-label="This turn">' +
      '<div class="dh-hp"><div class="dh-k">Hit points</div><div class="dh-v">' +
        live(d, 'hp', '<span data-v="hp">' + (hp.cur == null ? '\u2013' : hp.cur) + '</span>' + (hp.max ? ' <small>/ ' + hp.max + '</small>' : ''), 'Hit points, ' + (hp.cur == null ? 'not set' : hp.cur + ' of ' + hp.max)) +
        '<small class="dh-temp" data-dh-temp' + (hp.temp ? '' : ' hidden') + '>+' + hp.temp + ' temporary</small></div>' +
        '<div class="dh-bar" aria-hidden="true"><i data-dh-bar style="transform:scaleX(' + pct / 100 + ')"></i></div></div>' +
      cell('Armor Class', live(d, 'ac', '<span data-v="ac">' + (ac == null ? '\u2013' : ac) + '</span>', 'Armor Class, ' + (ac == null ? 'not set' : ac))) +
      cell('Speed', sp ? sp[1] + ' <small>ft</small>' : speed ? esc(speed) : dash) +
      cell('Initiative', init == null ? dash : signed(init)) +
      (slots.length || cast ? '<div class="dh-wide">' + (slots.length ? '<span class="dh-k">Spell slots</span>' + slots.map(function (s) { return slotHtml(d, s); }).join('') : '') +
        (cast ? '<span>Save DC ' + cast.dc + ' \u00b7 attack ' + signed(cast.attack) + '</span>' : '') + '</div>' : '') +
      (conds.length ? '<div class="dh-wide"><span class="dh-k">Conditions</span>' + conds.map(function (c) { return '<span class="dh-cond">' + esc(c) + '</span>'; }).join('') + '</div>' : '') +
      '<div class="dh-wide dh-controls" data-dh-controls hidden></div></section>';
  }
  function conditionsOf(f) {
    var v = f.conditions_json, a = v;
    if (typeof v === 'string') { try { a = JSON.parse(v || '[]'); } catch (e) { a = []; } }
    return (Array.isArray(a) ? a : []).map(function (c) { return String((c && c.name) || c || ''); }).filter(Boolean)
      .map(function (c) { return c.charAt(0).toUpperCase() + c.slice(1); });
  }

  function sixHtml(f) {
    return '<section class="dh-six" aria-label="Ability scores">' + ABILITIES.map(function (a) {
      var s = numOf(f[a[0]]), m = modOf(f, a[0]);
      return '<div><span class="dh-k" aria-label="' + a[1] + '">' + a[2] + '</span><b>' + (m == null ? '\u2013' : m === 0 ? '0' : signed(m)) + '</b><small>' + (s == null ? '' : s) + '</small></div>';
    }).join('') + '</section>';
  }

  function identity(d) {
    var f = d.fields, cls = String(f['class'] || '').trim(), sub = String(f.subclass || '').trim();
    var who = [String(f.race || '').trim(), cls ? cls + ' ' + levelOf(f) : 'Level ' + levelOf(f)].filter(Boolean).join(' ');
    var line = [who, sub, String(f.background || '').trim()].filter(Boolean).join(' \u00b7 ');
    return '<header class="dh-head"><div class="paper-kind">Hero \u00b7 D&amp;D</div><div class="dh-id">' + esc(line) + '</div></header>';
  }

  function listHtml(title, lines, note) {
    if (!lines.length) return '';
    return '<section class="dh-list"><div class="dh-h"><h3 class="paper-kind">' + title + '</h3>' + (note ? '<span>' + note + '</span>' : '') + '</div>' + lines.map(lineHtml).join('') + '</section>';
  }

  function moneyText(f) {
    var have = COINS.filter(function (c) { return num(f, c[0], 0) > 0; });
    return have.length ? have.slice(0, 2).map(function (c) { return num(f, c[0], 0) + ' ' + c[0]; }).join(', ') : 'none';
  }
  // The foot of the sheet: one quiet line, each word opening its panel.
  function restHtml(d, refs) {
    var f = d.fields, good = savesOf(f, refs).filter(function (s) { return s.proficient && s.bonus != null; });
    var sp = spellsOf(f, refs), ready = sp.filter(function (s) { return s.level > 0 && s.ready; }).length;
    var word = function (id, k, v) { return '<button type="button" class="dh-word" data-sheet-open="' + id + '" aria-expanded="false"><b>' + k + '</b> ' + esc(v) + '</button>'; };
    return '<footer class="dh-rest">' +
      word('saves', 'Saves', good.length ? good.map(function (s) { return s.short + ' ' + signed(s.bonus); }).join(', ') : 'all six') +
      word('skills', 'Skills', skillsOf(f).filter(function (s) { return s.rank >= 1; }).length) +
      (sp.length || casting(f, refs) ? word('spells', 'Spells', ready + ' prepared') : '') +
      word('weapons', 'Weapons', listOf(f.weapons_json).length) +
      word('features', 'Features', featuresOf(f, refs).length + speciesTraits(f, refs).length) +
      word('money', 'Money', moneyText(f)) + '</footer>';
  }

  // ── Panels ─────────────────────────────────────────────────────────

  function row(mark, name, note, value) {
    return '<li class="dh-row"><span class="dh-dot' + (mark ? ' is-on' : '') + '" aria-hidden="true">' + (mark >= 2 ? '\u25c6' : mark ? '\u25cf' : '\u25cb') + '</span><span>' + esc(name) +
      (note ? ' <small>' + esc(note) + '</small>' : '') + '</span><b>' + esc(value) + '</b></li>';
  }
  function savesPanel(d, refs) {
    return '<ul class="dh-rows">' + savesOf(d.fields, refs).map(function (s) {
      return row(s.proficient ? 1 : 0, s.label, s.proficient ? 'trained' : '', s.bonus == null ? '\u2013' : signed(s.bonus));
    }).join('') + '</ul>';
  }
  function rankWord(r) { return r >= 2 ? 'expertise' : r >= 1 ? 'trained' : r > 0 ? 'half' : ''; }
  function skillsPanel(d) {
    var list = skillsOf(d.fields), seen = list.filter(function (s) { return s.name === 'Perception'; })[0];
    return (seen.bonus == null ? '' : '<p class="dh-note">Passive Perception ' + (10 + seen.bonus) + '</p>') +
      '<ul class="dh-rows">' + list.map(function (s) {
        return row(s.rank, s.name, [abilityShort(s.ability), rankWord(s.rank)].filter(Boolean).join(', '), s.bonus == null ? '\u2013' : signed(s.bonus));
      }).join('') + '</ul>' + (mayPick(d) ? pickBtn('skills', 'Change skills') : '');
  }
  function pickBtn(kind, label) { return '<p><button type="button" class="dh-link" data-dh-pick="' + kind + '">' + label + '</button></p>'; }
  function spellCounts(d, refs) {
    var r = classRow(refs, d.fields), sp = spellsOf(d.fields, refs), out = [];
    var n = function (test) { return sp.filter(test).length; };
    if (r.cantrips) out.push(n(function (s) { return s.level === 0; }) + ' of ' + r.cantrips + ' cantrips');
    if (r.prepared_spells) out.push(n(function (s) { return s.level > 0 && s.ready; }) + ' of ' + r.prepared_spells + ' prepared');
    return out.join(' \u00b7 ');
  }
  function spellsPanel(d, refs) {
    var cast = casting(d.fields, refs), by = {}, lv = levelOf(d.fields), counts = spellCounts(d, refs);
    spellsOf(d.fields, refs).forEach(function (s) { (by[s.level] = by[s.level] || []).push(s); });
    return (counts ? '<p class="dh-note">' + esc(counts) + '</p>' : '') + (mayPick(d) ? pickBtn('spells', 'Choose spells') : '') +
      (Object.keys(by).sort(function (a, b) { return a - b; }).map(function (n) {
        return listHtml(Number(n) ? ordinal(Number(n)) + ' level' : 'Cantrips', by[n].map(function (s) {
          var p = props(s.entry);
          return { name: s.name, chip: s.ready ? '' : 'not prepared', figures: spellFigures(s.entry, cast, lv),
            sub: [p.casting_time && String(p.casting_time).split(',')[0], spellSub(s.entry).replace(/^Cantrip \u00b7 /, '')].filter(Boolean).join(' \u00b7 '),
            text: s.entry.description };
        }));
      }).join('') || '<p class="dh-note">No spells chosen yet.</p>');
  }
  function weaponsPanel(d, refs) {
    var w = listOf(d.fields.weapons_json);
    return (w.length ? w.map(function (x) { return lineHtml(weaponLine(x, d.fields, refs)); }).join('') : '<p class="dh-note">No weapons yet.</p>') +
      (mayPick(d) ? pickBtn('weapons', 'Choose weapons') : '');
  }
  function featuresPanel(d, refs) {
    var line = function (f) { return { name: f.name, chip: f.level ? 'level ' + f.level : '', figures: featureUses(f.name, d.fields, refs), sub: '', text: f.description }; };
    return (listHtml(esc(String(d.fields['class'] || 'Features')), featuresOf(d.fields, refs).map(line)) +
      listHtml(esc(String(d.fields.race || 'Species')), speciesTraits(d.fields, refs).map(line))) || '<p class="dh-note">No features yet.</p>';
  }
  function moneyPanel(d) {
    return '<ul class="dh-rows">' + COINS.map(function (c) { return '<li class="dh-row"><span></span><span>' + c[1] + '</span><b>' + num(d.fields, c[0], 0) + ' ' + c[0] + '</b></li>'; }).join('') + '</ul>';
  }
  var PANELS = [['saves', 'Saves', savesPanel], ['skills', 'Skills', skillsPanel], ['spells', 'Spells', spellsPanel],
    ['weapons', 'Weapons', weaponsPanel], ['features', 'Features', featuresPanel], ['money', 'Money', moneyPanel]];
  function panelHtml(id, d, refs) {
    for (var i = 0; i < PANELS.length; i++) if (PANELS[i][0] === id) return PANELS[i][2](d, refs);
    return '';
  }

  function sheetHtml(d, refs) {
    var t = turnOf(d.fields, refs);
    var lists = listHtml('Action', t.action, 'to hit \u00b7 damage') + listHtml('Bonus action', t.bonus) + listHtml('Reaction', t.reaction);
    return '<div class="dh-root" data-sheet><div class="dh-folio" data-sheet-folio><div class="paper-stack"><article class="paper dh-sheet" aria-label="' + esc(d.name + "'s sheet") + '">' +
      identity(d) + turnBand(d, refs) + sixHtml(d.fields) + (lists || '<p class="dh-note">Nothing to do in a turn yet. Set the ability scores, a class and a weapon.</p>') + restHtml(d, refs) +
      '<p class="dh-say" role="status" aria-live="polite" data-dh-say></p></article></div></div>' +
      PANELS.map(function (p) { return '<template data-sheet-panel="' + p[0] + '" data-title="' + p[1] + '" data-kind="Hero" data-size="tall"><div data-dh-panel="' + p[0] + '">' + panelHtml(p[0], d, refs) + '</div></template>'; }).join('') + '</div>';
  }

  // ── Changing things ────────────────────────────────────────────────

  // Damage takes temporary hit points first; healing stops at the maximum.
  function hurt(hp, n) {
    var soak = Math.min(hp.temp, n);
    return { hp_temp: hp.temp - soak, hp_current: Math.max(0, hp.cur - (n - soak)) };
  }
  function heal(hp, n) { return { hp_current: hp.max ? Math.min(hp.max, hp.cur + n) : hp.cur + n }; }

  function save(d, patch) {
    var C = window.Chronicle, body = {};
    Object.keys(patch).forEach(function (k) { body[k] = patch[k]; });
    // One at a time and in order, so the last change is the one that stays.
    d.queue = (d.queue || Promise.resolve()).catch(function () {}).then(function () {
      return C.apiFetch('/campaigns/' + encodeURIComponent(d.campaignId) + '/entities/' + encodeURIComponent(d.entityId) + '/fields', { method: 'PUT', body: { fields_patch: body } });
    }).then(function (r) { if (!r.ok) throw new Error('save ' + r.status); });
    return d.queue;
  }

  // What can be picked for a hero, and which it holds.
  function choices(kind, d, refs) {
    var f = d.fields;
    if (kind === 'skills') return skillsOf(f).map(function (s) { return { name: s.name, group: '', note: abilityShort(s.ability), rank: s.rank, fixed: s.inFoundry >= s.rank && s.rank > 0 }; });
    if (kind === 'weapons') {
      return Object.keys(refs.equipment).map(function (k) { return refs.equipment[k]; }).filter(function (e) { return props(e).damage && /Weapon/.test(props(e).kind || ''); })
        .map(function (e) { return { name: e.name, group: String(props(e).kind).replace(/ Weapon$/, ''), note: props(e).damage }; });
    }
    var cls = key(f['class']), top = topSpellLevel(f, refs);
    return Object.keys(refs.spells).map(function (k) { return refs.spells[k]; }).filter(function (e) {
      var on = String(props(e).classes || '').split(',').map(key);
      return (Number(props(e).level) || 0) <= top && (!cls || on.indexOf(cls) >= 0);
    }).sort(function (a, b) { return props(a).level - props(b).level || (a.name < b.name ? -1 : 1); }).map(function (e) {
      return { name: e.name, group: Number(props(e).level) ? ordinal(Number(props(e).level)) + ' level' : 'Cantrips', note: props(e).school, summary: firstSentence(e.summary || e.description) };
    });
  }
  // The stored list after a pick or its undoing. What the list does not offer
  // (a homemade spell, one from a feat) stays on it, and an object Foundry sent
  // is kept whole.
  function toggled(list, name) {
    var has = list.some(function (x) { return key(x.name) === key(name); });
    return has ? list.filter(function (x) { return key(x.name) !== key(name); }) : list.concat([{ name: name }]);
  }
  function stored(list) {
    return JSON.stringify(list.map(function (x) { return Object.keys(x).length === 1 ? x.name : x; }));
  }
  function pickerHtml(kind, d, refs) {
    var held = byName(listOf(d.fields[kind + '_json'])), group = null;
    var rows = choices(kind, d, refs).map(function (c) {
      var head = c.group !== group && c.group ? '<li class="dh-gh paper-kind" data-dh-group="' + esc(c.group) + '">' + esc(c.group) + '</li>' : '';
      group = c.group;
      if (kind === 'skills') {
        return '<li class="dh-opt" data-dh-name="' + esc(key(c.name)) + '"><span>' + esc(c.name) + ' <small>' + esc(c.note) + '</small></span><span class="dh-ranks" role="group" aria-label="' + esc(c.name) + '">' +
          ['None', 'Trained', 'Expertise'].map(function (w, i) {
            return '<button type="button" data-dh-skill="' + esc(c.name) + '" data-rank="' + i + '" aria-pressed="' + (Math.floor(c.rank) === i) + '"' + (c.fixed ? ' disabled' : '') + '>' + w + '</button>';
          }).join('') + '</span></li>';
      }
      return head + '<li class="dh-opt" data-dh-in="' + esc(c.group) + '" data-dh-name="' + esc(key(c.name)) + '"><label><input type="checkbox" data-dh-toggle="' + kind + '" value="' + esc(c.name) + '"' + (held[key(c.name)] ? ' checked' : '') + '>' +
        '<span><b>' + esc(c.name) + '</b> <small>' + esc(c.note) + '</small>' + (c.summary ? '<small class="dh-sumry">' + esc(c.summary) + '</small>' : '') + '</span></label></li>';
    }).join('');
    var noneYet = kind === 'spells' && !rows ? '<p class="dh-note">This hero’s class has no spells at this level.</p>' : '';
    return '<div class="dh-pick"><p class="dh-pickbar"><button type="button" class="dh-link" data-dh-pickdone="' + kind + '">Done</button>' +
      (kind === 'spells' ? '<span class="dh-note" data-dh-count aria-live="polite">' + esc(spellCounts(d, refs)) + '</span>' : '') + '</p>' +
      (kind === 'skills' ? '' : '<input type="search" class="dh-find" data-dh-find placeholder="Find ' + (kind === 'spells' ? 'a spell' : 'a weapon') + '" aria-label="Find by name">') +
      '<ul class="dh-opts">' + rows + '</ul>' + noneYet + '</div>';
  }

  // The controls that open under the band for one number.
  function controlsHtml(what, d, refs) {
    var f = d.fields, box = function (label, v) {
      return '<span class="dh-step"><button type="button" data-dh-by="-1" aria-label="One less">' + MINUS + '</button><input type="text" inputmode="numeric" autocomplete="off" data-dh-set value="' + v + '" aria-label="' + esc(label) + '"><button type="button" data-dh-by="1" aria-label="One more">+</button></span>';
    };
    var done = '<button type="button" class="dh-link" data-dh-shut>Close</button>';
    if (what === 'hp') {
      var hp = hpOf(f);
      return '<span class="dh-k">Hit points</span>' + box('Hit points', hp.cur == null ? 0 : hp.cur) +
        '<span class="dh-amt"><input type="text" inputmode="numeric" autocomplete="off" data-dh-amt placeholder="0" aria-label="Damage or healing"><button type="button" data-dh-hit="hurt">Damage</button><button type="button" data-dh-hit="heal">Heal</button><button type="button" data-dh-hit="temp">Temporary</button></span>' + done;
    }
    if (what === 'ac') return '<span class="dh-k">Armor Class</span>' + box('Armor Class', num(f, 'ac', 10)) + done;
    var s = slotsOf(f, refs).filter(function (x) { return x.field === what; })[0];
    return s ? '<span class="dh-k">' + slotText(s) + ' slots left</span>' + box('Slots left', s.left) + '<button type="button" class="dh-link" data-dh-full="' + s.max + '">All back</button>' + done : '';
  }
  function whole(v) { var m = /^\s*\d{1,4}\s*$/.exec(String(v)); return m ? Number(v) : null; }

  // ── The page ───────────────────────────────────────────────────────

  var FILES = { classes: 'classes.json', features: 'class-features.json', feats: 'feats.json', races: 'races.json', spells: 'spells.json', equipment: 'equipment.json' };
  var loads = {};
  function json(url, none) {
    return window.Chronicle.apiFetch(url).then(function (r) { return r.ok ? r.json() : none; }).catch(function () { return none; });
  }
  function loadRefs(campaignId) {
    if (loads[campaignId]) return loads[campaignId];
    var base = '/campaigns/' + encodeURIComponent(campaignId), names = Object.keys(FILES);
    // Chronicle's answer already holds the campaign's own classes and species,
    // which come first: one may share its name with a printed entry.
    loads[campaignId] = Promise.all(names.map(function (n) {
      return json(base + '/systems/' + SYSTEM_ID + '/data/' + FILES[n], []).then(function (got) {
        var list = Array.isArray(got) ? got : [], own = function (e) { return !!(e && e.origin); };
        return list.filter(own).concat(list.filter(function (e) { return !own(e); }));
      });
    })).then(function (lists) { return refsFrom(names, lists); });
    return loads[campaignId];
  }
  function refsFrom(names, lists) {
    var refs = {};
    names.forEach(function (n, i) { refs[n] = n === 'features' || n === 'feats' ? lists[i] : byName(lists[i]); });
    return refs;
  }

  function flag(v) { return v === true || v === 'true' || v === '1'; }
  function heroFrom(entity, ds, ids) {
    return { name: (entity && entity.name) || 'Hero', fields: Object.assign({}, (entity && entity.fields_data) || {}), campaignId: ids.campaignId, entityId: ids.entityId,
      isGm: flag(ds.isGm), isOwner: flag(ds.isOwner), canEdit: flag(ds.canEditIdentity), foundryLinked: flag(ds.foundryLinked) };
  }

  function mount(el, d, refs) {
    injectStyles();
    var st = el._dh, openFolds = openNames(el);
    st.hero = d;
    st.refs = refs;
    el.innerHTML = sheetHtml(d, refs);
    [].forEach.call(el.querySelectorAll('.dh-sheet details'), function (n) {
      if (openFolds[n.querySelector('b').textContent]) { n.open = true; n.classList.add('is-in'); }
    });
    var sm = window.Chronicle.sheetMotion, root = el.querySelector('[data-sheet]');
    if (sm) { if (sm.rescan) sm.rescan(); sm.mount(root); }
    root.addEventListener('sheet:panel-ready', function (e) { st.panel = e.detail && e.detail.body; });
    root.addEventListener('sheet:close', function () { st.panel = null; if (st.late) { st.late = false; redraw(el); } });
  }
  function openNames(el) {
    var out = {};
    [].forEach.call(el.querySelectorAll('.dh-sheet details[open]'), function (n) { out[n.querySelector('b').textContent] = true; });
    return out;
  }
  // The sheet waits for an open panel or open controls: drawing it again
  // would take them away from the reader.
  function redraw(el) {
    var st = el._dh;
    if (!st || !st.hero) return;
    if (st.panel || st.open) { st.late = true; return; }
    mount(el, st.hero, st.refs);
  }

  function say(el, text) { var n = el.querySelector('[data-dh-say]'); if (n) n.textContent = text; }
  // Shows a change at once and saves it. A change Chronicle refuses is taken
  // back, unless a later one has replaced it.
  function change(el, patch, after) {
    var st = el._dh, d = st.hero, before = {};
    Object.keys(patch).forEach(function (k) { before[k] = d.fields[k]; d.fields[k] = patch[k]; });
    say(el, '');
    paint(el);
    if (after) after();
    return save(d, patch).catch(function () {
      Object.keys(patch).forEach(function (k) { if (d.fields[k] === patch[k]) d.fields[k] = before[k]; });
      paint(el);
      if (after) after();
      say(el, 'That change was not saved. Try it again.');
    });
  }
  function paint(el) {
    var st = el._dh, d = st.hero, f = d.fields, hp = hpOf(f), sm = window.Chronicle.sheetMotion;
    var texts = { hp: hp.cur == null ? '\u2013' : String(hp.cur), ac: f.ac == null ? '\u2013' : String(f.ac) };
    slotsOf(f, st.refs).forEach(function (s) { texts[s.field] = pips(s.left, s.max); });
    [].forEach.call(el.querySelectorAll('[data-v]'), function (n) {
      var now = texts[n.getAttribute('data-v')], was = n.textContent;
      if (now == null || now === was) return;
      n.textContent = now;
      if (sm && sm.land) sm.land(n, was);
    });
    var bar = el.querySelector('[data-dh-bar]'), temp = el.querySelector('[data-dh-temp]');
    if (bar) bar.style.transform = 'scaleX(' + (hp.max > 0 ? Math.max(0, Math.min(1, hp.cur / hp.max)) : 0) + ')';
    if (temp) { temp.hidden = !hp.temp; temp.textContent = '+' + hp.temp + ' temporary'; }
    var set = el.querySelector('[data-dh-set]');
    if (set && set !== document.activeElement && st.open) set.value = valueOf(st);
  }
  function valueOf(st) {
    if (st.open === 'hp') return hpOf(st.hero.fields).cur || 0;
    if (st.open === 'ac') return num(st.hero.fields, 'ac', 10);
    var s = slotsOf(st.hero.fields, st.refs).filter(function (x) { return x.field === st.open; })[0];
    return s ? s.left : 0;
  }
  function limitOf(st) {
    if (st.open === 'hp') return hpOf(st.hero.fields).max || 999;
    if (st.open === 'ac') return 40;
    var s = slotsOf(st.hero.fields, st.refs).filter(function (x) { return x.field === st.open; })[0];
    return s ? s.max : 0;
  }
  function openControls(el, what, btn) {
    var st = el._dh, box = el.querySelector('[data-dh-controls]'), same = st.open === what;
    [].forEach.call(el.querySelectorAll('[data-dh-open]'), function (b) { b.setAttribute('aria-expanded', 'false'); });
    // The slots' own most is kept while the controls are open, so spending
    // the last one does not make the level disappear.
    st.open = same ? '' : what;
    st.btn = same ? null : btn;
    box.innerHTML = same ? '' : controlsHtml(what, st.hero, st.refs);
    box.hidden = same;
    if (same) { btn.focus(); if (st.late) { st.late = false; redraw(el); } return; }
    btn.setAttribute('aria-expanded', 'true');
    var amt = box.querySelector('[data-dh-amt]') || box.querySelector('[data-dh-set]');
    if (amt && window.matchMedia && window.matchMedia('(hover: hover)').matches) amt.focus();
  }
  function setNumber(el, n) {
    var st = el._dh, patch = {};
    n = Math.max(0, Math.min(limitOf(st), n));
    patch[st.open === 'hp' ? 'hp_current' : st.open] = n;
    change(el, patch);
  }

  function onClick(el, e) {
    var st = el._dh, t = e.target.closest ? e.target.closest('button') : null;
    if (!t || !st || !st.hero) return;
    var a = function (n) { return t.getAttribute(n); }, d = st.hero;
    if (a('data-dh-open')) return openControls(el, a('data-dh-open'), t);
    if (t.hasAttribute('data-dh-shut')) return openControls(el, st.open, st.btn);
    if (a('data-dh-by')) return setNumber(el, Number(valueOf(st)) + Number(a('data-dh-by')));
    if (a('data-dh-full')) return setNumber(el, Number(a('data-dh-full')));
    if (a('data-dh-hit')) {
      var amt = el.querySelector('[data-dh-amt]'), n = whole(amt.value), hp = hpOf(d.fields);
      if (n == null) { amt.focus(); say(el, 'Type how much first.'); return; }
      if (hp.cur == null) hp.cur = 0;
      change(el, a('data-dh-hit') === 'hurt' ? hurt(hp, n) : a('data-dh-hit') === 'heal' ? heal(hp, n) : { hp_temp: n });
      amt.value = '';
      return;
    }
    var box = t.closest('[data-dh-panel]');
    if (a('data-dh-pick')) {
      box.innerHTML = pickerHtml(a('data-dh-pick'), d, st.refs);
      var first = box.querySelector('[data-dh-find]') || box.querySelector('button');
      if (first) first.focus();
      return;
    }
    if (a('data-dh-pickdone')) {
      box.innerHTML = panelHtml(box.getAttribute('data-dh-panel'), d, st.refs);
      var back = box.querySelector('[data-dh-pick]');
      if (back) back.focus();
      return;
    }
    if (a('data-dh-skill')) {
      var name = a('data-dh-skill'), rank = Number(a('data-rank'));
      var without = function (k) { return listOf(d.fields[k]).filter(function (x) { return key(x.name) !== key(name); }); };
      st.late = true;
      change(el, { skills_json: stored(without('skills_json').concat(rank ? [{ name: name }] : [])), expertise_json: stored(without('expertise_json').concat(rank === 2 ? [{ name: name }] : [])) }, function () {
        var now = skillsOf(d.fields).filter(function (s) { return s.name === name; })[0];
        [].forEach.call(t.parentNode.children, function (b) { b.setAttribute('aria-pressed', String(Number(b.getAttribute('data-rank')) === Math.floor(now.rank))); });
      });
    }
  }
  function onChange(el, e) {
    var st = el._dh, t = e.target, kind = t.getAttribute && t.getAttribute('data-dh-toggle');
    if (!st || !st.hero) return;
    if (t.hasAttribute && t.hasAttribute('data-dh-set')) {
      var n = whole(t.value);
      if (n == null) { t.value = valueOf(st); return; }
      setNumber(el, n);
      t.value = valueOf(st);
      return;
    }
    if (!kind) return;
    var k = kind + '_json', patch = {};
    patch[k] = stored(toggled(listOf(st.hero.fields[k]), t.value));
    st.late = true;
    change(el, patch, function () {
      t.checked = listOf(st.hero.fields[k]).some(function (x) { return key(x.name) === key(t.value); });
      var c = t.closest('.dh-pick').querySelector('[data-dh-count]');
      if (c) c.textContent = spellCounts(st.hero, st.refs);
    });
  }
  function onInput(e) {
    if (!e.target.hasAttribute || !e.target.hasAttribute('data-dh-find')) return;
    var want = key(e.target.value), box = e.target.closest('.dh-pick'), shown = {};
    [].forEach.call(box.querySelectorAll('.dh-opt'), function (li) {
      li.hidden = li.getAttribute('data-dh-name').indexOf(want) < 0;
      if (!li.hidden) shown[li.getAttribute('data-dh-in')] = true;
    });
    [].forEach.call(box.querySelectorAll('[data-dh-group]'), function (h) { h.hidden = !shown[h.getAttribute('data-dh-group')]; });
  }
  function onKey(el, e) {
    var st = el._dh;
    if (e.key === 'Enter' && e.target.hasAttribute && e.target.hasAttribute('data-dh-amt')) { e.preventDefault(); el.querySelector('[data-dh-hit="hurt"]').click(); }
    if (e.key === 'Escape' && st && st.open && e.target.closest('[data-dh-controls]')) { e.preventDefault(); e.stopPropagation(); openControls(el, st.open, st.btn); }
  }

  var widget = {
    init: function (el, config) {
      var ds = el.dataset, ids = { campaignId: (config && config.campaignId) || ds.campaignId || '', entityId: (config && config.entityId) || ds.entityId || '' };
      if (!el._dh) {
        el._dh = {};
        el._dhOn = { click: onClick.bind(null, el), change: onChange.bind(null, el), input: onInput, keydown: onKey.bind(null, el) };
        Object.keys(el._dhOn).forEach(function (k) { el.addEventListener(k, el._dhOn[k]); });
      }
      var run = el._dh.run = {}, given = null;
      if (ds.fieldsData) { try { given = JSON.parse(ds.fieldsData); } catch (e) { given = null; } }
      // Read after any save still on its way, so the page never shows the older number.
      var saved = (el._dh.hero && el._dh.hero.queue) || Promise.resolve();
      var hero = given ? Promise.resolve(given) : saved.catch(function () {}).then(function () { return window.Chronicle.apiFetch('/api/v1/campaigns/' + encodeURIComponent(ids.campaignId) + '/entities/' + encodeURIComponent(ids.entityId)); })
        .then(function (r) { if (!r.ok) throw new Error('hero ' + r.status); return r.json(); });
      Promise.all([hero, loadRefs(ids.campaignId)]).then(function (got) {
        var st = el._dh;
        if (!st || st.run !== run) return;
        var d = heroFrom(got[0], ds, ids);
        if (st.hero) d.queue = st.hero.queue;
        // A reader in the middle of something keeps it: the newer page is
        // drawn once they put it away.
        if (st.hero && (st.panel || st.open)) { st.hero = d; paint(el); st.late = true; return; }
        mount(el, d, got[1]);
      }).catch(function () {
        if (el._dh && el._dh.run === run && !el._dh.hero) el.innerHTML = '<p class="dh-fail">This hero could not be loaded. Reload the page to try again.</p>';
      });
    },
    // A page refresh hands over the fresh mount; the sheet reads the hero again.
    update: function (el, fresh) {
      if (!fresh || !fresh.attributes) return;
      [].forEach.call(fresh.attributes, function (x) { if (x.name.indexOf('data-') === 0) el.setAttribute(x.name, x.value); });
      if (!fresh.hasAttribute('data-fields-data')) el.removeAttribute('data-fields-data');
      widget.init(el, {});
    },
    destroy: function (el) {
      Object.keys(el._dhOn || {}).forEach(function (k) { el.removeEventListener(k, el._dhOn[k]); });
      el._dh = el._dhOn = null;
      el.innerHTML = '';
    }
  };

  // ── Styles ─────────────────────────────────────────────────────────
  // Layout only. Colours, fonts and shapes are the sheet style's own tokens,
  // so all twelve styles fit it.
  function injectStyles() {
    if (document.getElementById('dnd-hero-sheet-styles')) return;
    var css = [
      '.dh-root { --dh-hair:color-mix(in srgb,var(--paper-edge) 60%,transparent); }',
      '.dh-folio { width:var(--sheet-width,920px);max-width:100%;margin-inline:auto; }',
      '.dh-sheet { container:dh / inline-size;padding:18px 20px 20px;font-size:calc(14.5px * var(--ts,1));line-height:1.45; }',
      '.dh-root :where(button) { font:inherit;color:inherit;background:none;border:0;padding:0;margin:0;text-align:left;cursor:pointer; }',
      '.dh-root :is(button,summary,input):focus-visible { outline:2px solid var(--paper-accent);outline-offset:2px;border-radius:4px; }',
      '.dh-root [hidden] { display:none !important; }',
      '.dh-sr { position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%); }',
      '.dh-id { margin-top:2px;color:var(--paper-ink-soft); }',
      '.dh-k { font:600 calc(10.5px * var(--ts,1))/1.4 var(--paper-ui-font);letter-spacing:.08em;text-transform:uppercase;color:var(--paper-mute,var(--paper-ink-soft));white-space:nowrap; }',
      '.dh-v { font-size:calc(22px * var(--ts,1));font-weight:700;line-height:1.15;color:var(--paper-ink);font-variant-numeric:tabular-nums; }',
      '.dh-v small { font-size:calc(13px * var(--ts,1));font-weight:500;color:var(--paper-ink-soft); }',
      '.dh-none { color:var(--paper-mute,var(--paper-ink-soft)); }',
      '.dh-temp { margin-left:8px; }',
      '.dh-turn { display:grid;grid-template-columns:1.5fr 1fr 1fr 1fr;gap:10px 16px;margin-top:14px;padding:12px 0;border-top:2px solid var(--paper-accent);border-bottom:1px solid var(--paper-edge); }',
      '.dh-bar { height:4px;margin-top:5px;border-radius:2px;overflow:hidden;background:var(--dh-hair); }',
      '.dh-bar i { display:block;height:100%;background:var(--color-success,#16a34a);transform-origin:0 50%;transition:transform var(--dur-slide,220ms) var(--ease-out,ease-out); }',
      '.dh-wide { grid-column:1/-1;display:flex;flex-wrap:wrap;align-items:center;gap:4px 18px;color:var(--paper-ink-soft);font-size:calc(13px * var(--ts,1)); }',
      '.dh-pips { letter-spacing:2px;color:var(--paper-accent); }',
      '.dh-cond { font-weight:600;color:var(--paper-ink); }',
      // The press area reaches past the number instead of moving it off its line.
      '.dh-root .dh-live { position:relative;min-height:0;min-width:0; }',
      '.dh-root .dh-live::after { content:"";position:absolute;inset:-9px -7px; }',
      '.dh-root .dh-live { text-decoration:underline dotted transparent;text-underline-offset:4px;text-decoration-thickness:1px; }',
      '@media (hover:hover) { .dh-root .dh-live:hover { text-decoration-color:currentColor; } }',
      '.dh-root .dh-live[aria-expanded="true"] { text-decoration-color:var(--paper-accent); }',
      '.dh-controls { padding-top:8px;gap:10px 14px; }',
      '.dh-step,.dh-amt { display:inline-flex;align-items:center;gap:6px; }',
      '.dh-controls input { width:58px;box-sizing:border-box;min-height:36px;padding:4px 8px;text-align:center;font:600 calc(15px * var(--ts,1)) var(--paper-ui-font);color:var(--paper-ink);background:transparent;border:1px solid var(--paper-edge);border-radius:6px; }',
      '.dh-controls :is(.dh-step,.dh-amt) button { min-width:36px;min-height:36px;padding:0 10px;text-align:center;font:600 calc(13px * var(--ts,1)) var(--paper-ui-font);color:var(--paper-ink);border:1px solid var(--paper-edge);border-radius:6px; }',
      '@media (hover:hover) { .dh-controls :is(.dh-step,.dh-amt) button:hover { border-color:var(--paper-accent); } }',
      '.dh-root .dh-link { min-height:36px;color:var(--paper-accent);font:600 calc(13px * var(--ts,1)) var(--paper-ui-font); }',
      '.dh-root .dh-link:hover { text-decoration:underline; }',
      '.dh-six { display:grid;grid-template-columns:repeat(6,1fr);margin-top:14px;padding-bottom:12px;border-bottom:1px solid var(--paper-edge); }',
      '.dh-six div { min-width:0;text-align:center;border-left:1px dashed var(--paper-edge); }',
      '.dh-six div:first-child { border-left:0; }',
      '.dh-six b { display:block;font-size:calc(22px * var(--ts,1));line-height:1.2;color:var(--paper-ink);font-variant-numeric:tabular-nums; }',
      '.dh-six small { font-size:calc(12px * var(--ts,1)); }',
      '.dh-h { display:flex;justify-content:space-between;align-items:baseline;margin:18px 0 4px;font-size:calc(12.5px * var(--ts,1));color:var(--paper-mute,var(--paper-ink-soft)); }',
      '.dh-h h3 { margin:0; }',
      '.dh-ab { border-top:1px solid var(--dh-hair); }',
      '.dh-sum { list-style:none;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 12px;align-items:center;align-content:center;min-height:44px;box-sizing:border-box;padding:8px 0; }',
      'summary.dh-sum { cursor:pointer; }',
      '.dh-sum::-webkit-details-marker { display:none; }',
      '.dh-sum b { font-weight:600;color:var(--paper-ink);overflow-wrap:anywhere; }',
      '.dh-chip { display:inline-block;margin-left:8px;padding:1px 8px;border-radius:999px;font:700 calc(11px * var(--ts,1))/1.5 var(--paper-ui-font);white-space:nowrap;color:var(--paper-accent);background:color-mix(in srgb,var(--paper-accent) 12%,transparent); }',
      '.dh-n { font-weight:600;color:var(--paper-ink);font-variant-numeric:tabular-nums;white-space:nowrap; }',
      '.dh-m { grid-column:1/-1;font-size:calc(13px * var(--ts,1));color:var(--paper-mute,var(--paper-ink-soft)); }',
      '.dh-text { padding:0 0 12px;max-width:68ch; }',
      '.dh-text p { margin:0 0 8px; }',
      '.dh-text b { color:var(--paper-ink); }',
      '.dh-rest { display:flex;flex-wrap:wrap;gap:0 18px;margin-top:6px;padding-top:6px;border-top:1px solid var(--paper-edge); }',
      '.dh-root .dh-word { min-height:40px;color:var(--paper-ink-soft);font-size:calc(13.5px * var(--ts,1)); }',
      '.dh-word b { font-weight:600;color:var(--paper-ink); }',
      '@media (hover:hover) { .dh-word:hover b { text-decoration:underline;text-underline-offset:3px; } }',
      '.dh-word[aria-expanded="true"] b { color:var(--paper-accent); }',
      '.dh-say { margin:0;color:var(--color-danger,#dc2626);font-size:calc(13px * var(--ts,1)); }',
      '.dh-say:empty { display:none; }',
      '.dh-note { margin:6px 0;color:var(--paper-ink-soft);font-size:calc(13.5px * var(--ts,1)); }',
      '.dh-rows,.dh-opts { list-style:none;margin:0;padding:0; }',
      '.dh-row { display:grid;grid-template-columns:18px 1fr auto;align-items:center;min-height:34px;border-bottom:1px solid var(--dh-hair); }',
      '.dh-row b { color:var(--paper-ink);font-variant-numeric:tabular-nums; }',
      '.dh-row small,.dh-opt small { color:var(--paper-mute,var(--paper-ink-soft));font-size:calc(12.5px * var(--ts,1)); }',
      '.dh-dot { font-size:9px;color:var(--paper-mute,var(--paper-ink-soft)); }',
      '.dh-dot.is-on { color:var(--paper-accent); }',
      '.dh-pickbar { position:sticky;top:-10px;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0;padding:6px 0;background:var(--paper); }',
      '.dh-pickbar .dh-note { margin:0; }',
      '.dh-find { width:100%;box-sizing:border-box;min-height:40px;margin:4px 0 6px;padding:6px 10px;font:inherit;color:var(--paper-ink);background:transparent;border:1px solid var(--paper-edge);border-radius:6px; }',
      '.dh-gh { margin:14px 0 4px; }',
      '.dh-opt { border-bottom:1px solid var(--dh-hair); }',
      '.dh-opt label { display:flex;gap:10px;align-items:flex-start;min-height:44px;box-sizing:border-box;padding:9px 0;cursor:pointer; }',
      '.dh-opt label input { flex:none;width:16px;height:16px;margin:3px 0 0;accent-color:var(--paper-accent); }',
      '.dh-opt b { font-weight:600;color:var(--paper-ink); }',
      '.dh-sumry { display:block; }',
      '.dh-opt:has(.dh-ranks) { display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:2px 12px;padding:4px 0; }',
      '.dh-ranks { display:inline-flex;gap:14px; }',
      '.dh-root .dh-ranks button { min-height:36px;font:500 calc(12.5px * var(--ts,1)) var(--paper-ui-font);color:var(--paper-mute,var(--paper-ink-soft)); }',
      '.dh-root .dh-ranks button[aria-pressed="true"] { font-weight:700;color:var(--paper-accent); }',
      '.dh-root .dh-ranks button:disabled { cursor:not-allowed; }',
      '.dh-fail { padding:16px;color:var(--color-text-secondary,inherit); }',
      '@container dh (max-width:520px) {',
      '  .dh-turn { grid-template-columns:1fr 1fr 1fr; }',
      '  .dh-hp { grid-column:1/-1; }',
      '  .dh-six { grid-template-columns:repeat(3,1fr);row-gap:10px; }',
      '  .dh-six div:nth-child(4) { border-left:0; }',
      '  .dh-root .dh-word { min-height:44px; }',
      '  .dh-turn { row-gap:14px; } .dh-wide { row-gap:14px; } .dh-root .dh-live::after { inset:-13px -8px; }',
      '}',
      '@media (prefers-reduced-motion:reduce) { .dh-bar i { transition:none; } }',
      '[data-motion="off"] .dh-bar i { transition:none; }'
    ];
    var s = document.createElement('style');
    s.id = 'dnd-hero-sheet-styles';
    s.textContent = css.join('\n');
    document.head.appendChild(s);
  }

  if (typeof window !== 'undefined' && window.Chronicle && window.Chronicle.register) window.Chronicle.register('dnd-hero-sheet', widget);

  return {
    byName: byName, refsFrom: refsFrom, turnOf: turnOf, casting: casting, slotsOf: slotsOf, skillsOf: skillsOf, savesOf: savesOf, featuresOf: featuresOf, featureWhen: featureWhen,
    spellFigures: spellFigures, spellSub: spellSub, spellWhen: spellWhen, trained: trained, weaponLine: weaponLine, choices: choices, toggled: toggled, stored: stored,
    hurt: hurt, heal: heal, sheetHtml: sheetHtml, listOf: listOf
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = DndHeroSheet;
