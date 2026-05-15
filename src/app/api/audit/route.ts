import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rbac";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    requirePermission(session.user.role, "audit:view");
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const chartId = searchParams.get("chartId");
  const limit = parseInt(searchParams.get("limit") ?? "50", 10);

  const logs = await prisma.auditLog.findMany({
    where: chartId ? { chartId } : {},
    orderBy: { createdAt: "desc" },
    take: limit,
    include: {
      user: { select: { name: true, email: true, image: true } },
      chart: { select: { name: true } },
    },
  });

  return NextResponse.json(logs);
}
