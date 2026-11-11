import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { CollectionJobSchema, JobState } from '@crh/shared';
import { isSafeExternalUrl } from '@crh/extraction';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const workspaceId = searchParams.get('workspaceId') || undefined;
    const jobs = await dbRepository.getJobs(workspaceId);
    return NextResponse.json({ success: true, data: jobs });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = CollectionJobSchema.omit({ id: true, createdAt: true, updatedAt: true }).safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: parsed.error.format() }, { status: 400 });
    }

    // SSRF Check upfront
    const urlCheck = isSafeExternalUrl(parsed.data.targetUrl);
    if (!urlCheck.safe) {
      return NextResponse.json(
        { success: false, error: `URL bị từ chối vì lý do an toàn mạng: ${urlCheck.reason}` },
        { status: 400 }
      );
    }

    const job = await dbRepository.createJob(parsed.data);
    return NextResponse.json({ success: true, data: job }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

