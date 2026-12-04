const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const selection = process.argv[2] || 'fixed';
if (!['fixed', 'buggy', 'both'].includes(selection)) throw new Error('Use fixed, buggy or both');
const modes = selection === 'both' ? ['buggy', 'fixed'] : [selection];

async function run(mode) {
  const dir = path.resolve('evidence', mode);
  fs.mkdirSync(dir, { recursive: true });
  const log = fs.createWriteStream(path.join(dir, 'run.log'));
  const child = spawn(process.execPath, ['scripts/run-mode.cjs', mode], {
    cwd: path.resolve(__dirname, '..'), env: process.env, stdio: ['ignore', 'pipe', 'pipe']
  });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', data => {
    const clean = data.toString().replace(/\x1b\[[0-9;]*m/g, '');
    process.stdout.write(clean); log.write(clean);
  });
  const code = await new Promise((resolve, reject) => { child.on('error', reject); child.on('exit', resolve); });
  await new Promise(resolve => log.end(resolve));
  return code;
}
(async () => {
  const codes = [];
  for (const mode of modes) codes.push(await run(mode));
  if (selection === 'both') {
    const buggy = JSON.parse(fs.readFileSync('evidence/buggy/results.json'));
    const fixed = JSON.parse(fs.readFileSync('evidence/fixed/results.json'));
    const expectedContrast = codes[0] === 1 && codes[1] === 0 && buggy.passed === 3 && buggy.failed === 1 &&
      buggy.tests.filter(x => x.status === 'failed').every(x => x.title.includes('UI-04')) && fixed.passed === 4 && fixed.failed === 0;
    console.log(`Comparison: ${expectedContrast ? 'expected defect detected; fixed build passed' : 'UNEXPECTED RESULT'}`);
    process.exitCode = expectedContrast ? 0 : 1;
  } else process.exitCode = codes[0];
})().catch(err => { console.error(err.message); process.exitCode = 1; });
