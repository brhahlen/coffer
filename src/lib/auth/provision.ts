import { and, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { users, workspaceMembers, workspaces, type User } from '@/db/schema';

export interface ProvisionUserInput {
  oidcSubject: string;
  email: string;
  name: string;
}

export const DEV_USERS = {
  ben: {
    key: 'ben',
    oidcSubject: 'dev:ben',
    email: 'ben@coffer.local',
    name: 'Ben',
  },
  partner: {
    key: 'partner',
    oidcSubject: 'dev:partner',
    email: 'partner@coffer.local',
    name: 'Partner',
  },
} as const;

export type DevUserKey = keyof typeof DEV_USERS;

export function isDevUserKey(value: unknown): value is DevUserKey {
  return typeof value === 'string' && value in DEV_USERS;
}

/**
 * Idempotently creates or updates a user on OIDC/dev login and ensures they own at least
 * one Personal workspace on first sign-in.
 */
export async function provisionUser(input: ProvisionUserInput): Promise<User> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const now = new Date();
    const [user] = await tx
      .insert(users)
      .values({
        oidcSubject: input.oidcSubject,
        email: input.email,
        name: input.name,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: users.oidcSubject,
        set: {
          email: input.email,
          name: input.name,
          updatedAt: now,
        },
      })
      .returning();

    const existingMembership = await tx
      .select({ workspaceId: workspaceMembers.workspaceId })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.userId, user.id))
      .limit(1);

    if (existingMembership.length === 0) {
      const [personal] = await tx
        .insert(workspaces)
        .values({
          name: `${input.name} — Personal`,
          type: 'personal',
          currency: 'EUR',
        })
        .returning();

      await tx.insert(workspaceMembers).values({
        workspaceId: personal.id,
        userId: user.id,
        role: 'owner',
      });
    }

    return user;
  });
}

/**
 * Provisions a dev persona and links them to a shared "Shared Household" workspace
 * so multi-user workspace flows can be verified in AUTH_MODE=dev.
 */
export async function provisionDevUser(key: DevUserKey): Promise<User> {
  const persona = DEV_USERS[key];
  const user = await provisionUser(persona);
  const db = getDb();

  await db.transaction(async (tx) => {
    const [existingShared] = await tx
      .select()
      .from(workspaces)
      .where(and(eq(workspaces.type, 'shared'), eq(workspaces.name, 'Shared Household')))
      .limit(1);

    const shared =
      existingShared ??
      (
        await tx
          .insert(workspaces)
          .values({
            name: 'Shared Household',
            type: 'shared',
            currency: 'EUR',
          })
          .returning()
      )[0];

    await tx
      .insert(workspaceMembers)
      .values({
        workspaceId: shared.id,
        userId: user.id,
        role: 'owner',
      })
      .onConflictDoNothing();
  });

  return user;
}
