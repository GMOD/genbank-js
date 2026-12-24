import type { FeatureEntry } from './records.ts'

export interface Span {
  start: number
  end: number
  strand: 1 | -1
}

const OPERATOR = /(complement|join|order|bond)\(/y
const GAP = /gap\([^)]*\)/y
const SPAN = /([^\s,():]+:)?[<>]?(\d+)(?:(\.\.|\^|\.)[<>]?(\d+))?/y

function isOwn(accession: string, refName: string) {
  return accession === refName || accession === refName.replace(/\.\d+$/, '')
}

function matchAt(regex: RegExp, text: string, pos: number) {
  regex.lastIndex = pos
  return regex.exec(text)
}

/**
 * An INSDC location's spans, 0-based half-open, in transcription order. Partial
 * markers drop; a span on another entry and `gap()` are skipped. A location with
 * a part that does not read gives no spans, rather than those ahead of it.
 */
export function parseLocation(location: string, refName = '') {
  const text = location.replaceAll(/\s/g, '')
  let pos = 0

  function expression(): Span[] {
    const operator = matchAt(OPERATOR, text, pos)
    const gap = operator ? undefined : matchAt(GAP, text, pos)
    const span = operator || gap ? undefined : matchAt(SPAN, text, pos)
    if (operator) {
      pos = OPERATOR.lastIndex
      const spans = expression()
      while (text[pos] === ',') {
        pos++
        spans.push(...expression())
      }
      pos++
      return operator[1] === 'complement'
        ? spans
            .toReversed()
            .map(s => ({ ...s, strand: s.strand === 1 ? -1 : 1 }))
        : spans
    } else if (gap) {
      pos = GAP.lastIndex
      return []
    } else if (span) {
      pos = SPAN.lastIndex
      const [, remote, from, , to] = span
      const start = Number(from) - 1
      return remote && !isOwn(remote.slice(0, -1), refName)
        ? []
        : [{ start, end: to === undefined ? start + 1 : Number(to), strand: 1 }]
    } else {
      return []
    }
  }

  const spans = expression()
  return pos >= text.length ? spans : []
}

function extent(spans: Span[]) {
  return (
    Math.max(...spans.map(s => s.end)) - Math.min(...spans.map(s => s.start))
  )
}

function merged(spans: Span[]) {
  const out: Span[] = []
  for (const s of spans) {
    const last = out.at(-1)
    if (last?.end === s.start) {
      last.end = s.end
    } else {
      out.push({ ...s })
    }
  }
  return out
}

function wrappedOnce(written: Span[], length: number) {
  const closed = written.map(s =>
    s.end <= s.start ? { ...s, end: s.end + length } : s,
  )
  const descent = closed.findIndex(
    (s, i) => s.start < (closed[i - 1]?.start ?? -Infinity),
  )
  const shifted = closed.map((s, i) =>
    descent > 0 && i >= descent
      ? { ...s, start: s.start + length, end: s.end + length }
      : s,
  )
  const abuts =
    closed[descent - 1]?.end === length && closed[descent]?.start === 0
  return abuts || extent(shifted) < extent(closed) ? shifted : closed
}

/** A span written end first, `901..200`, as the pieces either side of the origin */
function splitAtOrigin(written: Span[], length: number) {
  return written.flatMap(s =>
    s.end <= s.start
      ? [
          { ...s, end: length },
          { ...s, start: 0 },
        ].filter(piece => piece.start < piece.end)
      : s,
  )
}

/**
 * Same-strand spans with abutting ones merged. When `wraps`, a span starting
 * before the one ahead of it crosses the origin into virtual coordinates
 * (`join(a..L,1..b)` is one span a..L+b), once, and only if the two meet at the
 * origin or that shortens the feature. Otherwise a span written end first is cut
 * there. Spans on both strands are returned as written.
 */
export function placeSpans(spans: Span[], length: number, wraps: boolean) {
  if (new Set(spans.map(s => s.strand)).size > 1) {
    return spans
  }
  const minus = spans[0]?.strand === -1
  const written = minus ? spans.toReversed() : spans
  const placed = merged(
    wraps ? wrappedOnce(written, length) : splitAtOrigin(written, length),
  )
  return minus ? placed.toReversed() : placed
}

/**
 * A feature's spans, its location parsed and placed on the record: on a circular
 * record a join across the origin is one span past the record's end, except in
 * an `order()` or a trans-spliced feature, whose pieces need not be contiguous.
 */
export function featureSpans(
  { location, qualifiers }: FeatureEntry,
  refName: string,
  length: number,
  circular: boolean,
) {
  return placeSpans(
    parseLocation(location, refName),
    length,
    circular &&
      !location.includes('order(') &&
      !qualifiers.has('trans_splicing'),
  )
}
