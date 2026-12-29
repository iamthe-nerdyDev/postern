import { ForbiddenError } from "../errors";
import { Mailbox } from "../domain/entities";

export interface Actor {
  id: string;
  email: string;
  role: string;
  isActive: boolean;
}

export class PermissionService {
  canViewMailbox(user: Actor, mailbox: Mailbox): boolean {
    if (user.role === "owner") return true;
    if (mailbox.type === "personal") return mailbox.ownerUserId === user.id;
    return mailbox.memberUserIds.includes(user.id);
  }

  canSendFrom(user: Actor, address: string): boolean {
    return user.email.toLowerCase() === address.toLowerCase();
  }

  requireOwner(user: Actor): void {
    if (user.role !== "owner") throw new ForbiddenError("Owner only");
  }

  requireActive(user: Actor): void {
    if (!user.isActive) throw new ForbiddenError("Account deactivated");
  }

  canManageUsers(user: Actor): boolean {
    return user.role === "owner";
  }

  canManageGroups(user: Actor): boolean {
    return user.role === "owner";
  }

  canBrowseAnyMailbox(user: Actor): boolean {
    return user.role === "owner";
  }
}
