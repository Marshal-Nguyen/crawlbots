import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const product = await dbRepository.getProductById(id);
    if (!product) {
      return NextResponse.json({ success: false, error: 'Không tìm thấy sản phẩm' }, { status: 404 });
    }
    const scorecard = await dbRepository.getScorecardForProduct(id);
    const ads = await dbRepository.getAds(product.workspaceId, id);

    return NextResponse.json({
      success: true,
      data: {
        product,
        scorecard,
        ads,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const updated = await dbRepository.updateProduct(id, body);
    if (!updated) {
      return NextResponse.json({ success: false, error: 'Không tìm thấy sản phẩm' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: updated });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

