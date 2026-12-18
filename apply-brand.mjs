import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [target, option, extra] = process.argv.slice(2);
assert.ok(target && !extra && (!option || option === '--restore'), 'Usage: node apply-brand.mjs PLUGIN_DIRECTORY [--restore]');
const root = await realpath(resolve(target));
const packageRoot = fileURLToPath(new URL('.', import.meta.url));
const backup = join(packageRoot, 'backup-' + hash(root).slice(0, 16));
const delta = JSON.parse(await readFile(new URL('brand-delta.json', import.meta.url), 'utf8'));
const files = delta.textFiles;
assert.ok(Array.isArray(files) && files.includes('package.json'), 'Missing text file manifest');
assert.ok(typeof delta.version === 'string' && delta.version.length, 'Missing version');
const binaryFiles = delta.binaryFiles;
assert.ok(binaryFiles['relayhub-brand.mjs'], 'Missing brand payload');
const removedFiles = delta.removedFiles ?? {};

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function readOptional(path) {
  try { return await readFile(path); }
  catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function checkedPath(name) {
  assert.ok(typeof name === 'string' && name.length && !name.includes('\\') &&
    name.split('/').every(part => part && part !== '.' && part !== '..' && !part.includes(':')), 'Invalid file name');
  const path = join(root, name);
  const parent = await realpath(dirname(path));
  assert.equal(relative(root, join(parent, basename(path))).replaceAll('\\', '/'), name, 'Unexpected file location');
  const actual = await realpath(path).catch(error => {
    if (error.code === 'ENOENT') return path;
    throw error;
  });
  assert.equal(relative(root, actual).replaceAll('\\', '/'), name, 'Unexpected file location');
  return path;
}

async function replaceFile(path, bytes) {
  if (bytes === null) {
    await rm(path);
    return;
  }
  const temp = path + '.' + randomUUID() + '.tmp';
  await writeFile(temp, bytes, { flag: 'wx' });
  try { await rename(temp, path); }
  finally { await rm(temp, { force: true }); }
}

const planned = [];
for (const name of files) {
  const path = await checkedPath(name);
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
  assert.ok(!files.includes(name), 'Duplicate file entry');
  const path = await checkedPath(name);
  const current = await readOptional(path);
  const actualHash = current === null ? null : hash(current);
  assert.equal(actualHash, option ? hashes.after : hashes.before, name + ' differs from the expected version');
  const payload = hashes.payload;
  assert.ok(payload === name || payload === 'assets/' + name, 'Unexpected payload location');
  const bytes = await readFile(new URL(payload, import.meta.url));
  assert.equal(hash(bytes), hashes.after, name + ' payload verification failed');
  let next = bytes;
  if (option) {
    next = hashes.before === null ? null : await readFile(join(backup, name));
    assert.equal(next === null ? null : hash(next), hashes.before, name + ' backup differs');
  }
  planned.push({ path, name, current, next });
}

for (const [name, before] of Object.entries(removedFiles)) {
  assert.ok(!files.includes(name) && !Object.hasOwn(binaryFiles, name), 'Duplicate retired file');
  const path = await checkedPath(name);
  const current = await readOptional(path);
  if (option) {
    assert.equal(current, null, name + ' already exists');
    const saved = await readFile(join(backup, name));
    assert.equal(hash(saved), before, name + ' backup differs');
    planned.push({ path, name, current, next: saved });
  } else {
    assert.equal(current === null ? null : hash(current), before, name + ' differs from the expected version');
    planned.push({ path, name, current, next: null });
  }
}

const lockPath = join(root, '.relayhub-update.lock');
const lock = await open(lockPath, 'wx');
try {
  if (!option) {
    for (const { name, current } of planned) {
      if (current === null) continue;
      const saved = join(backup, name);
      await mkdir(dirname(saved), { recursive: true });
      await writeFile(saved, current, { flag: 'wx' }).catch(async error => {
        if (error.code !== 'EEXIST') throw error;
        assert.deepEqual(await readFile(saved), current, name + ' backup differs');
      });
    }
  }
  for (const { path, name, current } of planned) {
    assert.deepEqual(await readOptional(path), current, name + ' changed during verification');
  }

  const applied = [];
  try {
    for (const entry of planned) {
      await replaceFile(entry.path, entry.next);
      applied.push(entry);
    }
  } catch (error) {
    for (const { path, current } of applied.reverse()) await replaceFile(path, current);
    throw error;
  }
} finally {
  await lock.close();
  await rm(lockPath);
}
console.log(option ? 'Restored ' + delta.baseVersion : 'Applied ' + delta.version + ' update');
console.log('Backup: ' + backup);
