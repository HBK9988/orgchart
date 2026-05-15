import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { can } from "@/lib/rbac";
import Link from "next/link";

export default async function DashboardPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const [chartCount, userCount, recentAudit] = await Promise.all([
    prisma.chart.count(),
    prisma.user.count(),
    can(session.user.role, "audit:view")
      ? prisma.auditLog.findMany({
          take: 5,
          orderBy: { createdAt: "desc" },
          include: {
            user: { select: { name: true, email: true } },
            chart: { select: { name: true } },
          },
        })
      : [],
  ]);

  const stats = [
    { label: "Total Charts", value: chartCount, href: "/charts" },
    { label: "Team Members", value: userCount, href: "/admin/users" },
  ];

  return (
    <div className="space-y-8 p-6">
      <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {stats.map((s) => (
          <Link
            key={s.label}
            href={s.href}
            className="rounded-2xl border border-border bg-card p-6 transition-colors hover:bg-accent"
          >
            <div className="text-4xl font-bold tabular-nums">{s.value}</div>
            <div className="mt-1 text-sm text-muted-foreground">{s.label}</div>
          </Link>
        ))}
      </div>

      {recentAudit.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border p-4">
            <h2 className="font-semibold">Recent Activity</h2>
            <Link href="/admin/audit" className="text-sm text-primary hover:underline">
              View all →
            </Link>
          </div>
          <ul className="divide-y divide-border">
            {recentAudit.map((log) => (
              <li key={log.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <span className="rounded bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">
                  {log.action}
                </span>
                <span className="text-muted-foreground">
                  {log.user?.name ?? "System"} {log.chart ? `→ ${log.chart.name}` : ""}
                </span>
                <span className="ml-auto text-xs text-muted-foreground">
                  {new Date(log.createdAt).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
