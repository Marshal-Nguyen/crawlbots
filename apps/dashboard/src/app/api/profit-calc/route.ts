import { withApi, preflight } from '../../../lib/auth';
import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { ProfitCalculatorInputSchema } from '@crh/shared';
import { calculateThreeScenarios, calculateUnitEconomics } from '@crh/analysis';

async function GETHandler(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const productId = searchParams.get('productId');
    const workspaceId = searchParams.get('workspaceId') || undefined;

    if (productId) {
      const scenario = await dbRepository.getCostScenarioForProduct(productId, workspaceId);
      return NextResponse.json({ success: true, data: scenario });
    }

    const scenarios = await dbRepository.getCostScenarios(workspaceId);
    return NextResponse.json({ success: true, data: scenarios });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

async function POSTHandler(req: Request) {
  try {
    const body = await req.json();
    const parsed = ProfitCalculatorInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: parsed.error.format() }, { status: 400 });
    }

    const singleResult = calculateUnitEconomics(parsed.data);
    const scenarios = calculateThreeScenarios(parsed.data);

    let savedRecord = null;
    if (body.save && parsed.data.productId && parsed.data.workspaceId) {
      const product = await dbRepository.getProductById(parsed.data.productId, parsed.data.workspaceId);
      if (!product) {
        return NextResponse.json(
          { success: false, error: 'Sản phẩm không tồn tại trong Workspace này' },
          { status: 404 }
        );
      }
      savedRecord = await dbRepository.saveCostScenario(
        parsed.data.workspaceId,
        parsed.data.productId,
        parsed.data
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        single: singleResult,
        scenarios,
        savedRecord,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export const GET = withApi(GETHandler, { workspace: true });

export const POST = withApi(POSTHandler, { workspace: true });

export const OPTIONS = preflight;
