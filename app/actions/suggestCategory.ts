'use server';

import { checkUser } from '@/lib/checkUser';
import { categorizeExpense } from '@/lib/ai';
import { getOrCreateLastAICall } from '@/lib/aiCallCache';
import { expenseCategories } from '@/lib/expenseCategories';

const isExpenseCategory = (value: unknown): value is string =>
  typeof value === 'string' &&
  expenseCategories.some((category) => category.value === value);

export async function suggestCategory(
  description: string
): Promise<{ category: string; error?: string }> {
  try {
    if (!description || description.trim().length < 2) {
      return {
        category: 'Other',
        error: 'Description too short for AI analysis',
      };
    }

    const user = await checkUser();
    if (!user) {
      return { category: 'Other', error: 'User not authenticated' };
    }

    const normalizedDescription = description.trim().replace(/\s+/g, ' ');
    const category = await getOrCreateLastAICall(
      user.clerkUserId,
      'category-suggestion',
      { version: 1, description: normalizedDescription.toLowerCase() },
      () => categorizeExpense(normalizedDescription),
      (value): string | null =>
        isExpenseCategory(value) ? value : null
    );
    return { category };
  } catch (error) {
    console.error('❌ Error in suggestCategory server action:', error);
    return {
      category: 'Other',
      error: 'Unable to suggest category at this time',
    };
  }
}
