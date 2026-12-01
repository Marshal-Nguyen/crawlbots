import { withApi, preflight } from '../../../../lib/auth';
import { NextResponse } from 'next/server';
import { AdSchema } from '@crh/shared';
import { dbRepository } from '@crh/db';

async function GETHandler(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const workspaceId = searchParams.get('workspaceId') || undefined;

    const ad = await dbRepository.getAdById(id, workspaceId);
    if (!ad) {
      return NextResponse.json({ success: false, error: 'Không tìm thấy mẫu quảng cáo' }, { status: 404 });
    }
    const verificationHistory = await dbRepository.getAdVerificationHistory(id);
    return NextResponse.json({
      success: true,
      data: {
        ad,
        verificationHistory,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

async function PATCHHandler(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    if(!await dbRepository.getAdById(id,body.workspaceId))return NextResponse.json({success:false,error:'Không tìm thấy quảng cáo trong workspace.'},{status:404});
    const updated = await dbRepository.updateAd(id, AdSchema.omit({id:true,workspaceId:true,createdAt:true,updatedAt:true}).partial().parse(body), body.actor || 'Researcher');
    if (!updated) {
      return NextResponse.json({ success: false, error: 'Không tìm thấy mẫu quảng cáo' }, { status: 404 });
    }
    const verificationHistory = await dbRepository.getAdVerificationHistory(id);
    return NextResponse.json({
      success: true,
      data: updated,
      verificationHistory,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}


async function DELETEHandler(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const workspaceId = body.workspaceId || new URL(req.url).searchParams.get('workspaceId') || '';
    const deleted = await dbRepository.deleteAd(id, workspaceId, body.actor || 'Researcher');
    if (!deleted) {
      return NextResponse.json({ success: false, error: 'Không tìm thấy mẫu quảng cáo trong workspace.' }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export const GET = withApi(GETHandler, { workspace: true });

export const PATCH = withApi(PATCHHandler, { workspace: true });

export const DELETE = withApi(DELETEHandler, { workspace: true });

export const OPTIONS = preflight;
