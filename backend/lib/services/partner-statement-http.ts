import { failure } from "@/lib/core/api-response";

const STATUS: Record<string, number> = {
  STATEMENT_MONTH_INVALID: 422,
  ORGANIZATION_NOT_FOUND: 404,
  PARTNER_FORBIDDEN: 403,
  PAYOUT_MONTH_NOT_CLOSED: 409,
  PAYOUT_NOTHING_TO_SETTLE: 409,
  PAYOUT_NOT_PAID: 409,
  PAYOUT_PAID_ON_INVALID: 422,
};

/** Maps the statement service's error codes to an API failure (500 for anything unexpected). */
export function statementFailure(error: unknown, fallback: string) {
  const code = error instanceof Error ? error.message : fallback;
  const status = STATUS[code];
  if (!status) {
    console.error("[partner-statements]", error);
    return failure("Unable to load the statement.", 500, undefined, fallback);
  }
  return failure("Statement request rejected.", status, undefined, code);
}
