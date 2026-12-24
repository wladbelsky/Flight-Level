// The pure files run in Node, without a page: → a context with their globals. `load('navdb', 'route')`
const fs = require('fs'),
  path = require('path'),
  vm = require('vm');
const root = path.resolve(__dirname, '..', '..', 'js');

module.exports = function load(...files) {
  // (the air needs the weather, the weather the climates)
  if (files.includes('air') && !files.includes('weather'))
    files.splice(files.indexOf('air'), 0, 'data/climate', 'weather');
  // (what may happen on a flight)
  if (files.includes('flight') && !files.includes('events')) files.splice(files.indexOf('flight'), 0, 'events');
  const names = {
      'data/nav': ['DATA_APT', 'DATA_AWY', 'DATA_VAR'],
      'data/climate': ['DATA_CLIMATE'],
      navdb: ['NAV'],
      route: ['ROUTE'],
    },
    ctx = vm.createContext({ atob, console }),
    take = files.flatMap(f => names[f] || [f.toUpperCase()]),
    code = files
      .map(f => fs.readFileSync(path.join(root, f + '.js'), 'utf8').replace(/^'use strict';/, ''))
      .join('\n;');
  return vm.runInContext(`(() => { 'use strict'; ${code}\n; return { ${take.join(', ')} }; })()`, ctx);
};
