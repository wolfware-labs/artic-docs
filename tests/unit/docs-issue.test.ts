import { describe, expect, test } from 'vitest';
import { issueNumber } from '../../scripts/lib/docs-issue.mjs';

describe('issueNumber', () => {
  test.each([
    ['7', 7],
    ['417', 417],
    ['2147483647', 2147483647],
  ])('accepts %j', (text, expected) => {
    expect(issueNumber(text)).toBe(expected);
  });

  test.each([
    [''],
    ['0'],
    ['007'],
    ['+7'],
    ['-1'],
    ['7.0'],
    ['1e3'],
    [' 7'],
    ['7\n'],
    ['7x'],
    ['2147483648'],
    ['Object'],
    ['{"a":1}'],
    ['[7]'],
  ])('rejects %j and names it', (text) => {
    expect(() => issueNumber(text)).toThrow(JSON.stringify(text));
  });

  test.each([[undefined], [null]])('rejects %s', (value) => {
    expect(() => issueNumber(value as unknown as string)).toThrow(/issue number/i);
  });
});
