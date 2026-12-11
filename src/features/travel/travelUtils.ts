export type ExpenseTotal = { amount: number; currency: string };

export function sumExpenses(expenses: ExpenseTotal[]): number {
  return expenses.reduce((total, expense) => total + (Number.isFinite(expense.amount) ? expense.amount : 0), 0);
}

export function remainingBudget(budget: number, expenses: ExpenseTotal[]): number {
  return (Number.isFinite(budget) ? budget : 0) - sumExpenses(expenses);
}

export function deduplicateMutations<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter(item => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

export function isLocationPermissionDenied(status: string): boolean {
  return status === 'denied' || status === 'undetermined';
}
