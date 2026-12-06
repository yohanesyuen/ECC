'use strict';

/**
 * Antigravity Plugin Manifest Generator
 *
 * Generates valid Antigravity plugin.json declaring the ECC plugin.
 */

function buildAntigravityPluginManifest(options = {}) {
  const pkg = require('../../package.json');
  const version = options.version || pkg.version;
  const manifest = {
    name: 'ecc',
    displayName: 'ECC',
    description: 'ECC - The Agent Harness Operating System for Antigravity',
    version,
    author: {
      name: 'Affaan Mustafa',
      url: 'https://x.com/affaanmustafa',
    },
    homepage: 'https://ecc.tools',
    repository: 'https://github.com/affaan-m/ECC',
    license: pkg.license || 'MIT',
    keywords: [
      'antigravity',
      'agy',
      'agents',
      'skills',
      'hooks',
      'rules',
      'tdd',
      'code-review',
      'security',
    ],
  };

  if (typeof options.logo === 'string' && options.logo.trim()) {
    manifest.logo = options.logo.trim();
  }

  return manifest;
}

module.exports = {
  buildAntigravityPluginManifest,
};
