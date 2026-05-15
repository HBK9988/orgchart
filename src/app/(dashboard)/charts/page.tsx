import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { can } from "@/lib/rbac";
import Link from "next/link";

export default async function ChartsListPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const canCreate = can(session.user.role, "chart:create");

  const charts = await prisma.chart.findMany({
    orderBy: { updatedAt: "desc" },
    include: { _count: { select: { nodes: true, versions: true } } },
  });

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Org Charts</h1>
        {canCreate && (
          <Link
            href="/charts/new"
            className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            New chart
          </Link>
        )}
      </div>

      <div className="overflow-hidden rounded-2xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th className="px-4 py-3 text-left font-medium">Name</th>
              <th className="px-4 py-3 text-left font-medium">Slug</th>
              <th className="px-4 py-3 text-left font-medium">Nodes</th>
              <th className="px-4 py-3 text-left font-medium">Published</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {charts.map((c) => (
              <tr key={c.id} className="hover:bg-muted/30">
                <td className="px-4 py-3 font-medium">{c.name}</td>
                <td className="px-4 py-3 text-muted-foreground">{c.slug}</td>
                <td className="px-4 py-3">{c._count.nodes}</td>
                <td className="px-4 py-3">{c.isPublished ? "Yes" : "No"}</td>
                <td className="px-4 py-3 text-right">
                  <Link href={`/charts/${c.id}`} className="text-primary hover:underline">
                    Open
                  </Link>
                  {" · "}
                  <Link href={`/charts/${c.id}/history`} className="text-muted-foreground hover:underline">
                    History
                  </Link>
                  {c.isPublished && (
                    <>
                      {" · "}
                      <a
                        href={`/view/${c.slug}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-muted-foreground hover:underline"
                      >
                        Public ↗
                      </a>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {charts.length === 0 && (
          <p className="p-8 text-center text-muted-foreground">No charts yet. Create one to get started.</p>
        )}
      </div>
    </div>
  );
}
