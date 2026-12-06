/** The most an issue number can be: GitHub's GraphQL `Int` is 32-bit. */
const MAX_ISSUE_NUMBER = 2147483647;

/**
 * Parses the issue number a dispatch carries. Only plain digits count, so a
 * missing value, `007`, `7.0`, `1e3` or JSON text never reaches a request.
 * @param {string | undefined | null} text
 * @returns {number}
 */
export function issueNumber(text) {
  if (typeof text !== 'string' || !/^[1-9][0-9]*$/.test(text) || Number(text) > MAX_ISSUE_NUMBER) {
    throw new Error(`Invalid issue number: ${JSON.stringify(text)}`);
  }
  return Number(text);
}
