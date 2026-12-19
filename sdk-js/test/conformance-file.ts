import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { EvaluationContext, EvaluationResult, FlagConfig } from '../src/index';

export interface HashVector { input: string; seed: number; expected: number; hex: string }
export interface BucketCase { flagKey: string; userKey: string; expected: number }
export interface EvaluationCase {
  name: string;
  flagKey?: string;
  flag: FlagConfig | null;
  context: EvaluationContext;
  fallback?: boolean;
  expected: EvaluationResult;
}
export interface ConformanceFile {
  version: number;
  hash: { vectors: HashVector[]; buckets: BucketCase[] };
  cases: EvaluationCase[];
}

const path = fileURLToPath(new URL('../../conformance/cases.json', import.meta.url));
export const conformance: ConformanceFile = JSON.parse(readFileSync(path, 'utf8'));
