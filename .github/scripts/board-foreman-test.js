// Board FOREMAN column (Ken, Dec 7): office people are never shown as a job's foreman, and a job with no known foreman stays blank.
// Office = an office login's user id (Ken opening a crew link on his own login, saved as "Me") or an office name on a phone link ("JOSH", "tony", "Shayla").
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
const src = (html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
const lines = src.split('\n');
const grab = name => { const l = lines.find(x => x.startsWith('const ' + name + '=') || x.startsWith('function ' + name + '(')); if (!l) throw new Error('not found: ' + name); return l; };
const S = { office: [{ name: 'Ken', user_id: 'ken' }, { name: 'Josh', user_id: 'josh' }, { name: 'Tony', user_id: 'tony' }, { name: 'Shayla', user_id: 'shay' }, { name: 'Rob', user_id: 'rob' }] };
const c = { S, String };
vm.runInNewContext(['nameKey', 'isOfficeName', 'isOfficeUser', 'jhIsFm'].map(grab).join('\n') + '\n;globalThis.f={jhIsFm}', Object.assign(c, { globalThis: c }));
const ok = (m, want, why) => { assert.strictEqual(c.f.jhIsFm(m), want, why); console.log('ok - ' + why); };
// live data on Dec 7
ok({ role: 'editor', name: 'Me', user_id: 'ken' }, false, 'Ken on his own office login (Trona, Dalling) is not a foreman');
ok({ role: 'editor', name: 'JOSH', user_id: 'ken' }, false, 'a link Ken opened named JOSH is not a foreman');
ok({ role: 'editor', name: 'JOSH', user_id: 'anon-1' }, false, 'Josh on a phone link (Elko) is not a foreman');
ok({ role: 'editor', name: 'tony', user_id: 'anon-2' }, false, 'Tony on a phone link (Silos Park) is not a foreman');
ok({ role: 'editor', name: 'Shayla', user_id: 'anon-3' }, false, 'Shayla on a phone link (Nordic) is not a foreman');
ok({ role: 'editor', name: 'Me', user_id: 'anon-4' }, false, '"Me" is never shown as a name');
ok({ role: 'editor', name: 'Humberto Garcia', user_id: 'hg' }, true, 'Humberto (Granary Square) is the foreman');
ok({ role: 'editor', name: 'Juan Alvarez', user_id: 'ja' }, true, 'Juan Alvarez (Dalling Hangar) is the foreman');
ok({ role: 'editor', name: 'Jose Adame', user_id: 'pepe' }, true, 'Jose "Pepe" Adame is a foreman');
ok({ role: 'editor', name: 'Joshua Lopez', user_id: 'jl' }, true, 'a crew member whose first name matches office is still a foreman (full name compared)');
ok({ role: 'viewer', name: 'Luis', user_id: 'l' }, false, 'view-only crew is not a foreman');
ok({ role: 'editor', name: '  ', user_id: 'x' }, false, 'no name = no foreman (blank, never a guess)');
// the Board builds its list from jhIsFm only, with names deduped by key
assert.ok(/forEach\(m=>\{if\(jhIsFm\(m\)\)/.test(src), 'jhLoad uses jhIsFm');
assert.ok(!/m\.role==='editor'&&m\.name\)\{const a=fm\[/.test(src), 'old every-editor rule is gone');
console.log('ok - jhLoad lists only real foremen');
console.log('13 tests passed');
