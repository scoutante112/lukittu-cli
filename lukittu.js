#!/usr/bin/env node
'use strict';

/**
 * Lukittu CLI – tunt verktyg utan paket. Pratar med REST-API:et och MCP.
 * Samma kommandon som en SunLicense-användare känner igen, men för Lukittu.
 */

const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const VERSION = '1.4.0';
const CONFIG_FILE = path.join(os.homedir(), '.lukittu', 'config.json');

const savedConfig = (() => {
  try {
    return JSON.parse(fsSync.readFileSync(CONFIG_FILE, 'utf8'));
  } catch {
    return {};
  }
})();

const BASE = (
  process.env.LUKITTU_SERVER_URL ||
  savedConfig.serverUrl ||
  'https://license.labnat.se'
).replace(/\/+$/, '');
const KEY = process.env.LUKITTU_API_KEY || savedConfig.apiKey || '';
const TEAM = process.env.LUKITTU_TEAM_ID || savedConfig.teamId || '';
const PRODUCT = process.env.LUKITTU_PRODUCT_ID || savedConfig.productId || '';
const LICENSE = process.env.LUKITTU_LICENSE_KEY || savedConfig.licenseKey || '';

const help = () => {
  console.log(`Lukittu CLI ${VERSION}

Miljö:
  LUKITTU_SERVER_URL    Serverns URL (standard: http://localhost:3000)
  LUKITTU_API_KEY       Team-API-nyckel (Bearer)
  LUKITTU_TEAM_ID       Team-ID
  LUKITTU_PRODUCT_ID    Produkt-ID
  LUKITTU_LICENSE_KEY   Testlicens (valfritt)

Kommandon:
  health
  login                  logga in via webbläsaren (spara nyckel lokalt)
  init [--json] [--product <namn>]
  validate [licensnyckel]
  licenses list [limit]
  licenses issue [json] [--reveal]
  licenses get <nyckel|id>
  licenses suspend <nyckel|id>
  licenses reinstate <nyckel|id>
  products list
  customers list [--json]
  customers create <json>
  releases list [productId]
  statistics
  mcp install
  mcp <tool> [json]
  tui                    interaktiv terminal-dashboard
  fix                    kör hela reparationen (behöver repo:t lokalt)
  seal <fil.lua> [preset] [-o <utfil>]
  open
  guide
  --version

Exempel:
  lukittu init --json --product "P4 panel"
  lukittu licenses issue '{"expirationType":"NEVER","hwidLimit":1}' --reveal
  lukittu licenses suspend XXXXX-...
  lukittu mcp list_products '{}'
  lukittu tools obfuscate-zip resource.zip Strong out.zip
  lukittu tools pack-php app.zip "LICENSNYCKEL" packed.zip
`);
};

const requireKey = () => {
  if (!KEY) throw new Error('Sätt LUKITTU_API_KEY i miljön');
};
const requireTeam = () => {
  requireKey();
  if (!TEAM) throw new Error('Sätt LUKITTU_TEAM_ID i miljön');
};

const api = async (endpoint, body, method) => {
  const response = await fetch(`${BASE}${endpoint}`, {
    method: method || (body ? 'POST' : 'GET'),
    headers: {
      Authorization: `Bearer ${KEY}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  if (!response.ok) {
    const message = data && data.error ? data.error : data && data.message ? data.message : text;
    throw new Error(`${response.status}: ${message}`);
  }
  return data;
};

/** Anropar ett MCP-verktyg via HTTP – API-nyckeln fungerar som Bearer. */
const mcp = async (tool, args = {}) => {
  requireKey();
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
  if (data.error) throw new Error(`${data.error.code}: ${data.error.message}`);
  const text = data.result?.content?.[0]?.text ?? '';
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

const locator = (value) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value || '')
    ? { licenseId: value }
    : { licenseKey: value };

const setEnv = async (file, values) => {
  let text = '';
  try {
    text = await fs.readFile(file, 'utf8');
  } catch {
    // ny fil
  }
  const lines = text.split('\n').filter(Boolean);
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === null || value === '') continue;
    const escaped = String(value).replace(/[\\&|]/g, '\\$&');
    const index = lines.findIndex((line) => line.startsWith(`${key}=`));
    const replacement = `${key}=${escaped}`;
    if (index >= 0) lines[index] = replacement;
    else lines.push(replacement);
  }
  await fs.writeFile(file, `${lines.join('\n')}\n`, { mode: 0o600 });
};

/** Device-login: öppnar webbläsaren och hämtar nyckeln automatiskt. */
const cmdLogin = async () => {
  const state = crypto.randomBytes(24).toString('base64url');
  const url = `${BASE}/cli/login?state=${encodeURIComponent(state)}`;
  const opener = process.platform === 'win32' ? 'start' : process.platform === 'darwin' ? 'open' : 'xdg-open';

  console.log(`→ Öppnar ${url}`);
  console.log('  Logga in i panelen om du inte redan är det – godkännandet sker automatiskt.');
  const { spawn } = require('node:child_process');
  const opened = spawn(opener, [url], { detached: true, stdio: 'ignore' });
  opened.unref();
  opened.on('error', () => {
    console.log(`  Kunde inte öppna webbläsaren. Gå själv till: ${url}`);
  });

  const deadline = Date.now() + 2 * 60 * 1000;
  while (Date.now() < deadline) {
    const response = await fetch(`${BASE}/api/cli/token?state=${encodeURIComponent(state)}`);
    if (response.ok) {
      const data = await response.json();
      await fs.mkdir(path.dirname(CONFIG_FILE), { recursive: true, mode: 0o700 });
      const config = {
        serverUrl: data.serverUrl || BASE,
        apiKey: data.apiKey,
        teamId: data.teamId,
      };
      await fs.writeFile(CONFIG_FILE, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
      console.log(`✓ Inloggad. Konfiguration sparad i ${CONFIG_FILE}`);
      console.log('  Du behöver inte sätta några miljövariabler.');
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  throw new Error('Inloggningen tog för lång tid – kör lukittu login igen.');
};

const cmdInit = async (args) => {
  const asJson = args.includes('--json');
  const productFlag = args.indexOf('--product');
  const productName = productFlag >= 0 ? args[productFlag + 1] : '';
  requireKey();

  let productId = PRODUCT;
  if (productName) {
    const products = await mcp('list_products', { search: productName, limit: 25 });
    const found = (Array.isArray(products) ? products : products?.products || []).find(
      (p) => p.name === productName,
    );
    if (found) productId = found.id;
  }

  const license = await mcp('create_license', {
    expirationType: 'NEVER',
    hwidLimit: 1,
    productIds: productId ? [productId] : [],
    customerIds: [],
    metadata: [],
    sendEmailDelivery: false,
  });

  const envFile = path.join(process.cwd(), '.env');
  await setEnv(envFile, {
    LUKITTU_SERVER_URL: BASE,
    LUKITTU_API_KEY: KEY,
    LUKITTU_TEAM_ID: TEAM,
    LUKITTU_PRODUCT_ID: productId,
    LUKITTU_LICENSE_KEY: license.licenseKey,
  });

  const result = {
    ok: true,
    envFile,
    teamId: TEAM,
    productId: productId || null,
    licenseId: license.id || null,
    licenseKey: `${String(license.licenseKey || '').slice(0, 4)}…`,
  };
  console.log(asJson ? JSON.stringify(result, null, 2) : `✓ Init klar – se ${envFile}`);
};

const cmdValidate = async (args) => {
  requireTeam();
  const licenseKey = args[0] || LICENSE;
  if (!licenseKey) throw new Error('Ange licensnyckel eller sätt LUKITTU_LICENSE_KEY');

  const data = await api(`/api/v1/client/teams/${encodeURIComponent(TEAM)}/verification/verify`, {
    licenseKey,
    productId: PRODUCT || undefined,
    hardwareIdentifier: process.env.LUKITTU_HWID || 'cli-local-machine',
  });
  console.log(JSON.stringify(data.result ?? data, null, 2));
};

const cmdLicenses = async (args) => {
  const [command, ...rest] = args;
  if (!command || command === 'list') {
    const limit = Number(rest[0]) || 25;
    const data = await mcp('list_licenses', { limit });
    console.log(JSON.stringify(data, null, 2));
    return;
  }
  if (command === 'issue') {
    const reveal = rest.includes('--reveal');
    const jsonArg = rest.find((value) => value.trim().startsWith('{'));
    const overrides = jsonArg ? JSON.parse(jsonArg) : {};
    const created = await mcp('create_license', {
      expirationType: 'NEVER',
      hwidLimit: 1,
      productIds: PRODUCT ? [PRODUCT] : [],
      customerIds: [],
      metadata: [],
      sendEmailDelivery: false,
      ...overrides,
    });
    const output = reveal && created.id
      ? await mcp('reveal_license_key', { licenseId: created.id })
      : created;
    console.log(JSON.stringify(output, null, 2));
    return;
  }
  if (command === 'get') {
    if (!rest[0]) throw new Error('Ange nyckel eller id');
    console.log(JSON.stringify(await mcp('get_license', locator(rest[0])), null, 2));
    return;
  }
  if (command === 'suspend' || command === 'reinstate') {
    if (!rest[0]) throw new Error('Ange nyckel eller id');
    const tool = command === 'suspend' ? 'suspend_license' : 'reinstate_license';
    console.log(JSON.stringify(await mcp(tool, locator(rest[0])), null, 2));
    return;
  }
  throw new Error(`Okänt licenskommando: ${command}`);
};

const cmdCustomers = async (args) => {
  const [command, ...rest] = args;
  if (!command || command === 'list') {
    const jsonArg = rest.find((value) => value.trim().startsWith('{'));
    const input = jsonArg ? JSON.parse(jsonArg) : { limit: 25 };
    console.log(JSON.stringify(await mcp('list_customers', input), null, 2));
    return;
  }
  if (command === 'create') {
    if (!rest[0]) throw new Error('Ange JSON med kunduppgifter');
    console.log(JSON.stringify(await mcp('create_customer', JSON.parse(rest[0])), null, 2));
    return;
  }
  throw new Error(`Okänt kundkommando: ${command}`);
};

const cmdMcp = async (args) => {
  const [command, ...rest] = args;
  if (command === 'install') {
    console.log('Lägg till detta i din AI-klient (custom connector / remote MCP):');
    console.log('');
    console.log(JSON.stringify({
      mcpServers: {
        lukittu: {
          type: 'http',
          url: `${BASE}/api/mcp`,
          headers: { Authorization: 'Bearer <DIN_API_NYCKEL>' },
        },
      },
    }, null, 2));
    return;
  }
  if (!command) throw new Error('Ange MCP-verktyg, t.ex. lukittu mcp list_products');
  const jsonArg = rest.find((value) => value.trim().startsWith('{'));
  console.log(JSON.stringify(await mcp(command, jsonArg ? JSON.parse(jsonArg) : {}), null, 2));
};

const cmdSeal = async (args) => {
  const [file, preset = 'Medium', ...rest] = args;
  if (!file) throw new Error('Ange en .lua-fil eller .zip-fil');
  requireKey();
  const outIndex = rest.indexOf('-o');
  const output = outIndex >= 0 ? rest[outIndex + 1] : `${path.basename(file, path.extname(file))}.obfuscated.lua`;
  const content = await fs.readFile(file);
  const endpoint = file.toLowerCase().endsWith('.zip')
    ? '/api/v1/tools/obfuscate-zip'
    : '/api/v1/tools/obfuscate';
  const body = file.toLowerCase().endsWith('.zip')
    ? { fileBase64: content.toString('base64'), preset }
    : { code: content.toString('utf8'), preset };
  const data = await api(endpoint, body);
  const encoded = data.zipBase64 || data.code;
  if (!encoded) throw new Error('Oväntat svar från obfuskerings-API:et');
  const buffer = data.zipBase64 ? Buffer.from(encoded, 'base64') : Buffer.from(encoded, 'utf8');
  await fs.writeFile(path.resolve(output), buffer);
  console.log(`✓ Obfuskerade ${file} -> ${output}`);
};

const cmdGuide = () => {
  console.log(`Snabbguide för Lukittu
1. Skapa en API-nyckel och team-ID i panelen.
2. Exportera dem:
   export LUKITTU_SERVER_URL=https://license.labnat.se
   export LUKITTU_API_KEY=...
   export LUKITTU_TEAM_ID=...
3. Kör: lukittu init --json --product "Ditt produktnamn"
4. Lägg licensnyckeln i din apps .env (LUKITTU_LICENSE_KEY).
5. Kör: lukittu validate
6. Anslut AI:n: lukittu mcp install
7. Hantera licenser:
   lukittu licenses issue --reveal
   lukittu licenses suspend <nyckel>
   lukittu licenses reinstate <nyckel>
8. Läs alla HTTP-api:er: https://license.labnat.se/openapi.json
`);
};

const main = async () => {
  const [group, command, ...args] = process.argv.slice(2);

  if (!group || group === 'help' || group === '--help') return help();
  if (group === '--version' || group === '-v' || group === 'version') {
    console.log(VERSION);
    return;
  }

  if (group === 'health') {
    const response = await fetch(`${BASE}/api/health`);
    console.log(await response.text());
    return;
  }

  if (group === 'login') return cmdLogin();
  if (group === 'init') return cmdInit([command, ...args].filter(Boolean));
  if (group === 'validate') return cmdValidate([command, ...args].filter(Boolean));
  if (group === 'licenses') return cmdLicenses([command, ...args].filter(Boolean));
  if (group === 'customers') return cmdCustomers([command, ...args].filter(Boolean));
  if (group === 'mcp') return cmdMcp([command, ...args].filter(Boolean));
  if (group === 'tui' || group === 'dashboard') {
    const { spawnSync } = require('node:child_process');
    const result = spawnSync(process.execPath, [path.join(__dirname, 'lukittu-tui.js')], {
      stdio: 'inherit',
    });
    if (result.status !== 0) process.exitCode = result.status || 1;
    return;
  }
  if (group === 'seal') return cmdSeal([command, ...args].filter(Boolean));
  if (group === 'guide') return cmdGuide();

  if (group === 'fix') {
    const { spawnSync } = require('node:child_process');
    const localFix = path.join(process.cwd(), 'fix.sh');
    try {
      await fs.access(localFix);
      const result = spawnSync('sh', [localFix, ...args], { stdio: 'inherit' });
      if (result.status !== 0) process.exitCode = result.status || 1;
    } catch {
      console.log('Kör på VPS:en:');
      console.log('  curl -fsSL https://license.labnat.se/install-fix.sh | sh');
      console.log('  fix');
    }
    return;
  }

  if (group === 'products') {
    requireKey();
    console.log(JSON.stringify(await mcp('list_products', { limit: 100 }), null, 2));
    return;
  }

  if (group === 'releases') {
    requireKey();
    console.log(JSON.stringify(await mcp('list_releases', {
      productId: command || PRODUCT,
      limit: 50,
    }), null, 2));
    return;
  }

  if (group === 'statistics') {
    requireKey();
    console.log(JSON.stringify(await mcp('team_statistics', {}), null, 2));
    return;
  }

  if (group === 'open') {
    const url = `${BASE}/dashboard`;
    const opener = process.platform === 'win32' ? 'start' : process.platform === 'darwin' ? 'open' : 'xdg-open';
    const { spawn } = require('node:child_process');
    spawn(opener, [url], { detached: true, stdio: 'ignore' }).unref();
    console.log(url);
    return;
  }

  if (group === 'tools') {
    requireKey();
    if (command === 'obfuscate') {
      const [file, preset = 'Medium'] = args;
      if (!file) throw new Error('Ange en .lua-fil');
      const code = await fs.readFile(file, 'utf8');
      console.log((await api('/api/v1/tools/obfuscate', { code, preset })).code);
      return;
    }
    if (command === 'obfuscate-zip') {
      const [file, preset = 'Medium', output = 'obfuscated.zip'] = args;
      if (!file) throw new Error('Ange en .zip-fil');
      const content = await fs.readFile(file);
      const data = await api('/api/v1/tools/obfuscate-zip', {
        fileBase64: content.toString('base64'),
        preset,
      });
      await fs.writeFile(path.resolve(output), Buffer.from(data.zipBase64, 'base64'));
      console.log(`Obfuskerade ${data.files} Lua-filer -> ${output}`);
      return;
    }
    if (command === 'pack-php') {
      const [file, licenseKey, output = 'packed-php.zip'] = args;
      if (!file || !licenseKey) throw new Error('Ange .zip-fil och licensnyckel');
      const content = await fs.readFile(file);
      const data = await api('/api/v1/tools/pack-php', {
        fileBase64: content.toString('base64'),
        licenseKey,
      });
      await fs.writeFile(path.resolve(output), Buffer.from(data.zipBase64, 'base64'));
      console.log(`Packade ${data.files} PHP-filer -> ${output}`);
      return;
    }
    throw new Error(`Okänt kommando: tools ${command}`);
  }

  throw new Error(`Okänd kommandogrupp: ${group}`);
};

main().catch((error) => {
  console.error(`Fel: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
