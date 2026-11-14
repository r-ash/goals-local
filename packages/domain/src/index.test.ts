import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME } from './index';

describe('domain package', () => {
  it('is wired into the workspace', () => {
    expect(PACKAGE_NAME).toBe('@lf-local/domain');
  });
});
