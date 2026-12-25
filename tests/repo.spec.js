// Repository consistency: the cache-buster, the script order documented in CLAUDE.md, the generated properties, the
// formatting
const fs = require('fs'),
  path = require('path');
const { test, expect } = require('@playwright/test');
const root = path.resolve(__dirname, '..'),
  read = f => fs.readFileSync(path.join(root, f), 'utf8');

test('every script and stylesheet carries the same cache-buster, the one CLAUDE.md names', () => {
  const html = read('index.html'),
    tags = [...html.matchAll(/(?:src|href)="((?:js\/|style)[^"]+)"/g)].map(m => m[1]),
    vs = tags.map(t => (t.match(/\?v=(\d+)$/) || [])[1]);
  expect(tags.length).toBeGreaterThan(5);
  expect(vs.every(Boolean), 'every tag has ?v=N: ' + tags.join(' ')).toBe(true);
  expect(new Set(vs).size, 'one version on all tags').toBe(1);
  expect(read('CLAUDE.md')).toContain('Current: `v=' + vs[0] + '`');
});
test('CLAUDE.md lists the scripts in the order index.html loads them', () => {
  const order = [...read('index.html').matchAll(/src="js\/([\w./-]+)\.js/g)]
    .map(m => m[1])
    .filter(n => n !== 'three.min');
  expect(read('CLAUDE.md')).toContain('`' + order.join(' → ') + '`');
});
test('js/properties.js is project.json’s properties, and the listener reads every one of them', () => {
  const props = JSON.parse(read('project.json')).general.properties,
    gen = JSON.parse(
      read('js/properties.js')
        .replace(/^[\s\S]*?const WE_PROPERTIES = /, '')
        .replace(/;\s*$/, '')
    ),
    main = read('js/main.js');
  expect(gen, 'run python tools/gen_properties.py').toEqual(props);
  for (const k of Object.keys(props)) expect(main, `the listener reads '${k}'`).toContain(`  ${k}: `);
});
/* Wallpaper Engine cuts a dropdown's label off in its list */
test('Wallpaper Engine’s dropdown labels are short', () => {
  const props = JSON.parse(read('project.json')).general.properties,
    long = [];
  for (const [k, d] of Object.entries(props))
    for (const o of d.options || []) if (o.label.length > 18) long.push(`${k}: ${o.label}`);
  expect(long).toEqual([]);
});
/* A `// note` put in the middle of a line hides the rest of it from the interpreter (the sibling projects lost code so
   some ten times). A comment goes on a line of its own, or at a line's end. */
test('no statement is hidden behind a line comment', () => {
  const bad = [],
    files = ['js', 'tests', 'tests/support', 'tools'].flatMap(d =>
      fs
        .readdirSync(path.join(root, d))
        .filter(f => f.endsWith('.js'))
        .map(f => d + '/' + f)
    );
  for (const f of files) {
    read(f)
      .split('\n')
      .forEach((l, n) => {
        const t = l.trim();
        if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
        for (const m of l.matchAll(/(?<![:'"`/])\/\/[ \t]/g)) {
          const tail = l.slice(m.index + m[0].length);
          if (
            /;\s*(const |let |if \(|for \(|this\.|return |[A-Za-z_.]+\([^)]*\);)/.test(tail) ||
            /(\b(if|for|while) \(|[A-Za-z_\]\)] [-+*\/]?= ).*;\s*$/.test(tail) ||
            /\b(await )?[A-Za-z_$][\w$.]*\(.*\)\s*;\s*$/.test(tail) ||
            /\b(continue|break)\s*;/.test(tail) ||
            /\b(const|let) [A-Za-z_$][\w$]* = /.test(tail)
          ) {
            bad.push(`${f}:${n + 1}`);
            break;
          }
        }
      });
  }
  expect(bad).toEqual([]);
});
/* the code is formatted by Prettier: tools/format.ps1 puts a file right; the generated ones are in .prettierignore */
test('every script is formatted as tools/format.ps1 leaves it', async () => {
  const prettier = require('prettier'),
    dirs = ['js', 'tests', 'tests/support', 'tools'],
    files = [
      ...dirs.flatMap(d => fs.readdirSync(path.join(root, d)).map(f => d + '/' + f)),
      'playwright.config.js',
      'sw.js',
    ],
    bad = [];
  for (const f of files.filter(f => f.endsWith('.js'))) {
    const file = path.join(root, f);
    if ((await prettier.getFileInfo(file, { ignorePath: path.join(root, '.prettierignore') })).ignored) continue;
    const options = await prettier.resolveConfig(file);
    if (!(await prettier.check(read(f), { ...options, filepath: file }))) bad.push(f);
  }
  expect(bad, 'run tools/format.ps1').toEqual([]);
});
