import { and, asc, eq, sql } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/db';
import { users, workspaceMembers } from '@/db/schema';
import { requireWorkspaceContext } from '@/lib/auth/workspace';
import { isUuid, isWorkspaceRole } from '@/lib/ledger/validation';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: 'Invalid workspace id' }, { status: 400 });
  }

  const auth = await requireWorkspaceContext({ workspaceId: id, minRole: 'viewer' });
  if (!auth.ok) return auth.response;

  const members = await getDb()
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      role: workspaceMembers.role,
      createdAt: workspaceMembers.createdAt,
    })
    .from(workspaceMembers)
    .innerJoin(users, eq(workspaceMembers.userId, users.id))
    .where(eq(workspaceMembers.workspaceId, id))
    .orderBy(asc(users.name));

  return NextResponse.json({ members });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: 'Invalid workspace id' }, { status: 400 });
  }

  const auth = await requireWorkspaceContext({ workspaceId: id, minRole: 'owner' });
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.email !== 'string') {
    return NextResponse.json({ error: 'Email is required' }, { status: 400 });
  }

  const email = body.email.trim().toLowerCase();
  if (!email || !email.includes('@')) {
    return NextResponse.json({ error: 'Valid email is required' }, { status: 400 });
  }

  const role = body.role ?? 'editor';
  if (!isWorkspaceRole(role)) {
    return NextResponse.json({ error: 'Invalid role' }, { status: 400 });
  }

  const db = getDb();
  const [targetUser] = await db
    .select()
    .from(users)
    .where(sql`LOWER(${users.email}) = ${email}`)
    .limit(1);

  if (!targetUser) {
    return NextResponse.json(
      { error: 'User not found. They must sign in to Coffer once before being added.' },
      { status: 404 },
    );
  }

  const [existing] = await db
    .select()
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, id), eq(workspaceMembers.userId, targetUser.id)))
    .limit(1);

  if (existing) {
    return NextResponse.json({ error: 'User is already a member of this workspace' }, { status: 409 });
  }

  await db.insert(workspaceMembers).values({
    workspaceId: id,
    userId: targetUser.id,
    role,
  });

  return NextResponse.json(
    {
      member: {
        userId: targetUser.id,
        name: targetUser.name,
        email: targetUser.email,
        role,
      },
    },
    { status: 201 },
  );
}
