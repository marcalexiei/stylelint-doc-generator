/** A problem the user can fix, reported without a stack trace. */
export class UserError extends Error {
  override readonly name = 'UserError';

  /** List several problems under one message. */
  static list(message: string, problems: ReadonlyArray<string>): UserError {
    return new UserError([message, ...problems.map((problem) => `  - ${problem}`)].join('\n'));
  }
}
