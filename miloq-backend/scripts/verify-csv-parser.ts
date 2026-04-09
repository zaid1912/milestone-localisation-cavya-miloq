import { FileValidationService } from '../src/files/file-validation.service';

const service = new FileValidationService();

interface Case {
  name: string;
  csv: string;
  expectedSegmentCount: number;
  expectedFirstSource?: string;
  expectedFirstTarget?: string;
  shouldThrow?: boolean;
}

const cases: Case[] = [
  {
    name: 'No header, 3 rows',
    csv: 'Hello,Hola\nGoodbye,Adiós\nThank you,Gracias',
    expectedSegmentCount: 3,
    expectedFirstSource: 'Hello',
    expectedFirstTarget: 'Hola',
  },
  {
    name: 'With header (source,target)',
    csv: 'source,target\nHello,Hola\nGoodbye,Adiós',
    expectedSegmentCount: 2,
    expectedFirstSource: 'Hello',
    expectedFirstTarget: 'Hola',
  },
  {
    name: 'With language-name header',
    csv: 'English,Spanish\nHello,Hola\nGoodbye,Adiós',
    expectedSegmentCount: 2,
    expectedFirstSource: 'Hello',
    expectedFirstTarget: 'Hola',
  },
  {
    name: 'Quoted fields with embedded commas',
    csv: '"Hello, world","Hola, mundo"\n"Goodbye","Adiós"',
    expectedSegmentCount: 2,
    expectedFirstSource: 'Hello, world',
    expectedFirstTarget: 'Hola, mundo',
  },
  {
    name: 'UTF-8 BOM',
    csv: '\uFEFFsource,target\nHello,Hola',
    expectedSegmentCount: 1,
    expectedFirstSource: 'Hello',
    expectedFirstTarget: 'Hola',
  },
  {
    name: 'Empty source rows skipped',
    csv: 'Hello,Hola\n,Empty source\nGoodbye,Adiós',
    expectedSegmentCount: 2,
    expectedFirstSource: 'Hello',
  },
  {
    name: 'Empty target allowed',
    csv: 'Hello,Hola\nUntranslated,\nGoodbye,Adiós',
    expectedSegmentCount: 3,
  },
  {
    name: 'More than 2 columns - extras ignored',
    csv: 'Hello,Hola,comment1\nGoodbye,Adiós,comment2',
    expectedSegmentCount: 2,
    expectedFirstSource: 'Hello',
    expectedFirstTarget: 'Hola',
  },
  {
    name: 'Empty CSV throws',
    csv: '',
    expectedSegmentCount: 0,
    shouldThrow: true,
  },
  {
    name: 'Only empty-source rows throws',
    csv: ',Hola\n,Adiós',
    expectedSegmentCount: 0,
    shouldThrow: true,
  },
];

let passed = 0;
let failed = 0;

for (const c of cases) {
  try {
    const result = service.parseCSVForBilingual(c.csv, 'English', 'Spanish');

    if (c.shouldThrow) {
      console.log(
        `FAIL ${c.name}: expected to throw, got ${result.segments.length} segments`,
      );
      failed++;
      continue;
    }

    if (result.segments.length !== c.expectedSegmentCount) {
      console.log(
        `FAIL ${c.name}: expected ${c.expectedSegmentCount} segments, got ${result.segments.length}`,
      );
      failed++;
      continue;
    }

    if (
      c.expectedFirstSource &&
      result.segments[0].sourceText !== c.expectedFirstSource
    ) {
      console.log(
        `FAIL ${c.name}: expected first source "${c.expectedFirstSource}", got "${result.segments[0].sourceText}"`,
      );
      failed++;
      continue;
    }

    if (
      c.expectedFirstTarget &&
      result.segments[0].targetText !== c.expectedFirstTarget
    ) {
      console.log(
        `FAIL ${c.name}: expected first target "${c.expectedFirstTarget}", got "${result.segments[0].targetText}"`,
      );
      failed++;
      continue;
    }

    // Verify segmentId is sequential starting from 1
    let segmentIdOk = true;
    for (let i = 0; i < result.segments.length; i++) {
      if (result.segments[i].segmentId !== String(i + 1)) {
        console.log(
          `FAIL ${c.name}: segment[${i}].segmentId expected "${i + 1}", got "${result.segments[i].segmentId}"`,
        );
        failed++;
        segmentIdOk = false;
        break;
      }
    }
    if (!segmentIdOk) continue;

    // Verify languages are passed through
    if (
      result.sourceLanguage !== 'English' ||
      result.targetLanguage !== 'Spanish'
    ) {
      console.log(`FAIL ${c.name}: language pass-through failed`);
      failed++;
      continue;
    }

    console.log(`PASS ${c.name}`);
    passed++;
  } catch (err) {
    if (c.shouldThrow) {
      console.log(
        `PASS ${c.name} (threw as expected: ${(err as Error).message})`,
      );
      passed++;
    } else {
      console.log(
        `FAIL ${c.name}: unexpected throw: ${(err as Error).message}`,
      );
      failed++;
    }
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
