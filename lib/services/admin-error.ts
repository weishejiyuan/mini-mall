export type AdminServiceErrorCode = 'VALIDATION' | 'NOT_FOUND' | 'CONFLICT';

export class AdminServiceError extends Error {
  readonly code: AdminServiceErrorCode;
  readonly fieldErrors?: Record<string, string>;

  constructor(
    code: AdminServiceErrorCode,
    message: string,
    options?: { fieldErrors?: Record<string, string> },
  ) {
    super(message);
    this.name = 'AdminServiceError';
    this.code = code;
    if (options?.fieldErrors) {
      this.fieldErrors = options.fieldErrors;
    }
  }
}
