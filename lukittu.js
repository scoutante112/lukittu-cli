#!/usr/bin/env node
'use strict';

/**
 * Tunt CLI för Lukittu. Inga paket – bara node:s standardbibliotek.
 *
 *   LUKITTU_SERVER_URL=https://license.example.com \
 *   LUKITTU_API_KEY=... \
 *   LUKITTU_TEAM_ID=... \
 *   node bin/lukittu.js licenses list
 */

const fs = require('node:fs/promises');
const path = require('node:path');

const VERSION = '1.0.0';
const BASE = (process.env.LUKITTU_SERVER_URL || 'http://localhost:3000').replace(/\/+$/, '');
const KEY = process.env.LUKITTU_API_KEY || '';
const TEAM = process.env.LUKITTU_TEAM_ID || '';

const help = () => {
  console.log(`Lukittu CLI

Miljö:
  LUKITTU_SERVER_URL  Serverns URL (standard: http://localhost:3000)
  LUKITTU_API_KEY     Team-API-nyckel (Bearer)
  LUKITTU_TEAM_ID     Team-ID (för licenses)

Kommandon:
  health
  licenses list
  licenses create [json] [--reveal]
  tools obfuscate <fil.lua> [preset]
  tools obfuscate-zip <fil.zip> [preset] [ut.zip]
  tools pack-php <fil.zip> <licensnyckel> [ut.zip]

Preset: Minify | Weak | Medium | Strong (standard: Medium)
`);
};

const requireKey = () => {
  if (!KEY) throw new Error('Sätt LUKITTU_API_KEY i miljön');
};

const api = async (endpoint, body) => {
  const response = await fetch(`${BASE}${endpoint}`, {
    method: body ? 'POST' : 'GET',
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

  if (group === 'licenses') {
    requireKey();
    if (!TEAM) throw new Error('Sätt LUKITTU_TEAM_ID i miljön');

    if (command === 'list') {
      const data = await api(`/api/v1/dev/teams/${encodeURIComponent(TEAM)}/licenses`);
      console.log(JSON.stringify(data.data ?? data, null, 2));
      return;
    }

    if (command === 'create') {
      const reveal = args.includes('--reveal');
      const jsonArg = args.find((arg) => arg.trim().startsWith('{'));
      const defaults = {
        expirationType: 'NEVER',
        expirationStart: null,
        expirationDate: null,
        expirationDays: null,
        suspended: false,
        productIds: [],
        customerIds: [],
        hwidLimit: null,
        ipLimit: null,
        metadata: [],
        sendEmailDelivery: false,
      };
      const overrides = jsonArg ? JSON.parse(jsonArg) : {};
      const data = await api(
        `/api/v1/dev/teams/${encodeURIComponent(TEAM)}/licenses`,
        { ...defaults, ...overrides },
      );
      const license = data.data ?? data;
      if (!reveal && typeof license.licenseKey === 'string') {
        license.licenseKey = `${license.licenseKey.slice(0, 4)}••••MASKERAD`;
      }
      console.log(JSON.stringify(license, null, 2));
      if (!reveal) {
        console.error('Nyckeln är maskerad. Lägg till --reveal för att visa hela nyckeln.');
      }
      return;
    }

    throw new Error('Okänt kommando: licenses ' + command);
  }

  if (group === 'tools') {
    requireKey();

    if (command === 'obfuscate') {
      const [file, preset = 'Medium'] = args;
      if (!file) throw new Error('Ange en .lua-fil');
      const code = await fs.readFile(file, 'utf8');
      const result = await api('/api/v1/tools/obfuscate', { code, preset });
      console.log(result.code);
      return;
    }

    if (command === 'obfuscate-zip') {
      const [file, preset = 'Medium', output = 'obfuscated.zip'] = args;
      if (!file) throw new Error('Ange en .zip-fil');
      const content = await fs.readFile(file);
      const result = await api('/api/v1/tools/obfuscate-zip', {
        fileBase64: content.toString('base64'),
        preset,
      });
      await fs.writeFile(path.resolve(output), Buffer.from(result.zipBase64, 'base64'));
      console.log(`Obfuskerade ${result.files} Lua-filer -> ${output}`);
      return;
    }

    if (command === 'pack-php') {
      const [file, licenseKey, output = 'packed-php.zip'] = args;
      if (!file || !licenseKey) throw new Error('Ange .zip-fil och licensnyckel');
      const content = await fs.readFile(file);
      const result = await api('/api/v1/tools/pack-php', {
        fileBase64: content.toString('base64'),
        licenseKey,
      });
      await fs.writeFile(path.resolve(output), Buffer.from(result.zipBase64, 'base64'));
      console.log(`Packade ${result.files} PHP-filer -> ${output}`);
      return;
    }

    throw new Error('Okänt kommando: tools ' + command);
  }

  throw new Error(`Okänd kommandogrupp: ${group}`);
};

main().catch((error) => {
  console.error(`Fel: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
