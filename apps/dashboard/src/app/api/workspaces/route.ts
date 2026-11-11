import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { WorkspaceSchema } from '@crh/shared';

export async function GET() {
  try {
    const workspaces = await dbRepository.getWorkspaces();
    return NextResponse.json({ success: true, data: workspaces });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = WorkspaceSchema.omit({ id: true, createdAt: true, updatedAt: true }).safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: parsed.error.format() }, { status: 400 });
    }
    const ws = await dbRepository.createWorkspace(parsed.data);
    return NextResponse.json({ success: true, data: ws }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

