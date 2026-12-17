'use server';

import { checkUser } from '@/lib/checkUser';
import { db } from '@/lib/db';
import {
  AI_ANSWER_FALLBACK,
  generateAIAnswer,
  type ExpenseRecord,
} from '@/lib/ai';
import { getOrCreateLastAICall } from '@/lib/aiCallCache';

export async function generateInsightAnswer(question: string): Promise<string> {
  try {
    const user = await checkUser();
    if (!user) {
      throw new Error('User not authenticated');
    }

    // Get user's recent expenses (last 30 days)
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const expenses = await db.records.findMany({
      where: {
        userId: user.clerkUserId,
        status: 'PAID',
        createdAt: {
          gte: thirtyDaysAgo,
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
      take: 50, // Limit to recent 50 expenses for analysis
    });

    // Convert to format expected by AI
    const expenseData: ExpenseRecord[] = expenses.map((expense) => ({
      id: expense.id,
      amount: expense.amount,
      category: expense.category || 'Other',
      description: expense.text,
      date: expense.createdAt.toISOString(),
    }));

    // Generate AI answer
    const normalizedQuestion = question.trim().replace(/\s+/g, ' ');
    return await getOrCreateLastAICall(
      user.clerkUserId,
      'insight-answer',
      {
        version: 1,
        question: normalizedQuestion,
        expenses: expenseData.map(({ amount, category, description, date }) => ({
          amount,
          category,
          description,
          date,
        })),
      },
      () => generateAIAnswer(normalizedQuestion, expenseData),
      (value): string | null => (typeof value === 'string' ? value : null),
      (answer) => answer !== AI_ANSWER_FALLBACK
    );
  } catch (error) {
    console.error('Error generating insight answer:', error);
    return "I'm unable to provide a detailed answer at the moment. Please try refreshing the insights or check your connection.";
  }
}
