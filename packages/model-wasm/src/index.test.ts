import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME } from './index';

describe('model-wasm package', () => {
  it('is wired into the workspace', () => {
    expect(PACKAGE_NAME).toBe('@lf-local/model-wasm');
  });
});
