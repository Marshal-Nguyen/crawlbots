import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { OpportunityScoreInputSchema } from '@crh/shared';
import { calculateOpportunityScore } from '@crh/analysis';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const productId = searchParams.get('productId');
    if (!productId) {
      return NextResponse.json({ success: false, error: 'Thiếu tham số productId' }, { status: 400 });
    }
    const scorecard = await dbRepository.getScorecardForProduct(productId);
    return NextResponse.json({ success: true, data: scorecard });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = OpportunityScoreInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: parsed.error.format() }, { status: 400 });
    }

    const { workspaceId, productId, demandScore, marginScore, sourcingScore, differentiationScore, creativeScore, riskScore, assessedBy } = parsed.data;

    const input = {
      demand: demandScore,
      margin: marginScore,
      sourcing: sourcingScore,
      differentiation: differentiationScore,
      creative: creativeScore,
      risk: riskScore,
    };

    const scorecard = await dbRepository.saveScorecard(workspaceId, productId, input, assessedBy || 'Researcher');
    return NextResponse.json({ success: true, data: scorecard });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

