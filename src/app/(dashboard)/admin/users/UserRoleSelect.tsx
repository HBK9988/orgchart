"use client";

import { useRouter } from "next/navigation";
import type { Role } from "@prisma/client";

const ROLES: Role[] = ["SUPER_ADMIN", "ADMIN", "SUPER_USER"];

interface Props {
  userId: string;
  currentRole: Role;
  isActive: boolean;
  isCurrentUser: boolean;
}

export function UserRoleSelect({ userId, currentRole, isActive, isCurrentUser }: Props) {
  const router = useRouter();

  const onChange = async (role: Role) => {
    const res = await fetch("/api/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, role, isActive }),
    });
    if (!res.ok) return;
    router.refresh();
  };

  return (
    <select
      className="rounded-md border border-border bg-background px-2 py-1 text-sm"
      value={currentRole}
      disabled={isCurrentUser}
      onChange={(e) => void onChange(e.target.value as Role)}
    >
      {ROLES.map((r) => (
        <option key={r} value={r}>
          {r.replace(/_/g, " ")}
        </option>
      ))}
    </select>
  );
}
