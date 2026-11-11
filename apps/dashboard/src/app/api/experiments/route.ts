import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { ExperimentSchema } from '@crh/shared';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const workspaceId = searchParams.get('workspaceId') || undefined;
    const experiments = await dbRepository.getExperiments(workspaceId);
    return NextResponse.json({ success: true, data: experiments });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = ExperimentSchema.omit({ id: true, createdAt: true, updatedAt: true }).safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: parsed.error.format() }, { status: 400 });
    }
    const experiment = await dbRepository.createExperiment(parsed.data);
    return NextResponse.json({ success: true, data: experiment }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

