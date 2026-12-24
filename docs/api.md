# API

## `parseRecords(text: string): GenbankRecord[]`

One `GenbankRecord` per `LOCUS` line, in file order. Text with no `LOCUS` line
gives an empty array.

| `GenbankRecord` field | Type       |                                                    |
| --------------------- | ---------- | -------------------------------------------------- |
| `refName`             | `string`   | the `VERSION` accession, else the `LOCUS` name     |
| `length`              | `number`   | the length on the `LOCUS` line                     |
| `circular`            | `boolean`  | whether the `LOCUS` line says `circular`           |
| `featureLines`        | `string[]` | the feature table's lines, for `parseFeatureTable` |
| `sequenceLines`       | `string[]` | the `ORIGIN` lines, for `recordSequence`           |

- A `VERSION` that does not start with the record's `ACCESSION`, as Ensembl's
  `IR64-1-1`, or is Geneious's internal `urn.local...`, does not name it.
- A name a file repeats takes `_2`, `_3` in file order, so `refName` is unique
  within the file. SnapGene names every export `Exported`.
- Prokka writes a contig name too long for its column straight into the length,
  as in `NODE_3_length_3306_cov_210.9876543306 bp`. The number of `ORIGIN`
  bases, else the end of the `source` feature, says which trailing digits are
  the length.

## `recordSequence(record: GenbankRecord): string`

The record's bases, uppercased. Throws for a record with no `ORIGIN` sequence,
which is how NCBI serves a large record unless asked for "GenBank (full)"
(`rettype=gbwithparts`).

## `parseFeatureTable(lines: string[]): FeatureEntry[]`

The table's entries, flat and in file order.

| `FeatureEntry` field | Type                    |                                  |
| -------------------- | ----------------------- | -------------------------------- |
| `key`                | `string`                | `gene`, `CDS`, `misc_feature`    |
| `location`           | `string`                | as written, wrapped lines joined |
| `qualifiers`         | `Map<string, string[]>` | every value of each qualifier    |

- A qualifier with no value, such as `/pseudo`, has the value `'true'`.
- Values wrapped over several lines join with a space, and `/translation` with
  none, as does a value cut inside a word at column 80, as Biopython writes. A
  doubled quote inside a quoted value reads as one quote.

## `featureSpans(entry, refName: string, length: number, circular: boolean): Span[]`

A `FeatureEntry`'s location as spans on its record: `parseLocation` followed by
`placeSpans`. Pass the `refName`, `length` and `circular` of its record. A
location wholly on another entry gives an empty array.

On a circular record, `join(901..1000,1..200)` is one span from 900 to 1200,
running past the record's `length`. An `order()` and a feature with a
`/trans_splicing` qualifier are left as written, since their pieces need not be
contiguous.

| `Span` field | Type      |                    |
| ------------ | --------- | ------------------ |
| `start`      | `number`  | 0-based, inclusive |
| `end`        | `number`  | 0-based, exclusive |
| `strand`     | `1 \| -1` |                    |

## `parseLocation(location: string, refName?: string): Span[]`

The spans of an INSDC location such as `complement(join(10..20,30..>40))`, in
transcription order, so a minus-strand feature's spans descend.

- A location with a part that does not read, such as the obsolete `one-of()`,
  gives an empty array.
- Partial markers (`<`, `>`) are dropped. They are in the entry's `location`.
- `40^41`, a site between two bases, covers both. `102.110`, one base somewhere
  in a range, covers the range.
- `gap()` is skipped, and so is a span on another entry (`J00194.1:100..202`). A
  span naming `refName`, with or without its version, is kept.

## `placeSpans(spans: Span[], length: number, wraps: boolean): Span[]`

Merges abutting spans, and when `wraps`, carries the spans after a circular
origin past `length`. It wraps at most once, and only when the spans meet at the
origin, `join(a..length,1..b)`, or that shortens the feature. When not `wraps`,
a span written end first, `901..200`, is cut into `901..length` and `1..200`. A
feature with spans on both strands is returned as written.
