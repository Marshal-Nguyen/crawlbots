import { withApi, preflight } from '../../../lib/auth';
import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { currentUser } from '../../../lib/auth';
import { createWorkspaceForUser } from '@crh/db';
import { WorkspaceSchema } from '@crh/shared';
import { copyAdminIntegrationKeysToWorkspace } from '../../../lib/integration-keys';

async function GETHandler() {
  try {
    const ids = new Set(currentUser().memberships.map((m) => m.workspaceId));
    const workspaces = (await dbRepository.getWorkspaces()).filter((w) => ids.has(w.id));
    return NextResponse.json({ success: true, data: workspaces });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

async function POSTHandler(req: Request) {
  try {
    if(currentUser().role==='viewer')return NextResponse.json({success:false,error:'Tài khoản chỉ có quyền xem.'},{status:403});
    const body = await req.json();
    const parsed = WorkspaceSchema.omit({ id: true, createdAt: true, updatedAt: true }).safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: parsed.error.format() }, { status: 400 });
    }
    const actor = currentUser();
    const ws = await createWorkspaceForUser(actor, parsed.data);
    const adminWsIds = actor.memberships
      .filter((m) => m.role === 'admin')
      .map((m) => m.workspaceId);
    if (adminWsIds.length > 0 && ws?.id) {
      await copyAdminIntegrationKeysToWorkspace(adminWsIds, String(ws.id));
    }
    return NextResponse.json({ success: true, data: ws }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}


export const GET = withApi(GETHandler, { workspace: false });

export const POST = withApi(POSTHandler, { workspace: false });

export const OPTIONS = preflight;
