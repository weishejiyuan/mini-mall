export const SERVICE_ERROR_CODES = [
  'STOCK',
  'INACTIVE',
  'VALIDATION',
  'CONFLICT',
  'NOT_FOUND',
] as const;

export type ServiceErrorCode = (typeof SERVICE_ERROR_CODES)[number];

export class ServiceError extends Error {
  readonly code: ServiceErrorCode;
  readonly fieldErrors?: Record<string, string>;

  constructor(
    code: ServiceErrorCode,
    message: string,
    options?: { fieldErrors?: Record<string, string>; cause?: unknown },
  ) {
    super(message, options?.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'ServiceError';
    this.code = code;
    this.fieldErrors = options?.fieldErrors;
  }
}
