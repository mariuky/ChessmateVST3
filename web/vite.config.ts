import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';

function detectRepositoryUrl(): string {
  const fromEnv = process.env.VITE_REPOSITORY_URL?.trim();
  if (fromEnv)
    return fromEnv;

  try {
    const remote = execSync('git config --get remote.origin.url', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim().replace(/\.git$/i, '').replace(/\/$/, '');
    const match = remote.match(/github\.com[:/]([^/]+)\/([^/]+)$/i);
    if (match)
      return `https://github.com/${match[1]}/${match[2]}`;
  } catch {
    // Not a git checkout or git is unavailable.
  }

  const githubRepository = process.env.GITHUB_REPOSITORY?.trim();
  if (githubRepository && githubRepository.includes('/'))
    return `https://github.com/${githubRepository}`;

  return 'https://github.com/mariuky/ChessmateVST3';
}

export default defineConfig({
  base: './',
  define: {
    __REPOSITORY_URL__: JSON.stringify(detectRepositoryUrl()),
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
});
