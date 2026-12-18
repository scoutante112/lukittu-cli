#!/usr/bin/env node
'use strict';

/** En liten terminal-TUI för Lukittu. Bara Node-standardbiblioteket. */

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const CONFIG_FILE = path.join(os.homedir(), '.lukittu', 'config.json');
let saved = {};
try {
  saved = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
} catch {
  // ingen lokal konfiguration ännu
}

const BASE = (
  process.env.LUKITTU_SERVER_URL ||
  saved.serverUrl ||
  'https://license.labnat.se'
).replace(/\/+$/, '');
const KEY = process.env.LUKITTU_API_KEY || saved.apiKey || '';
const TEAM = process.env.LUKITTU_TEAM_ID || saved.teamId || '';

const c = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  yellow: '\x1b[33m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  blue: '\x1b[34m',
  orange: '\x1b[38;5;208m',
  clear: '\x1b[2J\x1b[H',
};

const TABS = ['overview', 'products', 'licenses', 'api keys', 'account'];
const ACTIONS = [
  'Issue a license',
  'New product',
  'New API key',
  'Open the web dashboard',
  'Switch account or sign out',
];

let state = {
  tab: 0,
  action: 0,
  help: false,
  status: '',
  data: { stats: null, products: [], licenses: [], apiKeys: [], health: null },
};

const mcp = async (tool, args = {}) => {
  if (!KEY) return [];
  const response = await fetch(`${BASE}/api/mcp`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: Date.now(),
      method: 'tools/call',
      params: { name: tool, arguments: args },
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (data.error) throw new Error(data.error.message);
  const text = data.result?.content?.[0]?.text ?? '';
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

const load = async () => {
  const [stats, products, licenses, apiKeys, health] = await Promise.all([
    mcp('team_statistics').catch(() => null),
    mcp('list_products', { limit: 100 }).catch(() => []),
    mcp('list_licenses', { limit: 25 }).catch(() => []),
    mcp('list_api_keys').catch(() => []),
    fetch(`${BASE}/api/health`).then((r) => r.json()).catch(() => null),
  ]);
  state.data = {
    stats,
    products: Array.isArray(products) ? products : products?.products || [],
    licenses: Array.isArray(licenses) ? licenses : licenses?.licenses || [],
    apiKeys: Array.isArray(apiKeys) ? apiKeys : [],
    health,
  };
};

const width = () => process.stdout.columns || 120;
const fit = (value, max) => {
  const text = String(value ?? '');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};
const pad = (value, max) => fit(value, max).padEnd(max, ' ');

const line = (char = '─') => c.dim + char.repeat(Math.min(width(), 160)) + c.reset;

const card = (label, value, hint) => {
  const w = Math.max(22, Math.floor((width() - 12) / 4));
  return [
    `${c.dim}┌${'─'.repeat(w - 2)}┐${c.reset}`,
    `${c.dim}│${c.reset} ${pad(label, w - 4)} ${c.dim}│${c.reset}`,
    `${c.dim}│${c.reset} ${c.yellow}${c.bold}${pad(value, w - 4)}${c.reset} ${c.dim}│${c.reset}`,
    `${c.dim}│${c.reset} ${c.dim}${pad(hint, w - 4)}${c.reset} ${c.dim}│${c.reset}`,
    `${c.dim}└${'─'.repeat(w - 2)}┘${c.reset}`,
  ].join('\n');
};

const statusColor = (status) => {
  const value = String(status || '').toLowerCase();
  if (value.includes('suspend')) return c.yellow;
  if (value.includes('revoke') || value.includes('expired')) return c.red;
  return c.blue;
};

const renderOverview = () => {
  const { stats, licenses, health } = state.data;
  const overview = stats?.overview || {};
  const recent = stats?.recentActivity || {};
  const checks = health?.checks || {};

  const cards = [
    card('Products', overview.totalProducts ?? 0, `${overview.totalProducts ?? 0} products`),
    card('Active licenses', overview.activeLicenses ?? 0, `of ${overview.totalLicenses ?? 0} issued`),
    card('Checks today', recent.last24h ?? 0, `${recent.last7d ?? 0} this week`),
    card('Customers', overview.totalCustomers ?? 0, 'registered'),
  ].join('\n');

  const services = [
    ['gateway', checks.api],
    ['database', checks.database],
    ['redis', checks.redis],
    ['licensing', health ? 'ok' : 'down'],
  ]
    .map(([name, value]) => {
      const ok = value === 'ok';
      return `${ok ? c.blue : c.red}●${c.reset} ${name}`;
    })
    .join('  ');

  const actions = ACTIONS.map((action, index) => {
    const selected = index === state.action;
    return `${selected ? c.orange + '>' + c.reset : ' '} ${selected ? c.bold : c.dim}${action}${c.reset}`;
  }).join('\n');

  const w = width();
  const keyCol = Math.min(24, Math.floor(w * 0.22));
  const recentLines = licenses.slice(0, 6).map((license) => {
    const key = fit(license.licenseKey, keyCol);
    const customer = fit(license.customers?.[0]?.email || '—', 28);
    const status = `${statusColor(license.status)}●${c.reset} ${license.status}`;
    const when = license.createdAt
      ? new Date(license.createdAt).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' })
      : '—';
    return `${c.yellow}${pad(key, keyCol)}${c.reset} ${pad(customer, 28)} ${status}  ${c.dim}${when}${c.reset}`;
  });

  return [
    cards,
    '',
    `${c.bold}SERVICES${c.reset}       ${services}  ${c.blue}all systems normal${c.reset}`,
    '',
    `${c.bold}QUICK ACTIONS${c.reset}      ${c.bold}RECENTLY ISSUED${c.reset}`,
    actions.split('\n').map((row, i) => `${row}      ${recentLines[i] || ''}`).join('\n'),
  ].join('\n');
};

const renderList = (title, rows) => {
  if (!rows.length) return `${c.dim}Inga poster ännu.${c.reset}`;
  return rows.slice(0, 20).map((row) => String(row)).join('\n');
};

const render = () => {
  const { stats, products, licenses, apiKeys } = state.data;
  const tab = TABS[state.tab];
  let body = '';

  if (tab === 'overview') body = renderOverview();
  if (tab === 'products') {
    body = renderList('products', products.map((p) =>
      `${c.yellow}${pad(p.name, 32)}${c.reset} ${c.dim}${p.id}${c.reset}`,
    ));
  }
  if (tab === 'licenses') {
    body = renderList('licenses', licenses.map((l) =>
      `${c.yellow}${pad(l.licenseKey, 26)}${c.reset} ${statusColor(l.status)}${pad(l.status, 14)}${c.reset} ${c.dim}${l.customers?.[0]?.email || '—'}${c.reset}`,
    ));
  }
  if (tab === 'api keys') {
    body = renderList('api keys', apiKeys.map((k) =>
      `${pad(k.id, 38)} ${c.dim}${k.lastSeenAt ? `last seen ${k.lastSeenAt}` : 'never used'}${c.reset}`,
    ));
  }
  if (tab === 'account') {
    body = [
      `Server:  ${c.blue}${BASE}${c.reset}`,
      `Team:    ${c.dim}${TEAM || 'not set'}${c.reset}`,
      `API key: ${KEY ? c.green + 'configured' + c.reset : c.red + 'missing' + c.reset}`,
      `Docs:    ${c.blue}${BASE}/openapi.json${c.reset}`,
    ].join('\n');
  }

  const tabs = TABS.map((name, index) =>
    index === state.tab
      ? `${c.orange}● ${name}${c.reset}`
      : `${c.dim}○ ${name}${c.reset}`,
  ).join('   ');

  const help = state.help
    ? [
        '',
        line(),
        `${c.bold}HELP${c.reset}`,
        '← → / j k      byt flik',
        '↑ ↓            välj snabbåtgärd',
        'enter          kör vald åtgärd',
        'i              utfärda licens',
        'b              öppna webbdashboarden',
        'q              avsluta',
      ].join('\n')
    : '';

  process.stdout.write(
    c.clear +
    `${c.bold}${c.orange}● lukittu${c.reset}      ${c.dim}self-hosted${c.reset}  ·  ${TEAM || 'team'}\n` +
    `${tabs}\n` +
    line() +
    '\n\n' +
    body +
    '\n' +
    (state.status ? `\n${c.green}${state.status}${c.reset}` : '') +
    help +
    `\n\n${line()}\n` +
    `${c.dim}↑↓ choose  ·  enter go  ·  ${c.bold}i${c.reset}${c.dim} issue license  ·  ${c.bold}b${c.reset}${c.dim} open in browser  ·  ? help  ·  q quit${c.reset}`,
  );
};

const issueLicense = async () => {
  state.status = 'Skapar licens…';
  render();
  try {
    const license = await mcp('create_license', {
      expirationType: 'NEVER',
      hwidLimit: 1,
      productIds: [],
      customerIds: [],
      metadata: [],
      sendEmailDelivery: false,
    });
    state.status = `Licens skapad: ${license.licenseKey || '(maskerad)'}`;
    await load();
  } catch (error) {
    state.status = `${c.red}Fel: ${error.message}${c.reset}`;
  }
  render();
};

const openBrowser = () => {
  const url = `${BASE}/dashboard`;
  const opener = process.platform === 'win32' ? 'start' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  spawn(opener, [url], { detached: true, stdio: 'ignore' }).unref();
  state.status = `Öppnade ${url}`;
  render();
};

const runAction = async () => {
  if (state.action === 0) return issueLicense();
  if (state.action === 3) return openBrowser();
  state.status = 'Använd panelen för den åtgärden: ' + BASE + '/dashboard';
  render();
};

const start = async () => {
  if (!process.stdin.isTTY) {
    console.error('TUI:n kräver en terminal. Kör lukittu guide för kommandon.');
    process.exit(1);
  }

  await load();
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding('utf8');
  render();

  const timer = setInterval(async () => {
    await load();
    render();
  }, 15000);

  process.stdin.on('data', async (key) => {
    if (key === 'q' || key === '\u0003') {
      clearInterval(timer);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write(c.clear + 'Hej då!\n');
      process.exit(0);
    }
    if (key === '?' ) state.help = !state.help;
    if (key === '\u001b[C' || key === 'l' || key === '\t') state.tab = (state.tab + 1) % TABS.length;
    if (key === '\u001b[D' || key === 'h') state.tab = (state.tab - 1 + TABS.length) % TABS.length;
    if (key === '\u001b[B' || key === 'j') state.action = (state.action + 1) % ACTIONS.length;
    if (key === '\u001b[A' || key === 'k') state.action = (state.action - 1 + ACTIONS.length) % ACTIONS.length;
    if (key === '\r' || key === '\n') await runAction();
    if (key === 'i') await issueLicense();
    if (key === 'b') openBrowser();
    if (key >= '1' && key <= '5') state.tab = Number(key) - 1;
    render();
  });
};

start().catch((error) => {
  process.stdin.setRawMode?.(false);
  console.error(`Fel: ${error.message}`);
  process.exit(1);
});
