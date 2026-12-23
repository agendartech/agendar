const UNIQUE_VIOLATION = "23505"

function hasCode(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === UNIQUE_VIOLATION
  )
}

/** Valor repetido no banco. O Drizzle põe o erro do Postgres em `cause`. */
export function isUniqueViolation(error: unknown) {
  return hasCode(error) || (error instanceof Error && hasCode(error.cause))
}
