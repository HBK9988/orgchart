"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Role } from "@prisma/client";
import { Button } from "@/components/ui/button";

interface Props {
  userId: string;
  role: Role;
  isActive: boolean;
  disabled: boolean;
}

export function UserActiveToggle({ userId, role, isActive, disabled }: Props) {
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const toggle = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, role, isActive: !isActive }),
      });
      if (!res.ok) return;
      router.refresh();
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button size="sm" variant="outline" onClick={() => void toggle()} disabled={disabled || loading}>
      {isActive ? "Disable" : "Enable"}
    </Button>
  );
}
