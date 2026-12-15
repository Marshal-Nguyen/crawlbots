import { withApi, preflight } from '../../../lib/auth';
import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { ExperimentSchema } from '@crh/shared';

async function GETHandler(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const workspaceId = searchParams.get('workspaceId') || undefined;
    const experiments = await dbRepository.getExperiments(workspaceId);
    return NextResponse.json({ success: true, data: experiments });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

async function POSTHandler(req: Request) {
  try {
    const body = await req.json();
    const parsed = ExperimentSchema.omit({ id: true, createdAt: true, updatedAt: true }).safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: parsed.error.format() }, { status: 400 });
    }
    const experiment = await dbRepository.createExperiment(parsed.data);
    const syncedProduct = experiment.productId
      ? await dbRepository.getProductById(experiment.productId, experiment.workspaceId)
      : null;
    return NextResponse.json({ success: true, data: experiment, syncedProduct }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}


export const GET = withApi(GETHandler, { workspace: true });

export const POST = withApi(POSTHandler, { workspace: true });

export const OPTIONS = preflight;
