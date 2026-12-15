// Only fixed commands are run through the Windows shell (yarn.cmd, npm.cmd).
import { spawn } from 'node:child_process';
import { join } from 'node:path';

function run(command, cwd = process.cwd()) {
  console.log('Starting', command);
  return new Promise((resolve, reject) => {
    const child = spawn(command, { cwd, shell: true, stdio: 'inherit' });
    child.once('error', reject);
    child.once('close', code => {
      if (code === 0) resolve();
      else reject(new Error(`${command} exited with ${code}`));
    });
  });
}

const playwright = () => run('npm install --prefix .github/order-page-e2e --no-save --no-package-lock --no-audit --no-fund @playwright/test@1.66.0');
const python = packages => run('python -m pip install --disable-pip-version-check --no-compile ' + packages);

switch (process.argv[2]) {
  case 'release':
    await Promise.all([
      run('yarn desktop:build'),
      run('bun install --frozen-lockfile', join(process.env.RUNNER_TEMP, 'qa-backend')),
      playwright(),
      python('pefile pymupdf pillow zxing-cpp==3.2.2'),
    ]);
    break;
  case 'checks':
    await Promise.all([
      run('yarn build'),
      playwright().then(() => run('node .github/order-page-e2e/node_modules/@playwright/test/cli.js install --only-shell chromium')),
      python('pillow pymupdf pypdf'),
    ]);
    // Both need the built frontend. Only the later spooler tests need the artwork.
    await Promise.all([
      run('cargo test --manifest-path src-tauri/Cargo.toml --locked'),
      run('node scripts/receipt-artwork-qa.mjs'),
    ]);
    await run('cargo test --manifest-path src-tauri/Cargo.toml --locked thermal_dot_grid -- --ignored');
    break;
  default:
    throw new Error('Expected release or checks');
}
