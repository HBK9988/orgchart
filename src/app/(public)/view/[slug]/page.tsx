import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { OrgChartViewer } from "@/components/org-chart/OrgChartViewer";
import { ExportMenu } from "@/components/export/ExportMenu";
import { buildTree } from "@/lib/tree-utils";
import type { Metadata } from "next";
import type { NodeData } from "@/types";

interface Props {
  params: { slug: string };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const chart = await prisma.chart.findUnique({ where: { slug: params.slug } });
  return { title: chart?.name ?? "Org Chart" };
}

export default async function PublicChartPage({ params }: Props) {
  const chart = await prisma.chart.findFirst({
    where: { slug: params.slug, isPublished: true },
    include: { nodes: true },
  });

  if (!chart) notFound();

  const tree = buildTree(chart.nodes as NodeData[]);

  return (
    <main className="min-h-screen bg-background">
      <header className="border-b border-border px-6 py-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">{chart.name}</h1>
            {chart.description && <p className="mt-1 text-muted-foreground">{chart.description}</p>}
            {chart.publishedAt && (
              <p className="mt-1 text-xs text-muted-foreground">
                Published {new Date(chart.publishedAt).toLocaleDateString()}
              </p>
            )}
          </div>
          <ExportMenu chartName={chart.name} />
        </div>
      </header>
      <OrgChartViewer tree={tree} id="org-chart-canvas" />
    </main>
  );
}
