import { File } from "@google-cloud/storage";
import { eq, and } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";

const ACL_POLICY_METADATA_KEY = "custom:aclPolicy";

// Access group types used by this app.
export enum ObjectAccessGroupType {
  // Any active user account — Strinteg field data is shared team-wide.
  TEAM_MEMBER = "TEAM_MEMBER",
}

export interface ObjectAccessGroup {
  type: ObjectAccessGroupType;
  // The logic id that identifies qualified group members. Format depends on the
  // ObjectAccessGroupType — e.g. a user-list DB id, an email domain, a group id.
  id: string;
}

export enum ObjectPermission {
  READ = "read",
  WRITE = "write",
}

export interface ObjectAclRule {
  group: ObjectAccessGroup;
  permission: ObjectPermission;
}

// Stored as object custom metadata under "custom:aclPolicy" (JSON string).
export interface ObjectAclPolicy {
  owner: string;
  visibility: "public" | "private";
  aclRules?: Array<ObjectAclRule>;
}

function isPermissionAllowed(
  requested: ObjectPermission,
  granted: ObjectPermission,
): boolean {
  if (requested === ObjectPermission.READ) {
    return [ObjectPermission.READ, ObjectPermission.WRITE].includes(granted);
  }
  return granted === ObjectPermission.WRITE;
}

abstract class BaseObjectAccessGroup implements ObjectAccessGroup {
  constructor(
    public readonly type: ObjectAccessGroupType,
    public readonly id: string,
  ) {}

  public abstract hasMember(userId: string): Promise<boolean>;
}

/** Membership = an active account in the users table. */
class TeamMemberAccessGroup extends BaseObjectAccessGroup {
  constructor(id: string) {
    super(ObjectAccessGroupType.TEAM_MEMBER, id);
  }

  async hasMember(userId: string): Promise<boolean> {
    const numericId = Number(userId);
    if (!Number.isInteger(numericId)) return false;
    const [user] = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(and(eq(usersTable.id, numericId), eq(usersTable.active, true)));
    return Boolean(user);
  }
}

function createObjectAccessGroup(
  group: ObjectAccessGroup,
): BaseObjectAccessGroup {
  switch (group.type) {
    case ObjectAccessGroupType.TEAM_MEMBER:
      return new TeamMemberAccessGroup(group.id);
    default:
      throw new Error(`Unknown access group type: ${group.type}`);
  }
}

/** The standard policy applied to uploaded photos: private, owned by the
 *  uploading user, readable/writable by any active team member. */
export function teamSharedAclPolicy(ownerUserId: number): ObjectAclPolicy {
  return {
    owner: String(ownerUserId),
    visibility: "private",
    aclRules: [
      {
        group: { type: ObjectAccessGroupType.TEAM_MEMBER, id: "strinteg" },
        permission: ObjectPermission.WRITE,
      },
    ],
  };
}

export async function setObjectAclPolicy(
  objectFile: File,
  aclPolicy: ObjectAclPolicy,
): Promise<void> {
  const [exists] = await objectFile.exists();
  if (!exists) {
    throw new Error(`Object not found: ${objectFile.name}`);
  }

  await objectFile.setMetadata({
    metadata: {
      [ACL_POLICY_METADATA_KEY]: JSON.stringify(aclPolicy),
    },
  });
}

export async function getObjectAclPolicy(
  objectFile: File,
): Promise<ObjectAclPolicy | null> {
  const [metadata] = await objectFile.getMetadata();
  const aclPolicy = metadata?.metadata?.[ACL_POLICY_METADATA_KEY];
  if (!aclPolicy) {
    return null;
  }
  return JSON.parse(aclPolicy as string);
}

export async function canAccessObject({
  userId,
  objectFile,
  requestedPermission,
}: {
  userId?: string;
  objectFile: File;
  requestedPermission: ObjectPermission;
}): Promise<boolean> {
  const aclPolicy = await getObjectAclPolicy(objectFile);

  // Legacy objects uploaded before ACLs were wired have no policy. They are
  // all team photos, so grant access to any authenticated team member — but
  // never to anonymous requests.
  if (!aclPolicy) {
    if (!userId) return false;
    return new TeamMemberAccessGroup("strinteg").hasMember(userId);
  }

  if (
    aclPolicy.visibility === "public" &&
    requestedPermission === ObjectPermission.READ
  ) {
    return true;
  }

  if (!userId) {
    return false;
  }

  if (aclPolicy.owner === userId) {
    return true;
  }

  for (const rule of aclPolicy.aclRules || []) {
    const accessGroup = createObjectAccessGroup(rule.group);
    if (
      (await accessGroup.hasMember(userId)) &&
      isPermissionAllowed(requestedPermission, rule.permission)
    ) {
      return true;
    }
  }

  return false;
}
