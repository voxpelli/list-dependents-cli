/* eslint-disable n/no-unsupported-features/node-builtins, mocha/no-global-tests, mocha/no-top-level-hooks, n/no-sync, security/detect-non-literal-fs-filename, unicorn/no-await-expression-member, no-console -- isolated Node test uses temporary paths, module mocks, and captured diagnostics */
import assert from 'node:assert/strict';
import { chmod, lstat, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { after, mock, test } from 'node:test';

import { ndjsonOutput, ndjsonParse } from '../lib/utils/ndjson.js';

let fetched = [];
let fetchError;
let writeError;
let fetchOptions;

mock.module('list-dependents', {
  exports: {
    async * fetchEcosystemDependents (name, options) {
      fetchOptions = { name, options };
      yield * fetched;
      if (fetchError) throw fetchError;
    },
  },
});

mock.module('../lib/utils/ndjson.js', {
  exports: {
    ndjsonParse,
    async ndjsonOutput (source, output) {
      return ndjsonOutput(source, writeError ? directory : output);
    },
  },
});

const { list } = await import('../lib/commands/list.js');
const directory = await mkdtemp(path.join(os.tmpdir(), 'list-recovery-test-'));
after(async () => rm(directory, { recursive: true, force: true }));

const meta = { pkg: { name: 'list-dependents-cli', version: '1.0.0' } };
const parent = { parentName: 'list-dependents' };
const lines = async file => (await readFile(file, 'utf8')).trim().split('\n').map(line => JSON.parse(line));

test('failed resumed fetch saves merged data and a safely quoted command with its options', async () => {
  const output = path.join(directory, "space ' output.ndjson");
  const partial = output + '.partial';
  await writeFile(partial, '{"name":"previous"}\n');
  fetched = [{ name: 'new' }];
  fetchError = new Error('fetch failed');
  const messages = [];
  const originalError = console.error;
  console.error = message => messages.push(message);
  try {
    await assert.rejects(list.run([
      '--quiet', '--include-pkg', '--include-historic', '--field', "a'b", '--field=-name',
      '--precision', '0', '--max-pages', '2', '--max-age=-10',
      '--min-downloads', '0', '-i', partial, '-o', output, '--', 'example',
    ], meta, parent), /fetch failed/);
  } finally {
    console.error = originalError;
  }
  assert.deepEqual(await lines(partial), [{ name: 'previous' }, { name: 'new' }]);
  assert.equal(fetchOptions.options.minDownloadsLastMonth, 0);
  assert.equal(fetchOptions.options.skipPkg, false);
  if (process.platform !== 'win32') {
    const prefix = 'To resume in a POSIX shell, run: ';
    const command = messages.find(message => message.startsWith(prefix)).slice(prefix.length);
    const result = spawnSync('/bin/sh', ['-c', `set -- ${command}\nprintf '%s\\n' "$@"`], { encoding: 'utf8' });
    assert.equal(result.status, 0);
    assert.deepEqual(result.stdout.trim().split('\n'), [
      'list-dependents', 'list', '--quiet', '--include-historic', '--include-pkg', "--field=a'b", '--field=-name',
      '--precision=0', '--max-pages=2', '--max-age=-10', '--min-downloads=0',
      '-i', partial, '-o', output, '--', 'example',
    ]);
  }
});

test('successful fetch atomically replaces output and removes stale checkpoint', async () => {
  const output = path.join(directory, 'success.ndjson');
  await writeFile(output + '.partial', '{"name":"old"}\n');
  fetched = [{ name: 'fresh' }];
  fetchError = undefined;
  await list.run(['--quiet', '-i', output + '.partial', '-o', output, 'example'], meta, parent);
  assert.deepEqual(await lines(output), [{ name: 'fresh' }]);
  await assert.rejects(readFile(output + '.partial'), { code: 'ENOENT' });
});

test('preserves existing output and checkpoint permissions', { skip: process.platform === 'win32' }, async () => {
  const output = path.join(directory, 'private.ndjson');
  const partial = output + '.partial';
  await writeFile(output, '{"name":"old"}\n');
  await writeFile(partial, '{"name":"previous"}\n');
  await chmod(output, 0o600);
  await chmod(partial, 0o640);
  fetched = [{ name: 'new' }];
  fetchError = new Error('fetch failed');
  const originalError = console.error;
  console.error = () => {};
  try {
    await assert.rejects(list.run(['--quiet', '-i', partial, '-o', output, 'example'], meta, parent), /fetch failed/);
  } finally {
    console.error = originalError;
  }
  assert.equal((await stat(partial)).mode & 0o777, 0o640);
  fetchError = undefined;
  await list.run(['--quiet', '-i', partial, '-o', output, 'example'], meta, parent);
  assert.equal((await stat(output)).mode & 0o777, 0o600);
});

test('updates symlink targets, including chains and missing targets', { skip: process.platform === 'win32' }, async () => {
  const targetDir = path.join(directory, 'targets');
  await mkdir(targetDir);
  const output = path.join(directory, 'linked.ndjson');
  const target = path.join(targetDir, 'output.ndjson');
  const intermediate = path.join(targetDir, 'intermediate.ndjson');
  await writeFile(target, '{"name":"old"}\n');
  await chmod(target, 0o600);
  await symlink('output.ndjson', intermediate);
  await symlink(path.relative(directory, intermediate), output);
  fetched = [{ name: 'fresh' }];
  fetchError = undefined;
  await list.run(['--quiet', '-i', target, '-o', output, 'example'], meta, parent);
  assert.equal((await lstat(output)).isSymbolicLink(), true);
  assert.equal((await lstat(intermediate)).isSymbolicLink(), true);
  assert.deepEqual(await lines(target), [{ name: 'fresh' }]);
  assert.equal((await stat(target)).mode & 0o777, 0o600);

  const partial = output + '.partial';
  const missingTarget = path.join(targetDir, 'new-checkpoint.ndjson');
  await symlink(path.relative(directory, missingTarget), partial);
  fetchError = new Error('fetch failed');
  const originalError = console.error;
  console.error = () => {};
  try {
    await assert.rejects(list.run(['--quiet', '-i', target, '-o', output, 'example'], meta, parent), /fetch failed/);
  } finally {
    console.error = originalError;
  }
  assert.equal((await lstat(partial)).isSymbolicLink(), true);
  assert.deepEqual(await lines(missingTarget), [{ name: 'fresh' }]);
  await chmod(missingTarget, 0o600);
  fetched = [{ name: 'later' }];
  console.error = () => {};
  try {
    await assert.rejects(list.run(['--quiet', '-i', partial, '-o', output, 'example'], meta, parent), /fetch failed/);
  } finally {
    console.error = originalError;
  }
  assert.equal((await lstat(partial)).isSymbolicLink(), true);
  assert.equal((await stat(missingTarget)).mode & 0o777, 0o600);
  assert.deepEqual(await lines(missingTarget), [{ name: 'fresh' }, { name: 'later' }]);
});

test('rejects symlink loops without replacing the link', { skip: process.platform === 'win32' }, async () => {
  const output = path.join(directory, 'loop.ndjson');
  const input = path.join(directory, 'loop-input.ndjson');
  await writeFile(input, '{"name":"old"}\n');
  await symlink('loop.ndjson', output);
  fetched = [{ name: 'fresh' }];
  fetchError = undefined;
  await assert.rejects(list.run(['--quiet', '-i', input, '-o', output, 'example'], meta, parent), /Too many symbolic links/);
  assert.equal((await lstat(output)).isSymbolicLink(), true);
});

test('resolves relative targets through symlinked parent directories', { skip: process.platform === 'win32' }, async () => {
  const root = path.join(directory, 'real-parent');
  const nested = path.join(root, 'nested');
  const alias = path.join(directory, 'parent-alias');
  const target = path.join(root, 'output.ndjson');
  const output = path.join(alias, 'output-link.ndjson');
  await mkdir(nested, { recursive: true });
  await writeFile(target, '{"name":"old"}\n');
  await symlink(nested, alias);
  await symlink('../output.ndjson', path.join(nested, 'output-link.ndjson'));
  fetched = [{ name: 'fresh' }];
  fetchError = undefined;
  await list.run(['--quiet', '-i', target, '-o', output, 'example'], meta, parent);
  assert.equal((await lstat(output)).isSymbolicLink(), true);
  assert.deepEqual(await lines(target), [{ name: 'fresh' }]);
});

test('a failed fetch awaits the complete checkpoint before returning', async () => {
  const output = path.join(directory, 'large.ndjson');
  const partial = output + '.partial';
  await writeFile(partial, '{"name":"previous"}\n');
  fetched = Array.from({ length: 2000 }, (_, index) => ({ name: `package-${index}` }));
  fetchError = new Error('fetch failed');
  const originalError = console.error;
  console.error = () => {};
  try {
    await assert.rejects(list.run(['--quiet', '-i', partial, '-o', output, 'example'], meta, parent), /fetch failed/);
  } finally {
    console.error = originalError;
  }
  const records = await lines(partial);
  assert.equal(records.length, 2001);
  assert.equal(records.at(-1).name, 'package-1999');
});

test('asynchronous snapshot write failure preserves the prior checkpoint', async () => {
  const output = path.join(directory, 'write-error.ndjson');
  const partial = output + '.partial';
  await writeFile(partial, '{"name":"previous"}\n');
  fetched = [{ name: 'new' }];
  fetchError = new Error('fetch failed');
  writeError = true;
  try {
    await assert.rejects(list.run(['--quiet', '-i', partial, '-o', output, 'example'], meta, parent), error => {
      assert.equal(error.message, 'Failed to save partial data after fetch error');
      assert.ok(['EISDIR', 'EACCES', 'EPERM'].includes(error.errors[1].code));
      return true;
    });
  } finally {
    writeError = undefined;
  }
  assert.deepEqual(await lines(partial), [{ name: 'previous' }]);
  assert.equal((await readdir(directory)).some(name => name.startsWith('.list-dependents-')), false);
});

test('asynchronous final output failure preserves existing files', async () => {
  const output = path.join(directory, 'final-error.ndjson');
  const partial = output + '.partial';
  await writeFile(output, '{"name":"output"}\n');
  await writeFile(partial, '{"name":"checkpoint"}\n');
  fetched = [{ name: 'new' }];
  fetchError = undefined;
  writeError = true;
  try {
    await assert.rejects(list.run(['--quiet', '-i', partial, '-o', output, 'example'], meta, parent));
  } finally {
    writeError = undefined;
  }
  assert.deepEqual(await lines(output), [{ name: 'output' }]);
  assert.deepEqual(await lines(partial), [{ name: 'checkpoint' }]);
});
