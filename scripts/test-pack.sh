#!/usr/bin/env bash
# Smoke-test the published artifact shape by packing and importing.
#
# `pnpm test` runs against src/, so it can't see package.json's entry-point
# map at all. A missing "main"/"types" (which breaks consumers on TypeScript's
# node10 moduleResolution, since that mode ignores "exports" entirely) or an
# "exports" target that never made it into the tarball both ship green and
# only fail once installed downstream. This script:
#   1. `npm pack`s the package
#   2. installs the tarball into a scratch dir
#   3. asserts every advertised entry point exists in the tarball
#   4. imports `@gmod/genbank` through both the ESM and CJS entry points and
#      parses a record's name, features and sequence

set -euo pipefail

PKG_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SCRATCH="$(mktemp -d)"
trap 'rm -rf "$SCRATCH"' EXIT

cd "$PKG_DIR"
TARBALL="$(npm pack --silent --pack-destination "$SCRATCH")"

cd "$SCRATCH"
cat >package.json <<'JSON'
{
  "name": "genbank-pack-test",
  "version": "0.0.0",
  "private": true,
  "type": "module"
}
JSON
npm install --silent --no-audit --no-fund "./$TARBALL" >/dev/null

cat >entrypoints.mjs <<'JS'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = 'node_modules/@gmod/genbank'
const pkg = JSON.parse(readFileSync(`${root}/package.json`, 'utf8'))
const entries = {
  main: pkg.main,
  'exports.import': pkg.exports?.import,
  'exports.require': pkg.exports?.require,
}
for (const [field, value] of Object.entries(entries)) {
  if (!value) {
    throw new Error(`package.json has no "${field}"`)
  }
  if (!existsSync(resolve(root, value))) {
    throw new Error(`"${field}" points at ${value}, missing from the tarball`)
  }
  // there is no "types" field: tsc picks up the .d.ts sitting next to each
  // entry point, so that adjacency is what has to hold
  const declaration = value.replace(/\.js$/, '.d.ts')
  if (!existsSync(resolve(root, declaration))) {
    throw new Error(`no ${declaration} next to the "${field}" entry`)
  }
}
console.log('entry points ok')
JS

cat >smoke.mjs <<'JS'
import * as genbank from '@gmod/genbank'
import { check } from './check.mjs'
check(genbank, 'esm')
JS

cat >smoke.cjs <<'JS'
const genbank = require('@gmod/genbank')
import('./check.mjs').then(({ check }) => {
  check(genbank, 'cjs')
})
JS

cat >check.mjs <<'JS'
const text = `LOCUS       pTEST                     20 bp    DNA     circular SYN 01-JAN-2024
VERSION     pTEST.1
FEATURES             Location/Qualifiers
     CDS             join(16..20,1..5)
                     /gene="abcA"
ORIGIN
        1 atgaaacccg ggtttaaata
//
`

export function check(genbank, label) {
  const [record] = genbank.parseRecords(text)
  const [entry] = genbank.parseFeatureTable(record.featureLines)
  const actual = JSON.stringify([
    record.refName,
    genbank.recordSequence(record),
    entry.qualifiers.get('gene'),
    genbank.featureSpans(entry, record.refName, record.length, record.circular),
  ])
  const expected = JSON.stringify([
    'pTEST.1',
    'ATGAAACCCGGGTTTAAATA',
    ['abcA'],
    [{ start: 15, end: 25, strand: 1 }],
  ])
  if (actual !== expected) {
    throw new Error(`${label}: got ${actual}, wanted ${expected}`)
  }
  console.log(`${label}: ok`)
}
JS

node entrypoints.mjs
node smoke.mjs
node smoke.cjs
