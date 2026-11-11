import { NextResponse } from 'next/server';
import { ProfitCalculatorInputSchema } from '@crh/shared';
import { calculateThreeScenarios, calculateUnitEconomics } from '@crh/analysis';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = ProfitCalculatorInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: parsed.error.format() }, { status: 400 });
    }

    const singleResult = calculateUnitEconomics(parsed.data);
    const scenarios = calculateThreeScenarios(parsed.data);

    return NextResponse.json({
      success: true,
      data: {
        single: singleResult,
        scenarios,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

