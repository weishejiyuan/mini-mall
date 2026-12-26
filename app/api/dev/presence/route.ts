import { NextResponse } from 'next/server';
import { touchDevPresence } from '@/lib/dev/presence';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== 'development') {
    return new NextResponse(null, { status: 404 });
  }
  try {
    const body = (await request.json()) as { id?: unknown };
    const id = typeof body?.id === 'string' ? body.id : '';
    if (id) touchDevPresence(id);
  } catch {
    // 心跳体非法时忽略，不影响页面
  }
  return new NextResponse(null, { status: 204 });
}
