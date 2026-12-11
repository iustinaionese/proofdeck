/** A replayed run met a request that was never recorded. */
export class MissingRecordingError extends Error {
  constructor(
    message: string,
    readonly key: string,
  ) {
    super(message);
  }
}

/**
 * A failure that retrying cannot fix: no key, a rejected key, no credit, no endpoint
 * that meets the routing rules, a malformed request. The run stops.
 */
export class FatalGatewayError extends Error {}

/** The model answered, but with nothing usable: empty content, cut off, or not JSON. Nothing is recorded. */
export class EmptyAnswerError extends Error {}
