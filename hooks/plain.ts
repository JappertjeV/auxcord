/** An error whose message is written for the person. */
export class Plain extends Error {
  constructor(
    message: string,
    readonly kind: 'signed-out' | 'no-device' | 'limit' | 'other' = 'other',
  ) {
    super(message)
  }
}
