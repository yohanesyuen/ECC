'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { createManifestInstallPlan } = require('../../scripts/lib/install/plan');
const { applyInstallPlan } = require('../../scripts/lib/install/apply');
const { withHookConsent } = require('../../scripts/lib/install/hook-consent');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ecc-agy-native-'));
const installHome = path.join(root, 'install-home');
const loaderHome = path.join(root, 'loader-home');
fs.mkdirSync(installHome);
fs.mkdirSync(loaderHome);

function buildIsolatedEnv(homeDir) {
  // Only pass filesystem locations owned by this test; never inherit authentication.
  return {
    PATH: process.env.PATH,
    HOME: homeDir,
    USERPROFILE: homeDir,
    XDG_CONFIG_HOME: path.join(homeDir, '.config'),
    XDG_DATA_HOME: path.join(homeDir, '.local', 'share'),
    XDG_CACHE_HOME: path.join(homeDir, '.cache'),
    ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot, APPDATA: homeDir, LOCALAPPDATA: homeDir } : {}),
  };
}

function parseSemver(raw) {
  const match = String(raw || '').trim().match(/^(\d+)\.(\d+)\.(\d+)/);
  return match ? match.slice(1).map(Number) : null;
}

function isAtLeastVersion(version, minimum) {
  if (!version) return false;
  for (let i = 0; i < minimum.length; i += 1) {
    if (version[i] !== minimum[i]) return version[i] > minimum[i];
  }
  return true;
}

function agy(args, homeDir = loaderHome) {
  return spawnSync('agy', args, { env: buildIsolatedEnv(homeDir), cwd: root, encoding: 'utf8', timeout: 15000 });
}

function checked(args, homeDir = loaderHome) {
  const result = agy(args, homeDir);
  assert.strictEqual(result.status, 0, result.error?.message || result.stderr || result.stdout);
  return result.stdout;
}

try {
  const version = agy(['--version']);
  const detectedVersion = version.stdout ? version.stdout.trim() : '';
  const parsedVersion = version.status === 0 ? parseSemver(detectedVersion) : null;
  if (version.error?.code === 'ENOENT' || (version.status === 0 && !isAtLeastVersion(parsedVersion, [1, 3, 5]))) {
    console.log(`SKIP: native plugin validation requires installed agy >= 1.3.5 (found ${detectedVersion || 'none'}); no download attempted.`);
    console.log('Results: Passed: 0, Failed: 0');
  } else {
    assert.strictEqual(version.status, 0, version.error?.message || version.stderr);
    const plan = withHookConsent(createManifestInstallPlan({
      sourceRoot: path.resolve(__dirname, '../..'),
      profileId: 'core',
      target: 'antigravity-home',
      projectRoot: path.join(root, 'workspace'),
      homeDir: installHome,
    }), 'enabled');
    applyInstallPlan(plan);
    assert.ok(fs.existsSync(path.join(plan.targetRoot, 'plugin.json')));

    const validationReport = JSON.parse(checked(['plugin', 'validate', '--json', plan.targetRoot]));
    const errors = (validationReport.findings || []).filter(finding => finding.severity === 'error');
    assert.deepStrictEqual(errors, [], `Expected zero validation errors: ${JSON.stringify(errors)}`);
    assert.ok(validationReport.components.rules > 0, 'Native validator must load adapted ECC rules');
    assert.ok(validationReport.components.agents > 0, 'Native validator must load adapted ECC agents');
    assert.ok(validationReport.components.skills > 0, 'Native validator must load ECC skills');
    assert.ok(validationReport.components.hooks > 0, 'Native validator must load ECC hooks');
    assert.ok(validationReport.components.mcpServers > 0, 'Native validator must load ECC MCP servers');

    const directListed = JSON.parse(checked(['plugin', 'list', '--json'], installHome));
    const directPlugin = directListed.find(entry => entry.name === 'ecc');
    assert.ok(directPlugin, 'Native CLI must discover ECC directly under ~/.gemini/config/plugins/ecc');
    assert.ok(Array.isArray(directPlugin.rules) && directPlugin.rules.length > 0, 'Direct discovery must register ECC rules');
    assert.ok(Array.isArray(directPlugin.agents) && directPlugin.agents.length > 0, 'Direct discovery must register ECC agents');
    assert.ok(directPlugin.hooks.includes('ecc-guard'), 'Direct discovery must register lifecycle hooks');
    assert.ok(directPlugin.mcpServers.includes('ecc-memory'), 'Direct discovery must register ECC memory');

    checked(['plugin', 'install', plan.targetRoot], loaderHome);
    const listed = JSON.parse(checked(['plugin', 'list', '--json'], loaderHome));
    const plugin = listed.find(entry => entry.name === 'ecc');
    assert.ok(plugin, 'Native CLI must discover ECC after explicit local import');
    assert.ok(plugin.hooks.includes('ecc-guard'), 'Native importer must register lifecycle hooks');
    assert.ok(plugin.mcpServers.includes('ecc-memory'), 'Native importer must register ECC memory');
    console.log(`PASS: agy ${detectedVersion} validates, discovers directly, and imports the generated ECC plugin in disposable HOMEs.`);
    console.log('NOT CHECKED: authenticated tool execution, Stop execution, and automatic IDE discovery.');
    console.log('Results: Passed: 1, Failed: 0');
  }
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
