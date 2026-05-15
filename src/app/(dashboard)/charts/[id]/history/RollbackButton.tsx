"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

interface Props {
  chartId: string;
  versionId: string;
  versionNum: number;
}

export function RollbackButton({ chartId, versionId, versionNum }: Props) {
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const onRollback = async () => {
    if (!confirm(`Restore chart to version v${versionNum}? Current nodes will be replaced.`)) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/charts/${chartId}/rollback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ versionId }),
      });
      if (!res.ok) throw new Error(await res.text());
      router.push(`/charts/${chartId}`);
      router.refresh();
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button size="sm" variant="outline" onClick={() => void onRollback()} disabled={loading}>
      {loading ? "…" : "Restore"}
    </Button>
  );
}
