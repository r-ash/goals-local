// Decode a Baseline with the TS implementation and re-encode it to stdout.
// Used by the importer's pytest to check TS-encoded bytes decode in Python.
// Run: node --experimental-strip-types packages/domain/scripts/reencode.ts <in.gz> > out.gz
import { readFileSync } from 'node:fs';
import { decodeBaseline, encodeBaseline } from '../src/baseline.ts';

const input = new Uint8Array(readFileSync(process.argv[2] as string));
process.stdout.write(encodeBaseline(decodeBaseline(input)));
