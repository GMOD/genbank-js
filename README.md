# genbank-js

![Build Status](https://img.shields.io/github/actions/workflow/status/GMOD/genbank-js/publish.yml?branch=main)

Parses GenBank flat files (`.gb`, `.gbk`, `.gbff`): the records in a file, each
record's feature table and sequence, and the INSDC locations its features are
written in. It has no dependencies.

## Install

```sh
npm install @gmod/genbank
```

## Usage

`parseRecords` takes the whole text of a file, already decompressed:

```js
import {
  featureSpans,
  parseFeatureTable,
  parseRecords,
  recordSequence,
} from '@gmod/genbank'

for (const record of parseRecords(text)) {
  const { refName, length, circular, featureLines } = record
  const sequence = recordSequence(record)
  for (const entry of parseFeatureTable(featureLines)) {
    const { key, qualifiers } = entry
    const spans = featureSpans(entry, refName, length, circular)
    // key         'CDS'
    // qualifiers  Map { 'gene' => ['abcA'], 'codon_start' => ['1'], ... }
    // spans       [{ start: 14, end: 30, strand: 1 },
    //              { start: 49, end: 80, strand: 1 }]
  }
}
```

A record's feature table and sequence are kept as lines until you ask for them,
so reading only the names and lengths of a file's records parses neither.

Coordinates are 0-based and half-open. Features come back flat, in file order.
GenBank does not say which gene a CDS belongs to except by the `/locus_tag` or
`/gene` they share, and this package leaves that grouping to you.

See [docs/api.md](docs/api.md) for each function, and for how it treats joins
across a circular record's origin, partial markers and malformed `LOCUS` lines.

## Academic Use

This package was written with funding from the [NHGRI](http://genome.gov) as
part of the [JBrowse](http://jbrowse.org) project. If you use it in an academic
project that you publish, please cite the most recent JBrowse paper, which will
be linked from [jbrowse.org](http://jbrowse.org).

## License

MIT © [Colin Diesh](https://github.com/cmdcolin)
