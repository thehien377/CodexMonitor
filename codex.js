const { spawn } = require('node:child_process');
const { constants } = require('node:fs');
const { access } = require('node:fs/promises');
const { homedir } = require('node:os');
const { delimiter, extname, isAbsolute, join } = require('node:path');
const { createInterface } = require('node:readline');

const { version } = require('./package.json');

const windows = process.platform === 'win32';
const binaryName = windows ? 'codex.exe' : 'codex';
const platformDirectory = { win32: 'windows', darwin: 'macos', linux: 'linux' }[process.platform];
const architecture = { x64: 'x86_64', arm64: 'aarch64' }[process.arch];

async function findExecutable(configuredPath, codexExtensionPath) {
  if (configuredPath) {
    if (!isAbsolute(configuredPath) || (windows && extname(configuredPath).toLowerCase() !== '.exe')) {
      throw new Error('Set Codex Monitor: Executable Path to an absolute path to the Codex executable.');
    }
    return configuredPath;
  }

  const directories = (process.env.PATH ?? '').split(delimiter).filter(isAbsolute);
  if (codexExtensionPath && platformDirectory && architecture) {
    directories.unshift(join(codexExtensionPath, 'bin', `${platformDirectory}-${architecture}`));
  }

  for (const directory of directories) {
    const executable = join(directory, binaryName);
    try {
      await access(executable, constants.X_OK);
      return executable;
    } catch {
      // Try the next installation directory.
    }
  }
  throw new Error('Install the Codex VS Code extension or set Codex Monitor: Executable Path.');
}

function readRateLimits(executable, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, ['app-server'], {
      cwd: homedir(),
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
      signal,
    });
    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
    const timeout = setTimeout(() => finish(new Error('Codex took too long to respond.')), 20_000);
    const send = (message) => child.stdin.write(`${JSON.stringify(message)}\n`);
    let finished = false;

    function finish(error, result) {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      lines.close();
      child.stdin.destroy();
      child.kill();
      if (error) reject(error);
      else resolve(result);
    }

    child.on('error', () => finish(new Error('Could not start Codex. Check Codex Monitor: Executable Path.')));
    child.on('close', () => finish(new Error('Codex exited before returning plan limits.')));
    child.stdin.on('error', () => finish(new Error('Lost the connection to Codex.')));
    lines.on('error', () => finish(new Error('Could not read the response from Codex.')));

    lines.on('line', (line) => {
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        return;
      }

      if (message?.method || ![1, 2].includes(message?.id)) return;

      if (message.error) {
        const needsLogin = message.id === 2 && /(?:authentication required|\b401\b)/i.test(message.error.message);
        finish(new Error(needsLogin
          ? 'Sign in to Codex with ChatGPT to see your plan limits.'
          : 'Codex could not retrieve plan limits. Check your connection and Codex installation.'));
      } else if (message.id === 1) {
        send({ method: 'initialized' });
        send({ id: 2, method: 'account/rateLimits/read' });
      } else {
        finish(undefined, message.result);
      }
    });

    send({
      id: 1,
      method: 'initialize',
      params: { clientInfo: { name: 'codex_monitor', title: 'Codex Monitor', version } },
    });
  });
}

module.exports = { findExecutable, readRateLimits };
