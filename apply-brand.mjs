import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [target, option, extra] = process.argv.slice(2);
assert.ok(target && !extra && (!option || option === '--restore'), 'Usage: node apply-brand.mjs PLUGIN_DIRECTORY [--restore]');
const root = await realpath(resolve(target));
const packageRoot = fileURLToPath(new URL('.', import.meta.url));
const backup = join(packageRoot, 'backup-' + hash(root).slice(0, 16));
const delta = JSON.parse(await readFile(new URL('brand-delta.json', import.meta.url), 'utf8'));
const modulePath = join(root, 'relayhub-brand.mjs');
const moduleBytes = await readFile(new URL('relayhub-brand.mjs', import.meta.url));
const files = ['service.mjs', 'page/ui.html', 'package.json', 'README.md', 'opencode.mjs', 'opencode2.mjs'];
const binaryFiles = delta.binaryFiles;

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function replaceFile(path, bytes) {
  const temp = path + '.' + randomUUID() + '.tmp';
  await writeFile(temp, bytes, { flag: 'wx' });
  try { await rename(temp, path); }
  finally { await rm(temp, { force: true }); }
}

const planned = [];
for (const name of files) {
  const path = await realpath(join(root, name));
  assert.equal(relative(root, path).replaceAll('\\', '/'), name, 'Unexpected file location');
  const current = await readFile(path);
  const text = current.toString('utf8').replaceAll('\r\n', '\n');
  const { before, after, edits } = delta[name];
  assert.equal(hash(text), option ? after : before, name + ' differs from the expected version');
  if (option) {
    const saved = await readFile(join(backup, name));
    assert.equal(hash(saved.toString('utf8').replaceAll('\r\n', '\n')), before, name + ' backup differs');
    planned.push({ path, name, current, next: saved });
  } else {
    const lines = text.split('\n');
    for (const [start, count, replacement] of [...edits].reverse()) lines.splice(start, count, ...replacement);
    const next = lines.join('\n');
    assert.equal(hash(next), after, name + ' update verification failed');
    planned.push({ path, name, current, next: Buffer.from(current.includes('\r\n') ? next.replaceAll('\n', '\r\n') : next) });
  }
}

for (const [name, hashes] of Object.entries(binaryFiles)) {
  const path = await realpath(join(root, name));
  assert.equal(relative(root, path).replaceAll('\\', '/'), name, 'Unexpected file location');
  const current = await readFile(path);
  assert.equal(hash(current), option ? hashes.after : hashes.before, name + ' differs from the expected version');
  const saved = join(backup, name);
  if (option) {
    const original = await readFile(saved);
    assert.equal(hash(original), hashes.before, name + ' backup differs');
    planned.push({ path, name, current, next: original });
  } else {
    const next = await readFile(new URL('assets/' + name, import.meta.url));
    assert.equal(hash(next), hashes.after, name + ' payload verification failed');
    planned.push({ path, name, current, next });
  }
}

if (option) {
  assert.deepEqual(await readFile(modulePath), moduleBytes, 'Brand module differs');
} else {
  for (const { name, current } of planned) {
    const saved = join(backup, name);
    await mkdir(dirname(saved), { recursive: true });
    await writeFile(saved, current, { flag: 'wx' }).catch(async error => {
      if (error.code !== 'EEXIST') throw error;
      assert.deepEqual(await readFile(saved), current, name + ' backup differs');
    });
  }
  await writeFile(modulePath, moduleBytes, { flag: 'wx' });
}

const applied = [];
try {
  for (const entry of planned) {
    await replaceFile(entry.path, entry.next);
    applied.push(entry);
  }
  if (option) await rm(modulePath);
} catch (error) {
  for (const { path, current } of applied.reverse()) await replaceFile(path, current);
  if (!option) await rm(modulePath, { force: true });
  throw error;
}
console.log(option ? 'Restored 0.3.32-rela.6' : 'Applied 1.2.32-relayhub brand update');
console.log('Backup: ' + backup);
