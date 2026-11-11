import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { AdSchema } from '@crh/shared';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const workspaceId = searchParams.get('workspaceId') || undefined;
    const productId = searchParams.get('productId') || undefined;
    const ads = await dbRepository.getAds(workspaceId, productId);
    return NextResponse.json({ success: true, data: ads });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = AdSchema.omit({ id: true, createdAt: true, updatedAt: true }).safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: parsed.error.format() }, { status: 400 });
    }
    const ad = await dbRepository.createAd(parsed.data);
    return NextResponse.json({ success: true, data: ad }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

