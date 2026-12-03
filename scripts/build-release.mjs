import { execFileSync } from 'node:child_process';
import { cp, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const distDir = path.join(root, 'dist');
const webDir = path.join(root, 'server-go', 'web', 'dist');
const releaseDir = path.join(root, 'release');

if (!existsSync(path.join(distDir, 'git.html'))) {
  console.error('dist/git.html 不存在，请先运行 pnpm build');
  process.exit(1);
}

// 把前端产物嵌进 Go 二进制
await mkdir(webDir, { recursive: true });
for (const entry of await readdir(webDir)) {
  if (entry === 'placeholder.txt') continue;
  await rm(path.join(webDir, entry), { recursive: true, force: true });
}
await cp(distDir, webDir, { recursive: true });

const goBin =
  process.env.GO ??
  [
    path.join(root, '.tools', 'go', 'bin', 'go.exe'),
    path.join(root, '.tools', 'go', 'bin', 'go'),
    'go',
  ].find((candidate) => candidate === 'go' || existsSync(candidate));

const targets = [
  { os: 'windows', arch: 'amd64', output: 'tsklist-windows-amd64.exe' },
  { os: 'linux', arch: 'arm64', output: 'tsklist-linux-arm64' },
  { os: 'linux', arch: 'amd64', output: 'tsklist-linux-amd64' },
];

let commit = 'dev';
try {
  commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
    cwd: root,
    encoding: 'utf8',
  }).trim();
} catch {
  console.warn('未能读取 git commit，版本号使用 dev');
}
console.log(`build version: ${commit}`);

await mkdir(releaseDir, { recursive: true });
await mkdir(path.join(root, '.tmp'), { recursive: true });
for (const target of targets) {
  const output = path.join(releaseDir, target.output);
  console.log(`\n==> ${target.os}/${target.arch} -> release/${target.output}`);
  execFileSync(
    goBin,
    [
      'build',
      '-trimpath',
      '-ldflags',
      `-s -w -X main.version=${commit}`,
      '-o',
      output,
      '.',
    ],
    {
      cwd: path.join(root, 'server-go'),
      stdio: 'inherit',
      env: {
        ...process.env,
        GOOS: target.os,
        GOARCH: target.arch,
        CGO_ENABLED: '0',
        // 放在工作区里，避免 Windows 用户目录的权限/缓存问题
        GOPATH: process.env.GOPATH ?? path.join(root, '.tools', 'gopath'),
        GOMODCACHE:
          process.env.GOMODCACHE ?? path.join(root, '.tools', 'gopath', 'pkg', 'mod'),
        GOCACHE: process.env.GOCACHE ?? path.join(root, '.tools', 'gocache'),
        GOTMPDIR: process.env.GOTMPDIR ?? path.join(root, '.tmp'),
      },
    },
  );
  const info = await stat(output);
  console.log(`   ${(info.size / 1024 / 1024).toFixed(1)} MB`);
}

console.log('\n完成，产物在 release/');
