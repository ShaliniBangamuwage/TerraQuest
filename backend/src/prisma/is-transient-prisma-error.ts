const transientPrismaCodes = new Set(['P1001', 'P1002', 'P2024', 'P2028']);

export function getTransientPrismaCode(error: unknown): string | null {
  if (
    typeof error !== 'object' ||
    error === null ||
    !('code' in error) ||
    typeof error.code !== 'string' ||
    !transientPrismaCodes.has(error.code)
  ) {
    return null;
  }

  return error.code;
}
