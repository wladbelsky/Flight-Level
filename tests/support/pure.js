// The pure files run in Node, without a page: → a context with their globals. `load('navdb', 'route')`
const fs = require('fs'),
  path = require('path'),
  vm = require('vm');
const root = path.resolve(__dirname, '..', '..', 'js');

module.exports = function load(...files) {
  const names = { 'data/nav': ['DATA_APT', 'DATA_AWY', 'DATA_VAR'], navdb: ['NAV'], route: ['ROUTE'] },
    ctx = vm.createContext({ atob, console }),
    take = files.flatMap(f => names[f] || [f.toUpperCase()]),
    code = files
      .map(f => fs.readFileSync(path.join(root, f + '.js'), 'utf8').replace(/^'use strict';/, ''))
      .join('\n;');
  return vm.runInContext(`(() => { 'use strict'; ${code}\n; return { ${take.join(', ')} }; })()`, ctx);
};
