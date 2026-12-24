#!/usr/bin/env node
/**
 * Builds the app and publishes dist/ to the gh-pages branch, which GitHub
 * Pages serves. Uses your normal git credentials for the push.
 *
 * Usage: npm run deploy
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'inherit' });

let remoteUrl = process.env.DEPLOY_REMOTE || '';
if (!remoteUrl) {
  try {
    remoteUrl = execFileSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8' }).trim();
  } catch {
    throw new Error('No git remote named origin. Set DEPLOY_REMOTE to the repository URL.');
  }
}
run('npm', ['run', 'build'], process.cwd());

const outDir = join(process.cwd(), 'dist');
if (!existsSync(join(outDir, 'index.html'))) throw new Error('dist/index.html is missing');
if (!existsSync(join(outDir, '.nojekyll'))) writeFileSync(join(outDir, '.nojekyll'), '');
// GitHub Pages serves 404.html for unknown paths; reuse the app shell.
copyFileSync(join(outDir, 'index.html'), join(outDir, '404.html'));

const deployDir = join(process.cwd(), '.deploy-gh-pages');
rmSync(deployDir, { recursive: true, force: true });
mkdirSync(deployDir, { recursive: true });
run('cp', ['-R', `${outDir}/.`, deployDir], process.cwd());

run('git', ['init', '-q', '-b', 'gh-pages'], deployDir);
run('git', ['config', 'user.name', 'CollegeFit deploy'], deployDir);
run('git', ['config', 'user.email', 'actions@users.noreply.github.com'], deployDir);
run('git', ['add', '-A'], deployDir);
run('git', ['commit', '-q', '-m', 'Deploy CollegeFit to GitHub Pages'], deployDir);
run('git', ['push', '-q', '--force', remoteUrl, 'gh-pages'], deployDir);
rmSync(deployDir, { recursive: true, force: true });
console.log('Deployed dist/ to the gh-pages branch.');
