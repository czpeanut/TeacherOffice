import { describe, expect, it } from 'vitest';
import { RECOMMENDED_PACKS_BY_SUBJECT } from '@lectern/model';
import { PACK_LABELS, SUBJECT_LABELS } from './labels.js';

describe('web labels', () => {
  it('provides labels for every subject and recommended pack', () => {
    for (const [subject, packs] of Object.entries(RECOMMENDED_PACKS_BY_SUBJECT)) {
      expect(SUBJECT_LABELS[subject as keyof typeof SUBJECT_LABELS]).toBeTruthy();
      for (const pack of packs) {
        expect(PACK_LABELS[pack].name).toBeTruthy();
      }
    }
  });
});
