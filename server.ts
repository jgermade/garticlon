import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const IS_PROD = process.env.NODE_ENV === 'production';
const PORT = process.env.PORT || '3000';
const BACKEND_PORT = IS_PROD ? PORT : '3001';

const CARGO_BIN = '/root/.cargo/bin';
const TMP_TARGET_DIR = '/tmp/trazo-target';
const envWithCargo = {
  ...process.env,
  PATH: `${CARGO_BIN}:${process.env.PATH || ''}`,
};

const tmpBinary = path.join(TMP_TARGET_DIR, 'release/trazo-server');
const localBinary = path.resolve(__dirname, 'backend/target/release/trazo-server');

let binaryPath = fs.existsSync(tmpBinary) ? tmpBinary : localBinary;

if (!fs.existsSync(binaryPath)) {
  console.log('Compiling Trazo Rust backend...');
  const build = spawnSync(
    'cargo',
    ['build', '--release', '--manifest-path', path.resolve(__dirname, 'backend/Cargo.toml')],
    {
      stdio: 'inherit',
      env: { ...envWithCargo, CARGO_TARGET_DIR: TMP_TARGET_DIR },
    }
  );
  if (build.status !== 0) {
    process.exit(build.status ?? 1);
  }
  binaryPath = tmpBinary;
}

// Ensure executable bit is always set (workspace syncs may strip +x)
try {
  fs.chmodSync(binaryPath, 0o755);
} catch {
  // Ignore if filesystem does not allow chmod
}

const rustProc = spawn(binaryPath, [], {
  stdio: 'inherit',
  env: {
    ...envWithCargo,
    PORT: BACKEND_PORT,
    SERVE_STATIC: IS_PROD ? '1' : '0',
    STATIC_DIR: path.resolve(__dirname, 'dist'),
  },
});

let viteProc: ReturnType<typeof spawn> | null = null;

if (!IS_PROD) {
  const viteBin = path.resolve(__dirname, 'node_modules/.bin/vite');
  viteProc = spawn(viteBin, ['--port', PORT, '--host', '0.0.0.0'], {
    stdio: 'inherit',
    env: process.env,
  });
}

function shutdown(signal: NodeJS.Signals) {
  rustProc.kill(signal);
  viteProc?.kill(signal);
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

rustProc.on('error', (err) => {
  console.error('Failed to start Rust backend:', err);
  viteProc?.kill('SIGTERM');
  process.exit(1);
});

rustProc.on('exit', (code) => {
  viteProc?.kill('SIGTERM');
  process.exit(code ?? 0);
});

viteProc?.on('error', (err) => {
  console.error('Failed to start Vite dev server:', err);
  rustProc.kill('SIGTERM');
  process.exit(1);
});

viteProc?.on('exit', (code) => {
  rustProc.kill('SIGTERM');
  process.exit(code ?? 0);
});
