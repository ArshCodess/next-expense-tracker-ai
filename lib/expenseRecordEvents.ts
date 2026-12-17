export interface ExpenseRecordChange {
  type: 'added' | 'deleted';
  record: {
    id: string;
    amount: number;
    date: Date | string | number;
  };
}

const eventName = 'expense-tracker:record-change';

export const dispatchExpenseRecordChange = (change: ExpenseRecordChange) => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<ExpenseRecordChange>(eventName, { detail: change }));
  }
};

export const subscribeToExpenseRecordChanges = (
  handler: (change: ExpenseRecordChange) => void
) => {
  const listener = (event: Event) => {
    handler((event as CustomEvent<ExpenseRecordChange>).detail);
  };
  window.addEventListener(eventName, listener);
  return () => window.removeEventListener(eventName, listener);
};
