import fs from 'node:fs'

import { describe, expect, test } from 'vitest'

import {
  featureSpans,
  parseFeatureTable,
  parseRecords,
  recordSequence,
} from '../src/index.ts'

function read(file: string) {
  return fs.readFileSync(`test/data/${file}`, 'utf8')
}

function records(file: string) {
  return parseRecords(read(file))
}

function table(record: { featureLines: string[] } | undefined) {
  return parseFeatureTable(record?.featureLines ?? [])
}

describe('records', () => {
  test('one per LOCUS, named by VERSION else by LOCUS name', () => {
    expect(
      records('two_records.gbk').map(r => [r.refName, r.length, r.circular]),
    ).toEqual([
      ['contig_1', 120, false],
      ['pTEST.1', 60, true],
    ])
  })

  test('CRLF line endings read the same', () => {
    const text = read('two_records.gbk')
    expect(parseRecords(text.replaceAll('\n', '\r\n'))).toEqual(
      parseRecords(text),
    )
  })

  test('a repeated name takes a suffix', () => {
    expect(records('edge_cases.gbk').map(r => r.refName)).toEqual([
      'x.1',
      'Exported',
      'Exported_2',
    ])
  })

  test('a suffix a file already uses is passed over', () => {
    const text = ['a', 'a_2', 'a', 'a']
      .map(name => `LOCUS       ${name}  10 bp    DNA     linear\n//\n`)
      .join('')
    expect(parseRecords(text).map(r => r.refName)).toEqual([
      'a',
      'a_2',
      'a_3',
      'a_4',
    ])
  })

  test.each([
    ['Geneious', 'urn.local...j6-83tb8rk', 'urn.local...j6-83tb8rk', 'chr'],
    ['Ensembl', 'chromosome:R64-1-1:I:1:230218:1', 'IR64-1-1', 'chr'],
    ['SnapGene', '.', '.', 'chr'],
    ['JBrowse export', 'a_long_contig.1', 'a_long_contig.1', 'a_long_contig.1'],
    ['a VERSION with no ACCESSION', '', 'x.1', 'x.1'],
  ])(
    '%s: VERSION names a record only as its accession',
    (_, acc, version, name) => {
      const [record] = parseRecords(
        `LOCUS       chr  10 bp    DNA     linear\nACCESSION   ${acc}\nVERSION     ${version}\n//\n`,
      )
      expect(record?.refName).toBe(name)
    },
  )

  test('text with no LOCUS line has no records', () => {
    expect(parseRecords('>chr1\nACGT\n')).toEqual([])
  })
})

describe('a contig name Prokka ran into the LOCUS length', () => {
  const name = 'NODE_3_length_3306_cov_210.987654'
  const text = read('prokka_spades_contig.gbk')

  test('splits by the number of ORIGIN bases', () => {
    const [record] = parseRecords(text)
    expect([record?.refName, record?.length]).toEqual([name, 3306])
  })

  test('with no ORIGIN, splits by the source span', () => {
    const [record] = parseRecords(text.replace(/^ORIGIN[\s\S]*(?=^\/\/)/m, ''))
    expect([record?.refName, record?.length]).toEqual([name, 3306])
  })
})

describe('sequence', () => {
  test('is the ORIGIN bases, uppercased', () => {
    const [chromosome, plasmid] = records('two_records.gbk').map(recordSequence)
    expect(chromosome).toHaveLength(120)
    expect(chromosome?.slice(0, 12)).toBe('GCTAAAGACAAT')
    expect(chromosome?.slice(58, 62)).toBe('CGCT')
    expect(plasmid).toHaveLength(60)
  })

  test('throws for a record listing CONTIG pieces, which keeps its features', () => {
    const [record] = records('contig_only.gb')
    expect(table(record).map(e => e.key)).toEqual(['source', 'gene'])
    expect(() => recordSequence(record!)).toThrow(
      /NZ_CP000001\.1.*no ORIGIN sequence.*rettype=gbwithparts/,
    )
  })
})

describe('feature table', () => {
  const [chromosome, plasmid] = records('two_records.gbk')

  test('entries keep the file’s order, keys and locations', () => {
    expect(table(chromosome).map(e => [e.key, e.location])).toEqual([
      ['source', '1..120'],
      ['gene', '10..90'],
      ['mRNA', 'join(10..30,50..90)'],
      ['CDS', 'join(15..30,50..80)'],
      ['gene', 'complement(100..118)'],
      ['CDS', 'complement(<100..>118)'],
      ['misc_feature', 'order(1..5,7..9)'],
      ['repeat_region', 'J00194.1:1..10'],
      ['misc_binding', '40^41'],
      ['misc_feature', '95'],
    ])
  })

  test('wrapped values join with a space, a /translation with none', () => {
    const { qualifiers } = table(chromosome)[3]!
    expect(qualifiers.get('note')).toEqual([
      'a note long enough that the writer wrapped it onto a second line',
    ])
    expect(qualifiers.get('translation')).toEqual(['MKVLAAGILVPRSW'])
  })

  test('quoted, unquoted, doubled-quote and valueless qualifiers', () => {
    const entries = table(chromosome)
    expect(entries[3]!.qualifiers.get('codon_start')).toEqual(['1'])
    expect(entries[5]!.qualifiers.get('pseudo')).toEqual(['true'])
    expect(entries.at(-1)!.qualifiers.get('note')).toEqual(['He said "hi"'])
    expect(table(plasmid)[1]!.qualifiers.get('label')).toEqual(['wrapAround'])
  })

  test('a repeated qualifier keeps every value', () => {
    const [record] = records('prokka_spades_contig.gbk')
    const lsoB = table(record).find(
      e => e.qualifiers.get('gene')?.[0] === 'lsoB',
    )
    expect(lsoB?.qualifiers.get('inference')).toEqual([
      'ab initio prediction:Prodigal:v2.6',
      'similar to AA sequence:UniProtKB:Q7DKW4',
    ])
  })

  test('a wrapped line starting with a slash inside quotes is not a qualifier', () => {
    const [entry] = parseFeatureTable([
      '     gene            1..10',
      '                     /note="either',
      '                     /or"',
    ])
    expect([...entry!.qualifiers]).toEqual([['note', ['either /or']]])
  })

  test('a key with spaces in it, as Benchling writes', () => {
    const entries = parseFeatureTable([
      '     DNA binding domain      2344..2532',
      '     Peptide Si Purification 3352..3408',
      '     Exon 2     complement(join(1..5, 7..9))',
    ])
    expect(entries.map(e => [e.key, e.location])).toEqual([
      ['DNA binding domain', '2344..2532'],
      ['Peptide Si Purification', '3352..3408'],
      ['Exon 2', 'complement(join(1..5, 7..9))'],
    ])
  })

  test('a peptide antiSMASH cut inside a word joins with no space', () => {
    const [entry] = parseFeatureTable([
      '     CDS             1..9',
      '                     /leader_sequence="MGNNEEYFIDVNDLSIDVFDVVEQGGAVTALTADHGMPEVG',
      '                     A"',
    ])
    expect(entry?.qualifiers.get('leader_sequence')).toEqual([
      'MGNNEEYFIDVNDLSIDVFDVVEQGGAVTALTADHGMPEVGA',
    ])
  })

  test('a word left whole past the line width keeps the space after it', () => {
    const url = `https://example.org/${'a'.repeat(90)}`
    const [entry] = parseFeatureTable([
      '     gene            1..9',
      '                     /note="see',
      `                     ${url}`,
      '                     for more"',
    ])
    expect(entry?.qualifiers.get('note')).toEqual([`see ${url} for more`])
  })

  // NC_000913.3's fmt
  test('a word that fills an NCBI line keeps the space after it', () => {
    const [entry] = parseFeatureTable([
      '     CDS             1..9',
      '                     /product="10-formyltetrahydrofolate:L-methionyl-tRNA(fMet)',
      '                     N-formyltransferase"',
    ])
    expect(entry?.qualifiers.get('product')).toEqual([
      '10-formyltetrahydrofolate:L-methionyl-tRNA(fMet) N-formyltransferase',
    ])
  })

  test('a location wrapped over lines is joined, past a blank line', () => {
    const [record] = records('edge_cases.gbk')
    const entry = table(record).find(e => e.key === 'misc_RNA')
    expect(entry?.location).toBe(
      'join(complement(300..320),complement(700..720),complement(650..660))',
    )
  })
})

describe('featureSpans', () => {
  const [record] = records('edge_cases.gbk')
  const entries = table(record)

  function spansOf(name: string, value: string) {
    const entry = entries.find(e => e.qualifiers.get(name)?.[0] === value)!
    return featureSpans(entry, record!.refName, record!.length, true).map(s => [
      s.start,
      s.end,
      s.strand,
    ])
  }

  test('a join across the origin of a circle is one span past its end', () => {
    expect(spansOf('locus_tag', 'X_wrap')).toEqual([[900, 1200, 1]])
  })

  test('the same join on a linear record stays two spans', () => {
    expect(featureSpans(entries[1]!, 'x.1', 1000, false)).toHaveLength(2)
  })

  test('an order() and a trans-spliced feature are never wrapped', () => {
    expect(spansOf('note', 'ordered')).toEqual([
      [849, 860, 1],
      [819, 825, 1],
      [804, 808, 1],
    ])
    expect(spansOf('note', 'trans-spliced')).toEqual([
      [299, 320, -1],
      [699, 720, -1],
      [649, 660, -1],
    ])
  })

  test('spans naming the record’s own accession are kept', () => {
    expect(spansOf('note', 'own accession')).toEqual([
      [809, 820, 1],
      [829, 840, 1],
    ])
  })
})
