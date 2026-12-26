/** A problem the user can fix, reported without a stack trace. */
export class UserError extends Error {
  /**
   * @param {string} message
   * @param {string[]} [details]
   */
  constructor(message, details = []) {
    super([message, ...details.map(detail => `  - ${detail}`)].join("\n"));
    this.name = "UserError";
  }
}
