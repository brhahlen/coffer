import { describe, expect, it } from 'vitest';
import { canDemoteOrRemoveOwner, hasWorkspaceRole } from './workspace';

describe('workspace RBAC helpers', () => {
  it('enforces viewer < editor < owner hierarchy', () => {
    expect(hasWorkspaceRole('viewer', 'viewer')).toBe(true);
    expect(hasWorkspaceRole('viewer', 'editor')).toBe(false);
    expect(hasWorkspaceRole('viewer', 'owner')).toBe(false);

    expect(hasWorkspaceRole('editor', 'viewer')).toBe(true);
    expect(hasWorkspaceRole('editor', 'editor')).toBe(true);
    expect(hasWorkspaceRole('editor', 'owner')).toBe(false);

    expect(hasWorkspaceRole('owner', 'owner')).toBe(true);
  });

  it('prevents removing or demoting the last workspace owner', () => {
    const singleOwner = [
      { userId: 'u1', role: 'owner' as const },
      { userId: 'u2', role: 'editor' as const },
    ];
    expect(canDemoteOrRemoveOwner(singleOwner, 'u1')).toBe(false);
    expect(canDemoteOrRemoveOwner(singleOwner, 'u1', 'editor')).toBe(false);
    expect(canDemoteOrRemoveOwner(singleOwner, 'u1', 'owner')).toBe(true);
    expect(canDemoteOrRemoveOwner(singleOwner, 'u2')).toBe(true);

    const twoOwners = [
      { userId: 'u1', role: 'owner' as const },
      { userId: 'u2', role: 'owner' as const },
    ];
    expect(canDemoteOrRemoveOwner(twoOwners, 'u1', 'viewer')).toBe(true);
    expect(canDemoteOrRemoveOwner(twoOwners, 'u1')).toBe(true);
  });
});
