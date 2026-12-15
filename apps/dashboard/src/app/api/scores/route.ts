import { withApi, preflight } from '../../../lib/auth';
import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { OpportunityScoreInputSchema } from '@crh/shared';
import { rankOpportunityCandidates } from '@crh/analysis';

async function GETHandler(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const productId = searchParams.get('productId');
    const workspaceId = searchParams.get('workspaceId') || undefined;
    const includeDemo = searchParams.get('includeDemo') !== 'false';

    if (productId) {
      const scorecard = await dbRepository.getScorecardForProduct(productId, workspaceId);
      return NextResponse.json({ success: true, data: scorecard });
    }

    const products = await dbRepository.getProducts(workspaceId, { includeDemo });
    const scorecards = await dbRepository.getScorecards(workspaceId);
    const { rankedCandidates, topCandidate, rankingRuleDescription } = rankOpportunityCandidates(products, scorecards);

    // Only scored products, without the embedded product documents: the dashboard already holds the catalog
    // (it rebuilds rankings client-side), and echoing every product three times made this response ~120 MB
    // on large workspaces.
    const slim = ({ product: _product, ...rest }: (typeof rankedCandidates)[number]) => rest;
    return NextResponse.json({
      success: true,
      data: {
        scorecards,
        rankedCandidates: {
          rankedCandidates: rankedCandidates.map(slim),
          topCandidate: topCandidate ? slim(topCandidate) : null,
          rankingRuleDescription,
        },
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

async function POSTHandler(req: Request) {
  try {
    const body = await req.json();
    const parsed = OpportunityScoreInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: parsed.error.format() }, { status: 400 });
    }

    const {
      workspaceId,
      productId,
      demandScore,
      marginScore,
      sourcingScore,
      differentiationScore,
      creativeScore,
      riskScore,
      customWeights,
      evidenceNote,
      evidenceUrl,
      assessedBy,
      dataMode,
    } = parsed.data;

    const product = await dbRepository.getProductById(productId, workspaceId);
    if (!product) {
      return NextResponse.json(
        { success: false, error: 'Sản phẩm không tồn tại trong Workspace này' },
        { status: 404 }
      );
    }

    const input = {
      demand: demandScore,
      margin: marginScore,
      sourcing: sourcingScore,
      differentiation: differentiationScore,
      creative: creativeScore,
      risk: riskScore,
    };

    const scorecard = await dbRepository.saveScorecard(
      workspaceId,
      productId,
      input,
      assessedBy || 'Researcher',
      {
        weights: customWeights,
        evidenceNote: evidenceNote || null,
        evidenceUrl: evidenceUrl || null,
        dataMode: dataMode || 'user_entered',
      }
    );
    return NextResponse.json({ success: true, data: scorecard });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export const GET = withApi(GETHandler, { workspace: true });

export const POST = withApi(POSTHandler, { workspace: true });

export const OPTIONS = preflight;
