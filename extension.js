const vscode = require('vscode');
const { findExecutable, readRateLimits } = require('./codex');

const refreshCommand = 'codexMonitor.refresh';
const refreshInterval = 2 * 60 * 1000;

function windowLabel(minutes, fallback) {
  if (!Number.isFinite(minutes) || minutes <= 0) return fallback;
  if (minutes % 1440 === 0) return `${minutes / 1440}d`;
  if (minutes % 60 === 0) return `${minutes / 60}h`;
  return `${minutes}m`;
}

function quotaWindows(snapshot) {
  const windows = [];
  for (const [key, fallback] of [['primary', 'Primary'], ['secondary', 'Secondary']]) {
    const window = snapshot?.[key];
    if (!Number.isFinite(window?.usedPercent)) continue;

    const remaining = Math.max(0, Math.min(100, 100 - window.usedPercent));
    windows.push({
      label: windowLabel(window.windowDurationMins, fallback),
      remaining: remaining > 0 && remaining < 1 ? '<1%' : `${Math.floor(remaining)}%`,
      reset: window.resetsAt > 0 ? new Date(window.resetsAt * 1000) : undefined,
    });
  }
  return windows;
}

function renderLimits(status, result) {
  const byId = result?.rateLimitsByLimitId ?? {};
  const main = byId.codex ?? result?.rateLimits;
  const windows = quotaWindows(main);
  const buckets = [{ label: main?.limitName || 'Codex', windows }];
  for (const [id, snapshot] of Object.entries(byId)) {
    if (id !== 'codex' && id !== main?.limitId) {
      buckets.push({ label: snapshot?.limitName || id, windows: quotaWindows(snapshot) });
    }
  }
  if (!buckets.some((bucket) => bucket.windows.length)) {
    throw new Error('Codex returned no quota windows for this account.');
  }

  const tooltip = new vscode.MarkdownString('**Codex plan limits**\n\n');
  if (main?.planType) {
    const plan = main.planType.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ');
    tooltip.appendText(`ChatGPT ${plan.replace(/\b\w/g, (letter) => letter.toUpperCase())}`);
    tooltip.appendMarkdown('\n\n');
  }
  for (const bucket of buckets) {
    if (!bucket.windows.length) continue;
    tooltip.appendMarkdown('**');
    tooltip.appendText(bucket.label);
    tooltip.appendMarkdown('**\n\n');
    for (const window of bucket.windows) {
      const reset = window.reset
        ? ` · Resets ${window.reset.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`
        : '';
      tooltip.appendMarkdown('- ');
      tooltip.appendText(`${window.label} · ${window.remaining} left${reset}`);
      tooltip.appendMarkdown('\n');
    }
    tooltip.appendMarkdown('\n');
  }
  tooltip.appendMarkdown('Click to refresh.');

  status.text = windows.length
    ? `Codex ${windows.map((window) => `${window.label} ${window.remaining}`).join(' · ')} left`
    : 'Codex limits';
  status.tooltip = tooltip;
}

function activate(context) {
  const status = vscode.window.createStatusBarItem('codexMonitor.limits', vscode.StatusBarAlignment.Left, 20);
  status.name = 'Codex Plan Limits';
  status.command = refreshCommand;
  status.show();

  const lifetime = new AbortController();
  let refreshInProgress;

  async function update() {
    status.text = '$(sync~spin) Codex limits';
    status.tooltip = 'Checking Codex plan limits…';

    try {
      const path = vscode.workspace.getConfiguration('codexMonitor').get('executablePath', '').trim();
      const codex = vscode.extensions.getExtension('openai.chatgpt');
      const executable = await findExecutable(path, codex?.extensionPath);
      const result = await readRateLimits(executable, lifetime.signal);
      if (!lifetime.signal.aborted) renderLimits(status, result);
    } catch (error) {
      if (lifetime.signal.aborted) return;
      status.text = 'Codex limits unavailable';
      status.tooltip = `${error.message}\n\nClick to retry.`;
    }
  }

  function refresh() {
    refreshInProgress ??= update().finally(() => { refreshInProgress = undefined; });
    return refreshInProgress;
  }

  const timer = setInterval(refresh, refreshInterval);
  context.subscriptions.push(status, vscode.commands.registerCommand(refreshCommand, refresh), {
    dispose() {
      clearInterval(timer);
      lifetime.abort();
    },
  });
  void refresh();
}

module.exports = { activate };
