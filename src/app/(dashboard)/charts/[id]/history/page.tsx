import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { can } from "@/lib/rbac";
import { RollbackButton } from "./RollbackButton";

interface Props {
  params: { id: string };
}

export default async function HistoryPage({ params }: Props) {
  const session = await auth();
  if (!session) redirect("/login");

  const versions = await prisma.chartVersion.findMany({
    where: { chartId: params.id },
    orderBy: { versionNum: "desc" },
  });

  const canRollback = can(session.user.role, "chart:rollback");

  return (
    <div className="space-y-6 p-6">
      <h1 className="text-2xl font-bold">Version History</h1>
      <div className="overflow-hidden rounded-2xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th className="px-4 py-3 text-left font-medium">Version</th>
              <th className="px-4 py-3 text-left font-medium">Label</th>
              <th className="px-4 py-3 text-left font-medium">Saved</th>
              {canRollback && <th className="px-4 py-3 text-right font-medium">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {versions.map((v) => (
              <tr key={v.id} className="transition-colors hover:bg-muted/30">
                <td className="px-4 py-3 font-mono">v{v.versionNum}</td>
                <td className="px-4 py-3 text-muted-foreground">{v.label ?? "—"}</td>
                <td className="px-4 py-3 text-muted-foreground">{new Date(v.createdAt).toLocaleString()}</td>
                {canRollback && (
                  <td className="px-4 py-3 text-right">
                    <RollbackButton chartId={params.id} versionId={v.id} versionNum={v.versionNum} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {versions.length === 0 && (
          <p className="p-6 text-center text-muted-foreground">No saved versions yet.</p>
        )}
      </div>
    </div>
  );
}
