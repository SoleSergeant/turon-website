import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// framer-motion is 41 KB: it must come with the pages that move, not with every visit, and those
// pages must go through animatedPage() or they ignore the visitor's "reduce motion" setting.

const SRC = fileURLToPath(new URL('../src', import.meta.url));
const APP = join(SRC, 'App.tsx');
const read = (f: string) => readFileSync(f, 'utf8');

function resolve(from: string, spec: string): string | null {
  const base = spec.startsWith('@/') ? join(SRC, spec.slice(2)) : spec.startsWith('.') ? join(dirname(from), spec) : null;
  if (!base) return null;
  return [base, `${base}.tsx`, `${base}.ts`, join(base, 'index.ts'), join(base, 'index.tsx')].find(f => /\.tsx?$/.test(f) && existsSync(f)) ?? null;
}

/** Does this file load framer-motion, itself or through what it imports (not through lazy imports)? */
function moves(file: string, seen = new Set<string>()): boolean {
  if (seen.has(file)) return false;
  seen.add(file);
  for (const m of read(file).matchAll(/^(?:import|export)\s(?!type\s)(?:[^'";]*?from\s*)?['"]([^'"]+)['"]/gm)) {
    if (m[1] === 'framer-motion') return true;
    const next = resolve(file, m[1]);
    if (next && moves(next, seen)) return true;
  }
  return false;
}

test('the app itself does not load framer-motion', () => {
  assert.equal(moves(APP), false);
});

test('every page that uses framer-motion goes through animatedPage()', () => {
  const pages = [...read(APP).matchAll(/^const (\w+) = (lazy|animatedPage)\(\(\) => import\(["']([^"']+)["']\)\);/gm)];
  assert.ok(pages.length > 80, `found only ${pages.length} pages`);
  const wrong = pages.filter(([, , how, path]) => (how === 'animatedPage') !== moves(resolve(APP, path)!));
  assert.deepEqual(wrong.map(p => p[1]), []);
});
