const fs = require('fs'), vm = require('vm'), readline = require('readline'), path = require('path');
const ROOT = path.join(__dirname, '..');
const { makeGlobals } = require('./fakegas');
const G = makeGlobals(); const ctx = vm.createContext(Object.assign({}, G));
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script/Data.gs'),'utf8') + '\n' + fs.readFileSync(path.join(ROOT, 'apps-script/Code.gs'),'utf8') +
  '\n;globalThis.__api = { setup, lookup };', ctx);
const log = console.log; console.log = () => {}; ctx.__api.setup(); console.log = log;
readline.createInterface({ input: process.stdin }).on('line', l => {
  const q = JSON.parse(l);
  process.stdout.write(JSON.stringify(ctx.__api.lookup(q.id, q.name, q.meta)) + '\n');
});
