import {readFileSync, writeFileSync, rmSync} from 'node:fs';

const [apiUrl, tokenFile] = process.argv.slice(2);
const extensionDir = new URL('../src/extension/', import.meta.url);
const manifestFile = new URL('manifest.json', extensionDir);
const configFile = new URL('aws-config.local.json', extensionDir);
const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
const lambdaHost = /^https:\/\/[a-z0-9]+\.lambda-url\.[a-z0-9-]+\.on\.aws\/\*$/;
manifest.host_permissions = manifest.host_permissions.filter(host => !lambdaHost.test(host));

if (apiUrl === 'None') {
  rmSync(configFile, {force: true});
} else {
  const origin = new URL(apiUrl).origin;
  if (!lambdaHost.test(origin + '/*')) throw new Error('Unexpected Lambda URL');
  const token = readFileSync(tokenFile, 'utf8').trim();
  manifest.host_permissions.push(origin + '/*');
  writeFileSync(configFile, JSON.stringify({origin, token}), {mode: 0o600});
}
writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
