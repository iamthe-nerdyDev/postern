import { describe, it, expect } from "vitest";
import { PermissionService } from "../permission";
import { Mailbox } from "../../domain/entities";

describe("PermissionService", () => {
  const svc = new PermissionService();

  const owner = {
    id: "1",
    email: "owner@example.com",
    role: "owner" as const,
    isActive: true,
  };
  const member = {
    id: "2",
    email: "member@example.com",
    role: "member" as const,
    isActive: true,
  };
  const deactivated = {
    id: "3",
    email: "off@example.com",
    role: "member" as const,
    isActive: false,
  };

  const personal = new Mailbox({
    id: "mb1",
    address: "alice@example.com",
    type: "personal",
    ownerUserId: "2",
    memberUserIds: ["2"],
    isActive: true,
  });
  const group = new Mailbox({
    id: "mb2",
    address: "support@example.com",
    type: "group",
    memberUserIds: ["1", "2"],
    isActive: true,
  });

  it("owner can view any mailbox", () => {
    expect(svc.canViewMailbox(owner, personal)).toBe(true);
    expect(svc.canViewMailbox(owner, group)).toBe(true);
  });

  it("member can view personal mailbox they own", () => {
    expect(svc.canViewMailbox(member, personal)).toBe(true);
  });

  it("member cannot view another personal mailbox", () => {
    const others = new Mailbox({
      id: "mb3",
      address: "bob@example.com",
      type: "personal",
      ownerUserId: "99",
      memberUserIds: ["99"],
      isActive: true,
    });
    expect(svc.canViewMailbox(member, others)).toBe(false);
  });

  it("group member can view group mailbox", () => {
    expect(svc.canViewMailbox(member, group)).toBe(true);
  });

  it("non-member cannot view group mailbox", () => {
    const outsider = {
      id: "9",
      email: "x@example.com",
      role: "member" as const,
      isActive: true,
    };
    expect(svc.canViewMailbox(outsider, group)).toBe(false);
  });

  it("requireOwner throws for non-owner", () => {
    expect(() => svc.requireOwner(member)).toThrow();
    expect(() => svc.requireOwner(owner)).not.toThrow();
  });

  it("requireActive throws for deactivated", () => {
    expect(() => svc.requireActive(deactivated)).toThrow();
    expect(() => svc.requireActive(member)).not.toThrow();
  });

  it("canSendFrom matches own email", () => {
    expect(svc.canSendFrom(member, "member@example.com")).toBe(true);
    expect(svc.canSendFrom(member, "other@example.com")).toBe(false);
  });
});
