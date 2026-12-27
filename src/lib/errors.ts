/** Every refusal the commerce layer can give. Codes are stable: clients rely on them. */
export type ErrorCode =
  | "UNAUTHENTICATED"
  | "INVALID_INPUT"
  | "EMAIL_TAKEN"
  | "RATE_LIMITED"
  | "NOT_FOUND"
  | "ALLERGEN_CONFLICT"
  | "ALLERGEN_UNKNOWN"
  | "DIET_CONFLICT"
  | "RESTAURANT_CLOSED"
  | "OUT_OF_DELIVERY_AREA"
  | "CART_RESTAURANT_CONFLICT"
  | "CART_EMPTY"
  | "OVER_BUDGET"
  | "CONFIRMATION_INVALID"
  | "CONFIRMATION_EXPIRED"
  | "CONFIRMATION_USED"
  | "CART_CHANGED"
  | "SECOND_CONFIRMATION_REQUIRED"
  | "CANNOT_CANCEL"
  | "INTERNAL";

const HTTP_STATUS: Partial<Record<ErrorCode, number>> = {
  UNAUTHENTICATED: 401,
  INVALID_INPUT: 400,
  ALLERGEN_UNKNOWN: 400,
  NOT_FOUND: 404,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

export class CommerceError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "CommerceError";
  }

  get httpStatus(): number {
    return HTTP_STATUS[this.code] ?? 409;
  }

  toJSON() {
    return { code: this.code, message: this.message, details: this.details };
  }
}
