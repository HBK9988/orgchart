import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect, notFound } from "next/navigation";
import { can } from "@/lib/rbac";
import { ChartEditorClient } from "@/components/org-chart/ChartEditorClient";
import { ExportMenu } from "@/components/export/ExportMenu";
import type { NodeData } from "@/types";
import Link from "next/link";

interface Props {
  params: { id: string };
}

export default async function ChartEditorPage({ params }: Props) {
  const session = await auth();
  if (!session) redirect("/login");

  const chart = await prisma.chart.findUnique({
    where: { id: params.id },
    include: { nodes: true },
  });
  if (!chart) notFound();

  const canEdit = can(session.user.role, "chart:update");
  const canPublish = can(session.user.role, "chart:publish");

  const initialNodes: NodeData[] = chart.nodes.map((n) => ({
    id: n.id,
    parentId: n.parentId,
    label: n.label,
    title: n.title ?? undefined,
    department: n.department ?? undefined,
    email: n.email ?? undefined,
    avatarUrl: n.avatarUrl ?? undefined,
    order: n.order,
    metadata: (n.metadata as Record<string, unknown>) ?? undefined,
  }));

  return (
    <div className="flex h-[calc(100vh-4rem)] flex-col">
      <div className="flex items-center justify-between border-b border-border px-6 py-4">
        <div>
          <h1 className="text-xl font-bold">{chart.name}</h1>
          {chart.description && <p className="text-sm text-muted-foreground">{chart.description}</p>}
        </div>
        <div className="flex items-center gap-3">
          <ExportMenu chartName={chart.name} />
          {chart.isPublished && (
            <a
              href={`/view/${chart.slug}`}
              target="_blank"
              rel="noreferrer"
              className="text-sm text-primary hover:underline"
            >
              Public view ↗
            </a>
          )}
          <Link href={`/charts/${chart.id}/history`} className="text-sm text-muted-foreground hover:underline">
            History
          </Link>
        </div>
      </div>

      <ChartEditorClient
        key={chart.updatedAt.toISOString()}
        chartId={chart.id}
        chart={{
          name: chart.name,
          description: chart.description,
          metadata: chart.metadata,
        }}
        initialNodes={initialNodes}
        canEdit={canEdit}
        canPublish={canPublish}
      />
    </div>
  );
}
