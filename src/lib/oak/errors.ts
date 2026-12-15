export type OakErrorCode = 'not_configured' | 'unauthorised' | 'not_found' | 'rate_limited' | 'rejected' | 'upstream' | 'timeout' | 'network' | 'bad_format';

export class OakError extends Error {
  constructor(public code: OakErrorCode, message: string, public retryable = false) {
    super(message);
    this.name = 'OakError';
  }
}
