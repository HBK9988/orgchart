# OrgChart Manager — Full-Stack Build Guide

> **Stack:** Next.js 14 (App Router) · TypeScript · Tailwind CSS · Prisma · PostgreSQL · NextAuth.js v5 · dnd-kit · next-themes · jsPDF · html-to-image

---

## 1. Tech Stack Rationale

| Concern | Choice | Why |
|---|---|---|
| Framework | Next.js 14 App Router | SSR for public org charts, API routes for backend, one repo |
| Language | TypeScript | End-to-end type safety |
| Styling | Tailwind CSS + shadcn/ui | Rapid, consistent, dark-mode-first |
| Auth | Auth.js v5 (NextAuth) | First-class Google OAuth, JWT/DB sessions |
| ORM | Prisma + PostgreSQL | Relational integrity for versioning, RBAC, audit logs |
| Drag & Drop | dnd-kit | Accessible, touch-friendly, composable |
| Org Chart Render | Custom SVG tree (CSS flexbox fallback) | Full control; avoids abandoned libraries |
| Export | html-to-image + jsPDF | PNG/PDF from DOM; no server-side headless browser |
| Caching/Sessions | Next.js cache + DB sessions | Redis optional; not required at MVP scale |
| Deployment | Vercel (app) + Supabase (DB) | Zero-config, scales, free tier available |

---

## 2. Project Structure

```
orgchart-manager/
├── prisma/
│   ├── schema.prisma
│   └── seed.ts
├── src/
│   ├── app/
│   │   ├── (public)/
│   │   │   └── charts/[slug]/page.tsx        # Public viewer
│   │   ├── (auth)/
│   │   │   └── login/page.tsx
│   │   ├── (dashboard)/
│   │   │   ├── layout.tsx
│   │   │   ├── dashboard/page.tsx            # Admin dashboard
│   │   │   ├── charts/
│   │   │   │   ├── page.tsx                  # Chart list
│   │   │   │   ├── new/page.tsx
│   │   │   │   └── [id]/
│   │   │   │       ├── page.tsx              # Editor
│   │   │   │       └── history/page.tsx      # Version history
│   │   │   └── admin/
│   │   │       ├── users/page.tsx
│   │   │       └── audit/page.tsx
│   │   └── api/
│   │       ├── auth/[...nextauth]/route.ts
│   │       ├── charts/
│   │       │   ├── route.ts                  # GET list, POST create
│   │       │   └── [id]/
│   │       │       ├── route.ts              # GET, PUT, DELETE
│   │       │       ├── publish/route.ts
│   │       │       └── rollback/route.ts
│   │       ├── versions/[chartId]/route.ts
│   │       ├── audit/route.ts
│   │       └── users/route.ts
│   ├── components/
│   │   ├── org-chart/
│   │   │   ├── OrgChartViewer.tsx
│   │   │   ├── OrgChartEditor.tsx
│   │   │   ├── OrgChartNode.tsx
│   │   │   └── NodeEditModal.tsx
│   │   ├── ui/                               # shadcn/ui components
│   │   ├── layout/
│   │   │   ├── Sidebar.tsx
│   │   │   ├── TopBar.tsx
│   │   │   └── ThemeToggle.tsx
│   │   └── export/
│   │       └── ExportMenu.tsx
│   ├── lib/
│   │   ├── auth.ts                           # Auth.js config
│   │   ├── prisma.ts
│   │   ├── rbac.ts
│   │   ├── audit.ts
│   │   └── tree-utils.ts
│   └── types/
│       └── index.ts
├── .env.local
├── tailwind.config.ts
└── package.json
```

---

## 3. Database Schema (`prisma/schema.prisma`)

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// ─── Enums ────────────────────────────────────────────────────────────────────

enum Role {
  SUPER_ADMIN
  ADMIN
  SUPER_USER
}

enum AuditAction {
  CHART_CREATED
  CHART_UPDATED
  CHART_DELETED
  CHART_PUBLISHED
  CHART_ROLLED_BACK
  NODE_CREATED
  NODE_UPDATED
  NODE_DELETED
  USER_ROLE_CHANGED
  USER_INVITED
  USER_REMOVED
}

// ─── Auth.js required tables ──────────────────────────────────────────────────

model Account {
  id                String  @id @default(cuid())
  userId            String
  type              String
  provider          String
  providerAccountId String
  refresh_token     String? @db.Text
  access_token      String? @db.Text
  expires_at        Int?
  token_type        String?
  scope             String?
  id_token          String? @db.Text
  session_state     String?
  user              User    @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([provider, providerAccountId])
}

model Session {
  id           String   @id @default(cuid())
  sessionToken String   @unique
  userId       String
  expires      DateTime
  user         User     @relation(fields: [userId], references: [id], onDelete: Cascade)
}

model VerificationToken {
  identifier String
  token      String   @unique
  expires    DateTime

  @@unique([identifier, token])
}

// ─── Core models ──────────────────────────────────────────────────────────────

model User {
  id            String    @id @default(cuid())
  name          String?
  email         String?   @unique
  emailVerified DateTime?
  image         String?
  role          Role      @default(SUPER_USER)
  isActive      Boolean   @default(true)
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt

  accounts   Account[]
  sessions   Session[]
  auditLogs  AuditLog[]
  chartAccess ChartAccess[]
}

model Chart {
  id          String   @id @default(cuid())
  name        String
  slug        String   @unique  // for public URLs
  description String?
  isPublished Boolean  @default(false)
  publishedAt DateTime?
  metadata    Json?    // Custom fields at chart level
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  nodes       Node[]
  versions    ChartVersion[]
  auditLogs   AuditLog[]
  access      ChartAccess[]
}

model Node {
  id          String   @id @default(cuid())
  chartId     String
  parentId    String?
  label       String                    // e.g. person name or role title
  title       String?                   // job title
  department  String?
  email       String?
  avatarUrl   String?
  order       Int      @default(0)      // sibling ordering
  metadata    Json?                     // Custom fields per node
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  chart       Chart    @relation(fields: [chartId], references: [id], onDelete: Cascade)
  parent      Node?    @relation("NodeChildren", fields: [parentId], references: [id])
  children    Node[]   @relation("NodeChildren")
}

// Snapshot of all nodes at save/publish time
model ChartVersion {
  id          String   @id @default(cuid())
  chartId     String
  versionNum  Int
  label       String?  // e.g. "v3 - Restructure Q2"
  snapshot    Json     // Full node tree serialized
  createdAt   DateTime @default(now())

  chart       Chart    @relation(fields: [chartId], references: [id], onDelete: Cascade)

  @@unique([chartId, versionNum])
}

// Per-chart RBAC override (optional: global role is the default)
model ChartAccess {
  id      String @id @default(cuid())
  chartId String
  userId  String
  role    Role

  chart   Chart  @relation(fields: [chartId], references: [id], onDelete: Cascade)
  user    User   @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([chartId, userId])
}

model AuditLog {
  id        String      @id @default(cuid())
  userId    String?
  chartId   String?
  action    AuditAction
  payload   Json?       // Diff or context
  ipAddress String?
  userAgent String?
  createdAt DateTime    @default(now())

  user      User?  @relation(fields: [userId], references: [id], onDelete: SetNull)
  chart     Chart? @relation(fields: [chartId], references: [id], onDelete: SetNull)
}
```

---

## 4. Authentication & RBAC

### `src/lib/auth.ts`

```typescript
import NextAuth from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "./prisma";
import type { Role } from "@prisma/client";

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
  ],
  session: { strategy: "database" },
  callbacks: {
    async session({ session, user }) {
      // Attach role to session
      const dbUser = await prisma.user.findUnique({
        where: { id: user.id },
        select: { role: true, isActive: true },
      });
      session.user.id = user.id;
      session.user.role = dbUser?.role ?? "SUPER_USER";
      session.user.isActive = dbUser?.isActive ?? true;
      return session;
    },
    async signIn({ user }) {
      // Block deactivated users
      const dbUser = await prisma.user.findUnique({
        where: { email: user.email! },
        select: { isActive: true },
      });
      if (dbUser && !dbUser.isActive) return false;
      return true;
    },
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
});
```

### `src/lib/rbac.ts`

```typescript
import type { Role } from "@prisma/client";

// Permission matrix
export const PERMISSIONS = {
  // Charts
  "chart:view":    ["SUPER_ADMIN", "ADMIN", "SUPER_USER"] as Role[],
  "chart:create":  ["SUPER_ADMIN", "ADMIN"] as Role[],
  "chart:update":  ["SUPER_ADMIN", "ADMIN", "SUPER_USER"] as Role[],
  "chart:delete":  ["SUPER_ADMIN", "ADMIN"] as Role[],
  "chart:publish": ["SUPER_ADMIN", "ADMIN"] as Role[],
  "chart:rollback":["SUPER_ADMIN"] as Role[],
  // Nodes
  "node:create":   ["SUPER_ADMIN", "ADMIN"] as Role[],
  "node:update":   ["SUPER_ADMIN", "ADMIN", "SUPER_USER"] as Role[],
  "node:delete":   ["SUPER_ADMIN", "ADMIN"] as Role[],
  // Admin
  "users:manage":  ["SUPER_ADMIN"] as Role[],
  "audit:view":    ["SUPER_ADMIN"] as Role[],
} as const;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as Role[]).includes(role);
}

/**
 * Server-side guard — throws if not authorized.
 * Usage: requirePermission(session.user.role, "chart:delete")
 */
export function requirePermission(role: Role | undefined, permission: Permission) {
  if (!role || !can(role, permission)) {
    throw new Error(`Forbidden: requires ${permission}`);
  }
}
```

### `src/lib/audit.ts`

```typescript
import { prisma } from "./prisma";
import type { AuditAction } from "@prisma/client";

interface AuditParams {
  userId?: string;
  chartId?: string;
  action: AuditAction;
  payload?: Record<string, unknown>;
  request?: Request;
}

export async function logAudit({
  userId,
  chartId,
  action,
  payload,
  request,
}: AuditParams) {
  await prisma.auditLog.create({
    data: {
      userId,
      chartId,
      action,
      payload: payload ?? {},
      ipAddress: request?.headers.get("x-forwarded-for") ?? null,
      userAgent: request?.headers.get("user-agent") ?? null,
    },
  });
}
```

---

## 5. Backend API Routes

### Auth route (`src/app/api/auth/[...nextauth]/route.ts`)

```typescript
import { handlers } from "@/lib/auth";
export const { GET, POST } = handlers;
```

### Chart list + create (`src/app/api/charts/route.ts`)

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const charts = await prisma.chart.findMany({
    orderBy: { updatedAt: "desc" },
    include: { _count: { select: { nodes: true, versions: true } } },
  });

  return NextResponse.json(charts);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    requirePermission(session.user.role, "chart:create");
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const { name, description, metadata } = body;

  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

  const chart = await prisma.chart.create({
    data: {
      name,
      slug: `${slug}-${Date.now()}`,
      description,
      metadata,
    },
  });

  await logAudit({
    userId: session.user.id,
    chartId: chart.id,
    action: "CHART_CREATED",
    payload: { name },
    request: req,
  });

  return NextResponse.json(chart, { status: 201 });
}
```

### Chart CRUD (`src/app/api/charts/[id]/route.ts`)

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { buildTree } from "@/lib/tree-utils";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const chart = await prisma.chart.findUnique({
    where: { id: params.id },
    include: { nodes: true },
  });
  if (!chart) return NextResponse.json({ error: "Not found" }, { status: 404 });

  return NextResponse.json({
    ...chart,
    tree: buildTree(chart.nodes),
  });
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    requirePermission(session.user.role, "chart:update");
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const { name, description, metadata, nodes } = body;

  // Save current state as a new version before updating
  const chart = await prisma.chart.findUnique({
    where: { id: params.id },
    include: { nodes: true, versions: { orderBy: { versionNum: "desc" }, take: 1 } },
  });
  if (!chart) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const nextVersionNum = (chart.versions[0]?.versionNum ?? 0) + 1;

  await prisma.$transaction(async (tx) => {
    // Snapshot current state
    await tx.chartVersion.create({
      data: {
        chartId: params.id,
        versionNum: nextVersionNum,
        snapshot: chart.nodes as object,
      },
    });

    // Delete & recreate nodes (simplest approach; use upsert for production)
    await tx.node.deleteMany({ where: { chartId: params.id } });
    if (nodes?.length) {
      await tx.node.createMany({ data: nodes.map((n: any) => ({ ...n, chartId: params.id })) });
    }

    // Update chart meta
    await tx.chart.update({
      where: { id: params.id },
      data: { name, description, metadata },
    });
  });

  await logAudit({
    userId: session.user.id,
    chartId: params.id,
    action: "CHART_UPDATED",
    payload: { versionSaved: nextVersionNum },
    request: req,
  });

  return NextResponse.json({ success: true, version: nextVersionNum });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    requirePermission(session.user.role, "chart:delete");
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await prisma.chart.delete({ where: { id: params.id } });

  await logAudit({
    userId: session.user.id,
    chartId: params.id,
    action: "CHART_DELETED",
    request: req,
  });

  return NextResponse.json({ success: true });
}
```

### Publish (`src/app/api/charts/[id]/publish/route.ts`)

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    requirePermission(session.user.role, "chart:publish");
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const chart = await prisma.chart.update({
    where: { id: params.id },
    data: { isPublished: true, publishedAt: new Date() },
  });

  await logAudit({
    userId: session.user.id,
    chartId: params.id,
    action: "CHART_PUBLISHED",
    request: req,
  });

  return NextResponse.json(chart);
}
```

### Rollback (`src/app/api/charts/[id]/rollback/route.ts`)

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    requirePermission(session.user.role, "chart:rollback");
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { versionId } = await req.json();

  const version = await prisma.chartVersion.findUnique({ where: { id: versionId } });
  if (!version) return NextResponse.json({ error: "Version not found" }, { status: 404 });

  const nodes = version.snapshot as any[];

  await prisma.$transaction(async (tx) => {
    await tx.node.deleteMany({ where: { chartId: params.id } });
    await tx.node.createMany({ data: nodes.map((n) => ({ ...n, chartId: params.id })) });
  });

  await logAudit({
    userId: session.user.id,
    chartId: params.id,
    action: "CHART_ROLLED_BACK",
    payload: { rolledBackToVersion: version.versionNum },
    request: req,
  });

  return NextResponse.json({ success: true, restoredVersion: version.versionNum });
}
```

### Versions list (`src/app/api/versions/[chartId]/route.ts`)

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(
  req: NextRequest,
  { params }: { params: { chartId: string } }
) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const versions = await prisma.chartVersion.findMany({
    where: { chartId: params.chartId },
    orderBy: { versionNum: "desc" },
    select: { id: true, versionNum: true, label: true, createdAt: true },
  });

  return NextResponse.json(versions);
}
```

### Audit log (`src/app/api/audit/route.ts`)

```typescript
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
  const limit = parseInt(searchParams.get("limit") ?? "50");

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
```

### User management (`src/app/api/users/route.ts`)

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import type { Role } from "@prisma/client";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try { requirePermission(session.user.role, "users:manage"); }
  catch { return NextResponse.json({ error: "Forbidden" }, { status: 403 }); }

  const users = await prisma.user.findMany({
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, email: true, image: true, role: true, isActive: true, createdAt: true },
  });

  return NextResponse.json(users);
}

export async function PATCH(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try { requirePermission(session.user.role, "users:manage"); }
  catch { return NextResponse.json({ error: "Forbidden" }, { status: 403 }); }

  const { userId, role, isActive } = await req.json();

  const user = await prisma.user.update({
    where: { id: userId },
    data: { role: role as Role, isActive },
  });

  await logAudit({
    userId: session.user.id,
    action: "USER_ROLE_CHANGED",
    payload: { targetUserId: userId, newRole: role, isActive },
    request: req,
  });

  return NextResponse.json(user);
}
```

---

## 6. Tree Utilities (`src/lib/tree-utils.ts`)

```typescript
export interface NodeData {
  id: string;
  parentId: string | null;
  label: string;
  title?: string;
  department?: string;
  email?: string;
  avatarUrl?: string;
  order: number;
  metadata?: Record<string, unknown>;
  children?: NodeData[];
}

/** Convert flat node list → nested tree */
export function buildTree(nodes: NodeData[]): NodeData[] {
  const map = new Map<string, NodeData>();
  const roots: NodeData[] = [];

  // Clone nodes with empty children arrays
  nodes.forEach((n) => map.set(n.id, { ...n, children: [] }));

  nodes.forEach((n) => {
    const node = map.get(n.id)!;
    if (!n.parentId) {
      roots.push(node);
    } else {
      const parent = map.get(n.parentId);
      if (parent) parent.children!.push(node);
    }
  });

  // Sort children by order
  const sortChildren = (node: NodeData) => {
    node.children?.sort((a, b) => a.order - b.order);
    node.children?.forEach(sortChildren);
  };
  roots.sort((a, b) => a.order - b.order);
  roots.forEach(sortChildren);

  return roots;
}

/** Convert nested tree → flat list (for saves) */
export function flattenTree(
  nodes: NodeData[],
  parentId: string | null = null
): Omit<NodeData, "children">[] {
  return nodes.flatMap((node, i) => {
    const { children, ...flat } = node;
    return [
      { ...flat, parentId, order: i },
      ...flattenTree(children ?? [], node.id),
    ];
  });
}

/** Find a node anywhere in the tree by id */
export function findNode(nodes: NodeData[], id: string): NodeData | null {
  for (const n of nodes) {
    if (n.id === id) return n;
    const found = findNode(n.children ?? [], id);
    if (found) return found;
  }
  return null;
}

/** Remove a node from the tree (returns new tree) */
export function removeNode(nodes: NodeData[], id: string): NodeData[] {
  return nodes
    .filter((n) => n.id !== id)
    .map((n) => ({ ...n, children: removeNode(n.children ?? [], id) }));
}

/** Move a node to a new parent */
export function moveNode(
  nodes: NodeData[],
  nodeId: string,
  newParentId: string | null
): NodeData[] {
  const target = findNode(nodes, nodeId);
  if (!target) return nodes;

  const withoutNode = removeNode(nodes, nodeId);

  if (newParentId === null) {
    return [...withoutNode, { ...target, parentId: null }];
  }

  const insertIntoParent = (ns: NodeData[]): NodeData[] =>
    ns.map((n) => {
      if (n.id === newParentId) {
        return {
          ...n,
          children: [...(n.children ?? []), { ...target, parentId: newParentId }],
        };
      }
      return { ...n, children: insertIntoParent(n.children ?? []) };
    });

  return insertIntoParent(withoutNode);
}
```

---

## 7. Frontend Components

### Types (`src/types/index.ts`)

```typescript
import type { Role } from "@prisma/client";

export interface SessionUser {
  id: string;
  name?: string | null;
  email?: string | null;
  image?: string | null;
  role: Role;
  isActive: boolean;
}

export interface ChartListItem {
  id: string;
  name: string;
  slug: string;
  description?: string;
  isPublished: boolean;
  publishedAt?: string;
  updatedAt: string;
  _count: { nodes: number; versions: number };
}

export interface NodeData {
  id: string;
  parentId: string | null;
  label: string;
  title?: string;
  department?: string;
  email?: string;
  avatarUrl?: string;
  order: number;
  metadata?: Record<string, unknown>;
  children?: NodeData[];
}
```

### OrgChart Viewer (`src/components/org-chart/OrgChartViewer.tsx`)

```tsx
"use client";

import React from "react";
import type { NodeData } from "@/types";

interface Props {
  tree: NodeData[];
  className?: string;
}

export function OrgChartViewer({ tree, className }: Props) {
  return (
    <div className={`overflow-auto p-6 ${className ?? ""}`}>
      <div className="flex flex-col items-center gap-0">
        {tree.map((node) => (
          <TreeNode key={node.id} node={node} isRoot />
        ))}
      </div>
    </div>
  );
}

function TreeNode({ node, isRoot }: { node: NodeData; isRoot?: boolean }) {
  const hasChildren = node.children && node.children.length > 0;

  return (
    <div className="flex flex-col items-center">
      {/* Connector line coming down from parent */}
      {!isRoot && (
        <div className="w-px h-8 bg-border" />
      )}

      {/* Node card */}
      <NodeCard node={node} />

      {hasChildren && (
        <>
          {/* Vertical line down from card */}
          <div className="w-px h-8 bg-border" />

          {/* Horizontal connector bar */}
          {node.children!.length > 1 && (
            <div className="relative flex items-start">
              {/* The horizontal line */}
              <div
                className="absolute top-0 bg-border"
                style={{
                  left: "calc(50% / " + node.children!.length + ")",
                  right: "calc(50% / " + node.children!.length + ")",
                  height: "1px",
                }}
              />
            </div>
          )}

          {/* Children row */}
          <div className="flex flex-row items-start gap-6 relative">
            {/* Horizontal bar behind children */}
            {node.children!.length > 1 && (
              <div className="absolute top-0 left-[calc(50%_/_var(--child-count))] right-[calc(50%_/_var(--child-count))] h-px bg-border" />
            )}
            {node.children!.map((child) => (
              <TreeNode key={child.id} node={child} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function NodeCard({ node }: { node: NodeData }) {
  return (
    <div className="
      relative z-10 flex flex-col items-center gap-1 p-4 w-44
      rounded-xl border border-border bg-card text-card-foreground
      shadow-sm hover:shadow-md transition-shadow duration-200
    ">
      {node.avatarUrl ? (
        <img
          src={node.avatarUrl}
          alt={node.label}
          className="w-10 h-10 rounded-full object-cover ring-2 ring-primary/20"
        />
      ) : (
        <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary font-semibold text-sm">
          {node.label.charAt(0).toUpperCase()}
        </div>
      )}
      <span className="text-sm font-semibold text-center leading-tight">{node.label}</span>
      {node.title && (
        <span className="text-xs text-muted-foreground text-center">{node.title}</span>
      )}
      {node.department && (
        <span className="text-[10px] text-primary/70 bg-primary/10 px-2 py-0.5 rounded-full">
          {node.department}
        </span>
      )}
    </div>
  );
}
```

### OrgChart Editor (`src/components/org-chart/OrgChartEditor.tsx`)

```tsx
"use client";

import React, { useState, useCallback, useRef } from "react";
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { nanoid } from "nanoid";
import type { NodeData } from "@/types";
import { buildTree, flattenTree, moveNode } from "@/lib/tree-utils";
import { NodeEditModal } from "./NodeEditModal";
import { Button } from "@/components/ui/button";
import { Save, Plus, Eye, Upload } from "lucide-react";

interface Props {
  initialNodes: NodeData[];
  chartId: string;
  canEdit: boolean;
  canPublish: boolean;
  onSave: (nodes: NodeData[]) => Promise<void>;
  onPublish: () => Promise<void>;
}

export function OrgChartEditor({
  initialNodes,
  chartId,
  canEdit,
  canPublish,
  onSave,
  onPublish,
}: Props) {
  const [tree, setTree] = useState<NodeData[]>(() => buildTree(initialNodes));
  const [activeId, setActiveId] = useState<string | null>(null);
  const [editingNode, setEditingNode] = useState<NodeData | null>(null);
  const [saving, setSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const chartRef = useRef<HTMLDivElement>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  );

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  };

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      setActiveId(null);
      if (!over || active.id === over.id) return;

      setTree((prev) => moveNode(prev, active.id as string, over.id as string));
      setIsDirty(true);
    },
    []
  );

  const handleAddRoot = () => {
    const newNode: NodeData = {
      id: nanoid(),
      parentId: null,
      label: "New Person",
      title: "Title",
      order: tree.length,
      children: [],
    };
    setTree((prev) => [...prev, newNode]);
    setEditingNode(newNode);
    setIsDirty(true);
  };

  const handleNodeEdit = (node: NodeData) => {
    setEditingNode(node);
  };

  const handleNodeSave = (updated: NodeData) => {
    const updateInTree = (nodes: NodeData[]): NodeData[] =>
      nodes.map((n) =>
        n.id === updated.id
          ? { ...n, ...updated }
          : { ...n, children: updateInTree(n.children ?? []) }
      );
    setTree((prev) => updateInTree(prev));
    setEditingNode(null);
    setIsDirty(true);
  };

  const handleNodeAddChild = (parentId: string) => {
    const newNode: NodeData = {
      id: nanoid(),
      parentId,
      label: "New Person",
      title: "Title",
      order: 0,
      children: [],
    };
    const addChildInTree = (nodes: NodeData[]): NodeData[] =>
      nodes.map((n) =>
        n.id === parentId
          ? { ...n, children: [...(n.children ?? []), newNode] }
          : { ...n, children: addChildInTree(n.children ?? []) }
      );
    setTree((prev) => addChildInTree(prev));
    setEditingNode(newNode);
    setIsDirty(true);
  };

  const handleNodeDelete = (nodeId: string) => {
    const removeFromTree = (nodes: NodeData[]): NodeData[] =>
      nodes
        .filter((n) => n.id !== nodeId)
        .map((n) => ({ ...n, children: removeFromTree(n.children ?? []) }));
    setTree((prev) => removeFromTree(prev));
    setIsDirty(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(flattenTree(tree));
      setIsDirty(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-background/80 backdrop-blur sticky top-0 z-20">
        <div className="flex items-center gap-2">
          {canEdit && (
            <Button variant="outline" size="sm" onClick={handleAddRoot}>
              <Plus className="w-4 h-4 mr-1" />
              Add Root Node
            </Button>
          )}
        </div>
        <div className="flex items-center gap-2">
          {isDirty && (
            <span className="text-xs text-amber-500 font-medium">Unsaved changes</span>
          )}
          {canEdit && (
            <Button
              size="sm"
              variant="secondary"
              onClick={handleSave}
              disabled={saving || !isDirty}
            >
              <Save className="w-4 h-4 mr-1" />
              {saving ? "Saving..." : "Save"}
            </Button>
          )}
          {canPublish && (
            <Button size="sm" onClick={onPublish} disabled={isDirty}>
              <Upload className="w-4 h-4 mr-1" />
              Publish
            </Button>
          )}
        </div>
      </div>

      {/* Chart canvas */}
      <div className="flex-1 overflow-auto p-8" ref={chartRef} id="org-chart-canvas">
        <DndContext
          sensors={sensors}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <div className="flex flex-col items-center">
            {tree.map((node) => (
              <EditableTreeNode
                key={node.id}
                node={node}
                isRoot
                canEdit={canEdit}
                onEdit={handleNodeEdit}
                onAddChild={handleNodeAddChild}
                onDelete={handleNodeDelete}
                activeId={activeId}
              />
            ))}
          </div>
          <DragOverlay>
            {activeId && (
              <div className="p-3 rounded-xl border border-primary bg-card shadow-xl opacity-90 text-sm font-medium">
                Moving node...
              </div>
            )}
          </DragOverlay>
        </DndContext>
      </div>

      {/* Node edit modal */}
      {editingNode && (
        <NodeEditModal
          node={editingNode}
          onSave={handleNodeSave}
          onClose={() => setEditingNode(null)}
        />
      )}
    </div>
  );
}

// ─── Draggable + Droppable node ───────────────────────────────────────────────

interface EditableNodeProps {
  node: NodeData;
  isRoot?: boolean;
  canEdit: boolean;
  onEdit: (node: NodeData) => void;
  onAddChild: (parentId: string) => void;
  onDelete: (nodeId: string) => void;
  activeId: string | null;
}

function EditableTreeNode({
  node,
  isRoot,
  canEdit,
  onEdit,
  onAddChild,
  onDelete,
  activeId,
}: EditableNodeProps) {
  const { attributes, listeners, setNodeRef: setDragRef, isDragging } = useDraggable({
    id: node.id,
    disabled: !canEdit,
  });
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: node.id,
    disabled: !canEdit,
  });

  const hasChildren = node.children && node.children.length > 0;

  return (
    <div className="flex flex-col items-center">
      {!isRoot && <div className="w-px h-8 bg-border" />}

      {/* Droppable + Draggable card */}
      <div
        ref={setDropRef}
        className={`
          relative group z-10 p-4 w-44 rounded-xl border bg-card
          transition-all duration-150 cursor-grab active:cursor-grabbing
          ${isDragging ? "opacity-30 scale-95" : ""}
          ${isOver && !isDragging ? "border-primary ring-2 ring-primary/30 shadow-lg" : "border-border shadow-sm"}
        `}
      >
        <div ref={setDragRef} {...listeners} {...attributes} className="flex flex-col items-center gap-1">
          {node.avatarUrl ? (
            <img src={node.avatarUrl} alt={node.label}
              className="w-10 h-10 rounded-full object-cover ring-2 ring-primary/20" />
          ) : (
            <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary font-semibold text-sm">
              {node.label.charAt(0).toUpperCase()}
            </div>
          )}
          <span className="text-sm font-semibold text-center leading-tight">{node.label}</span>
          {node.title && <span className="text-xs text-muted-foreground text-center">{node.title}</span>}
          {node.department && (
            <span className="text-[10px] text-primary/70 bg-primary/10 px-2 py-0.5 rounded-full">
              {node.department}
            </span>
          )}
        </div>

        {/* Action buttons on hover */}
        {canEdit && (
          <div className="absolute -top-2 -right-2 hidden group-hover:flex gap-1 z-20">
            <button
              onClick={() => onEdit(node)}
              className="w-5 h-5 rounded-full bg-blue-500 text-white text-[10px] flex items-center justify-center hover:bg-blue-600"
              title="Edit"
            >✎</button>
            <button
              onClick={() => onAddChild(node.id)}
              className="w-5 h-5 rounded-full bg-green-500 text-white text-[10px] flex items-center justify-center hover:bg-green-600"
              title="Add child"
            >+</button>
            {!isRoot && (
              <button
                onClick={() => onDelete(node.id)}
                className="w-5 h-5 rounded-full bg-red-500 text-white text-[10px] flex items-center justify-center hover:bg-red-600"
                title="Delete"
              >×</button>
            )}
          </div>
        )}
      </div>

      {/* Children */}
      {hasChildren && (
        <>
          <div className="w-px h-8 bg-border" />
          <div className="flex flex-row items-start gap-6 relative">
            {node.children!.map((child) => (
              <EditableTreeNode
                key={child.id}
                node={child}
                canEdit={canEdit}
                onEdit={onEdit}
                onAddChild={onAddChild}
                onDelete={onDelete}
                activeId={activeId}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
```

### Node Edit Modal (`src/components/org-chart/NodeEditModal.tsx`)

```tsx
"use client";

import React, { useState } from "react";
import type { NodeData } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { X } from "lucide-react";

interface Props {
  node: NodeData;
  onSave: (node: NodeData) => void;
  onClose: () => void;
}

export function NodeEditModal({ node, onSave, onClose }: Props) {
  const [form, setForm] = useState({
    label: node.label,
    title: node.title ?? "",
    department: node.department ?? "",
    email: node.email ?? "",
    avatarUrl: node.avatarUrl ?? "",
  });

  const [customFields, setCustomFields] = useState<[string, string][]>(
    Object.entries((node.metadata as Record<string, string>) ?? {})
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...node,
      ...form,
      metadata: Object.fromEntries(customFields),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm">
      <div className="w-full max-w-md bg-card border border-border rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between p-6 border-b border-border">
          <h2 className="text-lg font-semibold">Edit Node</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {(["label", "title", "department", "email", "avatarUrl"] as const).map((field) => (
            <div key={field}>
              <Label className="capitalize">{field === "avatarUrl" ? "Avatar URL" : field}</Label>
              <Input
                value={form[field]}
                onChange={(e) => setForm((p) => ({ ...p, [field]: e.target.value }))}
                placeholder={field}
                className="mt-1"
                required={field === "label"}
              />
            </div>
          ))}

          {/* Custom metadata fields */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <Label>Custom Fields</Label>
              <button
                type="button"
                className="text-xs text-primary hover:underline"
                onClick={() => setCustomFields((p) => [...p, ["", ""]])}
              >
                + Add field
              </button>
            </div>
            <div className="space-y-2">
              {customFields.map(([k, v], i) => (
                <div key={i} className="flex gap-2">
                  <Input
                    placeholder="Field name"
                    value={k}
                    onChange={(e) =>
                      setCustomFields((p) => p.map((f, j) => j === i ? [e.target.value, f[1]] : f))
                    }
                    className="flex-1"
                  />
                  <Input
                    placeholder="Value"
                    value={v}
                    onChange={(e) =>
                      setCustomFields((p) => p.map((f, j) => j === i ? [f[0], e.target.value] : f))
                    }
                    className="flex-1"
                  />
                  <button
                    type="button"
                    onClick={() => setCustomFields((p) => p.filter((_, j) => j !== i))}
                    className="text-red-500 hover:text-red-700"
                  >×</button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit">Save Node</Button>
          </div>
        </form>
      </div>
    </div>
  );
}
```

### Export Menu (`src/components/export/ExportMenu.tsx`)

```tsx
"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Download, Image, FileText } from "lucide-react";
import { toPng } from "html-to-image";
import jsPDF from "jspdf";

interface Props {
  canvasId?: string; // id of the element to capture
  chartName: string;
}

export function ExportMenu({ canvasId = "org-chart-canvas", chartName }: Props) {
  const [exporting, setExporting] = useState(false);

  const getElement = () => document.getElementById(canvasId);

  const exportPNG = async () => {
    const el = getElement();
    if (!el) return;
    setExporting(true);
    try {
      const dataUrl = await toPng(el, { backgroundColor: "transparent", pixelRatio: 2 });
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `${chartName.replace(/\s/g, "-")}.png`;
      a.click();
    } finally {
      setExporting(false);
    }
  };

  const exportPDF = async () => {
    const el = getElement();
    if (!el) return;
    setExporting(true);
    try {
      const dataUrl = await toPng(el, { backgroundColor: "#ffffff", pixelRatio: 2 });
      const img = new Image();
      img.src = dataUrl;
      await new Promise((r) => (img.onload = r));

      const pdf = new jsPDF({
        orientation: img.width > img.height ? "landscape" : "portrait",
        unit: "px",
        format: [img.width, img.height],
      });
      pdf.addImage(dataUrl, "PNG", 0, 0, img.width, img.height);
      pdf.save(`${chartName.replace(/\s/g, "-")}.pdf`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        onClick={exportPNG}
        disabled={exporting}
      >
        <Image className="w-4 h-4 mr-1" />
        PNG
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={exportPDF}
        disabled={exporting}
      >
        <FileText className="w-4 h-4 mr-1" />
        PDF
      </Button>
    </div>
  );
}
```

---

## 8. Frontend Pages

### Dashboard (`src/app/(dashboard)/dashboard/page.tsx`)

```tsx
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
    <div className="p-6 space-y-8">
      <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {stats.map((s) => (
          <Link
            key={s.label}
            href={s.href}
            className="p-6 rounded-2xl border border-border bg-card hover:bg-accent transition-colors"
          >
            <div className="text-4xl font-bold tabular-nums">{s.value}</div>
            <div className="text-sm text-muted-foreground mt-1">{s.label}</div>
          </Link>
        ))}
      </div>

      {/* Recent audit */}
      {recentAudit.length > 0 && (
        <div className="rounded-2xl border border-border bg-card overflow-hidden">
          <div className="p-4 border-b border-border flex items-center justify-between">
            <h2 className="font-semibold">Recent Activity</h2>
            <Link href="/admin/audit" className="text-sm text-primary hover:underline">
              View all →
            </Link>
          </div>
          <ul className="divide-y divide-border">
            {recentAudit.map((log) => (
              <li key={log.id} className="px-4 py-3 flex items-center gap-3 text-sm">
                <span className="font-mono text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded">
                  {log.action}
                </span>
                <span className="text-muted-foreground">
                  {log.user?.name ?? "System"}{" "}
                  {log.chart ? `→ ${log.chart.name}` : ""}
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
```

### Chart Editor Page (`src/app/(dashboard)/charts/[id]/page.tsx`)

```tsx
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect, notFound } from "next/navigation";
import { can } from "@/lib/rbac";
import { OrgChartEditor } from "@/components/org-chart/OrgChartEditor";
import { ExportMenu } from "@/components/export/ExportMenu";
import { buildTree } from "@/lib/tree-utils";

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

  return (
    <div className="flex flex-col h-[calc(100vh-64px)]">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-border">
        <div>
          <h1 className="text-xl font-bold">{chart.name}</h1>
          {chart.description && (
            <p className="text-sm text-muted-foreground">{chart.description}</p>
          )}
        </div>
        <div className="flex items-center gap-3">
          <ExportMenu chartName={chart.name} />
          <a
            href={`/charts/${chart.slug}`}
            target="_blank"
            className="text-sm text-primary hover:underline"
          >
            Public view ↗
          </a>
        </div>
      </div>

      {/* Editor — client component */}
      <OrgChartEditor
        initialNodes={chart.nodes as any}
        chartId={chart.id}
        canEdit={canEdit}
        canPublish={canPublish}
        onSave={async (nodes) => {
          "use server";
          // Handled client-side via fetch to PUT /api/charts/[id]
        }}
        onPublish={async () => {
          "use server";
          // Handled client-side via fetch to POST /api/charts/[id]/publish
        }}
      />
    </div>
  );
}
```

> **Note:** For the editor page, the `onSave` and `onPublish` callbacks should be implemented client-side via `fetch()` calls since `OrgChartEditor` is a client component. Use a thin client wrapper page to connect them.

### Public Viewer (`src/app/(public)/charts/[slug]/page.tsx`)

```tsx
import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { OrgChartViewer } from "@/components/org-chart/OrgChartViewer";
import { buildTree } from "@/lib/tree-utils";
import type { Metadata } from "next";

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

  const tree = buildTree(chart.nodes as any);

  return (
    <main className="min-h-screen bg-background">
      <header className="border-b border-border px-6 py-4">
        <h1 className="text-2xl font-bold">{chart.name}</h1>
        {chart.description && (
          <p className="text-muted-foreground mt-1">{chart.description}</p>
        )}
        {chart.publishedAt && (
          <p className="text-xs text-muted-foreground mt-1">
            Published {new Date(chart.publishedAt).toLocaleDateString()}
          </p>
        )}
      </header>
      <OrgChartViewer tree={tree} id="org-chart-canvas" />
    </main>
  );
}
```

### Version History (`src/app/(dashboard)/charts/[id]/history/page.tsx`)

```tsx
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { can } from "@/lib/rbac";
import { RollbackButton } from "./RollbackButton"; // client component

export default async function HistoryPage({
  params,
}: {
  params: { id: string };
}) {
  const session = await auth();
  if (!session) redirect("/login");

  const versions = await prisma.chartVersion.findMany({
    where: { chartId: params.id },
    orderBy: { versionNum: "desc" },
  });

  const canRollback = can(session.user.role, "chart:rollback");

  return (
    <div className="p-6 space-y-6">
      <h1 className="text-2xl font-bold">Version History</h1>
      <div className="rounded-2xl border border-border overflow-hidden">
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
              <tr key={v.id} className="hover:bg-muted/30 transition-colors">
                <td className="px-4 py-3 font-mono">v{v.versionNum}</td>
                <td className="px-4 py-3 text-muted-foreground">{v.label ?? "—"}</td>
                <td className="px-4 py-3 text-muted-foreground">
                  {new Date(v.createdAt).toLocaleString()}
                </td>
                {canRollback && (
                  <td className="px-4 py-3 text-right">
                    <RollbackButton chartId={params.id} versionId={v.id} versionNum={v.versionNum} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
```

### Admin Users Page (`src/app/(dashboard)/admin/users/page.tsx`)

```tsx
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { can } from "@/lib/rbac";
import { UserRoleSelect } from "./UserRoleSelect"; // client component

export default async function UsersPage() {
  const session = await auth();
  if (!session || !can(session.user.role, "users:manage")) redirect("/dashboard");

  const users = await prisma.user.findMany({
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="p-6 space-y-6">
      <h1 className="text-2xl font-bold">User Management</h1>
      <div className="rounded-2xl border border-border overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th className="px-4 py-3 text-left">User</th>
              <th className="px-4 py-3 text-left">Role</th>
              <th className="px-4 py-3 text-left">Status</th>
              <th className="px-4 py-3 text-left">Joined</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {users.map((user) => (
              <tr key={user.id} className="hover:bg-muted/30">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    {user.image && (
                      <img src={user.image} className="w-8 h-8 rounded-full" alt="" />
                    )}
                    <div>
                      <div className="font-medium">{user.name}</div>
                      <div className="text-xs text-muted-foreground">{user.email}</div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <UserRoleSelect
                    userId={user.id}
                    currentRole={user.role}
                    isCurrentUser={user.id === session.user.id}
                  />
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`text-xs px-2 py-1 rounded-full font-medium ${
                      user.isActive
                        ? "bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400"
                        : "bg-red-100 text-red-700 dark:bg-red-900/20 dark:text-red-400"
                    }`}
                  >
                    {user.isActive ? "Active" : "Disabled"}
                  </span>
                </td>
                <td className="px-4 py-3 text-muted-foreground">
                  {new Date(user.createdAt).toLocaleDateString()}
                </td>
                <td className="px-4 py-3 text-right">
                  {/* Toggle active button — client component */}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
```

### Dashboard Layout with Sidebar (`src/app/(dashboard)/layout.tsx`)

```tsx
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Sidebar } from "@/components/layout/Sidebar";
import { TopBar } from "@/components/layout/TopBar";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  if (!session) redirect("/login");
  if (!session.user.isActive) redirect("/login?error=account_disabled");

  return (
    <div className="flex h-screen bg-background">
      <Sidebar role={session.user.role} />
      <div className="flex flex-col flex-1 overflow-hidden">
        <TopBar user={session.user} />
        <main className="flex-1 overflow-auto">{children}</main>
      </div>
    </div>
  );
}
```

### Sidebar (`src/components/layout/Sidebar.tsx`)

```tsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@prisma/client";
import { can } from "@/lib/rbac";
import {
  LayoutDashboard,
  GitBranch,
  Users,
  ScrollText,
  Settings,
} from "lucide-react";

interface Props {
  role: Role;
}

export function Sidebar({ role }: Props) {
  const pathname = usePathname();

  const navItems = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, always: true },
    { href: "/charts", label: "Org Charts", icon: GitBranch, always: true },
    { href: "/admin/users", label: "Users", icon: Users, permission: "users:manage" as const },
    { href: "/admin/audit", label: "Audit Log", icon: ScrollText, permission: "audit:view" as const },
  ].filter((item) => item.always || (item.permission && can(role, item.permission)));

  return (
    <aside className="w-60 border-r border-border bg-card flex flex-col h-full shrink-0">
      {/* Logo */}
      <div className="px-6 py-5 border-b border-border">
        <span className="font-bold text-lg tracking-tight">OrgChart</span>
        <span className="text-primary">·</span>
        <span className="font-bold text-lg">Manager</span>
      </div>

      {/* Nav */}
      <nav className="flex-1 p-3 space-y-1">
        {navItems.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(href + "/");
          return (
            <Link
              key={href}
              href={href}
              className={`
                flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium
                transition-colors duration-150
                ${active
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
                }
              `}
            >
              <Icon className="w-4 h-4" />
              {label}
            </Link>
          );
        })}
      </nav>

      {/* Role badge */}
      <div className="p-4 border-t border-border">
        <span className="text-xs text-muted-foreground">Logged in as </span>
        <span className="text-xs font-semibold">{role.replace("_", " ")}</span>
      </div>
    </aside>
  );
}
```

### Theme Toggle (`src/components/layout/ThemeToggle.tsx`)

```tsx
"use client";

import { useTheme } from "next-themes";
import { Sun, Moon } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
      aria-label="Toggle theme"
    >
      <Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
      <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
    </Button>
  );
}
```

### Login Page (`src/app/(auth)/login/page.tsx`)

```tsx
"use client";

import { signIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";

export default function LoginPage() {
  const params = useSearchParams();
  const error = params.get("error");

  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="w-full max-w-sm p-8 rounded-2xl border border-border bg-card shadow-xl space-y-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold">OrgChart Manager</h1>
          <p className="text-muted-foreground text-sm mt-2">
            Sign in to manage your organization charts
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-destructive/10 text-destructive text-sm text-center">
            {error === "account_disabled"
              ? "Your account has been disabled. Contact an administrator."
              : "Authentication failed. Please try again."}
          </div>
        )}

        <Button
          className="w-full"
          onClick={() => signIn("google", { callbackUrl: "/dashboard" })}
        >
          <svg className="w-4 h-4 mr-2" viewBox="0 0 24 24">
            <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
            <path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
            <path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
            <path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
          </svg>
          Continue with Google
        </Button>

        <p className="text-center text-xs text-muted-foreground">
          Access is managed by your organization's administrator.
        </p>
      </div>
    </div>
  );
}
```

---

## 9. Tailwind & Theme Config

### `tailwind.config.ts`

```typescript
import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        border: "hsl(var(--border))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
    },
  },
  plugins: [],
};

export default config;
```

### `src/app/globals.css`

```css
@tailwind base;
@tailwind components;
@tailwind utilities;

@layer base {
  :root {
    --background: 0 0% 100%;
    --foreground: 224 71% 4%;
    --card: 0 0% 100%;
    --card-foreground: 224 71% 4%;
    --border: 220 13% 91%;
    --primary: 220 90% 56%;
    --primary-foreground: 0 0% 100%;
    --muted: 220 14% 96%;
    --muted-foreground: 220 9% 46%;
    --accent: 220 14% 96%;
    --accent-foreground: 224 71% 4%;
    --destructive: 0 84% 60%;
    --destructive-foreground: 0 0% 100%;
    --radius: 0.75rem;
  }

  .dark {
    --background: 224 71% 4%;
    --foreground: 213 31% 91%;
    --card: 222 47% 8%;
    --card-foreground: 213 31% 91%;
    --border: 216 34% 17%;
    --primary: 220 90% 60%;
    --primary-foreground: 0 0% 100%;
    --muted: 223 47% 11%;
    --muted-foreground: 215 20% 55%;
    --accent: 216 34% 17%;
    --accent-foreground: 213 31% 91%;
    --destructive: 0 63% 31%;
    --destructive-foreground: 0 0% 100%;
  }
}

* {
  @apply border-border;
}

body {
  @apply bg-background text-foreground;
}
```

### Root Layout (`src/app/layout.tsx`)

```tsx
import type { Metadata } from "next";
import { ThemeProvider } from "next-themes";
import "./globals.css";

export const metadata: Metadata = {
  title: "OrgChart Manager",
  description: "Modern organizational chart management",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
```

---

## 10. Seeding Script (`prisma/seed.ts`)

```typescript
import { PrismaClient, Role } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("🌱 Seeding database...");

  // Create users
  const superAdmin = await prisma.user.upsert({
    where: { email: "superadmin@example.com" },
    update: {},
    create: {
      name: "Super Admin",
      email: "superadmin@example.com",
      role: Role.SUPER_ADMIN,
      emailVerified: new Date(),
    },
  });

  const admin = await prisma.user.upsert({
    where: { email: "admin@example.com" },
    update: {},
    create: {
      name: "Admin User",
      email: "admin@example.com",
      role: Role.ADMIN,
      emailVerified: new Date(),
    },
  });

  const superUser = await prisma.user.upsert({
    where: { email: "user@example.com" },
    update: {},
    create: {
      name: "Super User",
      email: "user@example.com",
      role: Role.SUPER_USER,
      emailVerified: new Date(),
    },
  });

  console.log("✅ Users created:", { superAdmin: superAdmin.id, admin: admin.id });

  // Create a sample org chart
  const chart = await prisma.chart.upsert({
    where: { slug: "engineering-team-seed" },
    update: {},
    create: {
      name: "Engineering Team",
      slug: "engineering-team-seed",
      description: "Software Engineering Department",
      isPublished: true,
      publishedAt: new Date(),
    },
  });

  // Seed nodes (flat list with parent references)
  await prisma.node.deleteMany({ where: { chartId: chart.id } });

  const cto = await prisma.node.create({
    data: {
      chartId: chart.id,
      parentId: null,
      label: "Alice Chen",
      title: "Chief Technology Officer",
      department: "Engineering",
      email: "alice@example.com",
      order: 0,
    },
  });

  const vpEng = await prisma.node.create({
    data: {
      chartId: chart.id,
      parentId: cto.id,
      label: "Bob Martinez",
      title: "VP of Engineering",
      department: "Engineering",
      order: 0,
    },
  });

  const vpProduct = await prisma.node.create({
    data: {
      chartId: chart.id,
      parentId: cto.id,
      label: "Carol Smith",
      title: "VP of Product",
      department: "Product",
      order: 1,
    },
  });

  const nodes = [
    { label: "David Kim", title: "Senior Engineer", parentId: vpEng.id, department: "Backend", order: 0 },
    { label: "Eva Johnson", title: "Senior Engineer", parentId: vpEng.id, department: "Frontend", order: 1 },
    { label: "Frank Lee", title: "DevOps Engineer", parentId: vpEng.id, department: "Infrastructure", order: 2 },
    { label: "Grace Wu", title: "Product Manager", parentId: vpProduct.id, department: "Product", order: 0 },
    { label: "Henry Davis", title: "UX Designer", parentId: vpProduct.id, department: "Design", order: 1 },
  ];

  for (const node of nodes) {
    await prisma.node.create({
      data: { chartId: chart.id, ...node },
    });
  }

  // Initial version snapshot
  const allNodes = await prisma.node.findMany({ where: { chartId: chart.id } });
  await prisma.chartVersion.create({
    data: {
      chartId: chart.id,
      versionNum: 1,
      label: "Initial seed",
      snapshot: allNodes as object,
    },
  });

  // Audit log entries
  await prisma.auditLog.createMany({
    data: [
      { userId: superAdmin.id, chartId: chart.id, action: "CHART_CREATED", payload: { name: "Engineering Team" } },
      { userId: superAdmin.id, chartId: chart.id, action: "CHART_PUBLISHED", payload: {} },
    ],
  });

  console.log("✅ Chart seeded:", chart.id);
  console.log("🎉 Seeding complete!");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
```

Add to `package.json`:
```json
{
  "prisma": {
    "seed": "tsx prisma/seed.ts"
  }
}
```

---

## 11. Environment Variables (`.env.local`)

```bash
# Database
DATABASE_URL="postgresql://user:password@localhost:5432/orgchart_db"

# NextAuth
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="generate-with: openssl rand -base64 32"

# Google OAuth (from console.cloud.google.com)
GOOGLE_CLIENT_ID="your-client-id.apps.googleusercontent.com"
GOOGLE_CLIENT_SECRET="your-client-secret"
```

---

## 12. `package.json` — Key Dependencies

```json
{
  "dependencies": {
    "next": "^14.2.0",
    "react": "^18.3.0",
    "react-dom": "^18.3.0",
    "typescript": "^5.4.0",
    "@prisma/client": "^5.14.0",
    "next-auth": "^5.0.0-beta",
    "@auth/prisma-adapter": "^2.3.0",
    "@dnd-kit/core": "^6.1.0",
    "@dnd-kit/sortable": "^8.0.0",
    "html-to-image": "^1.11.11",
    "jspdf": "^2.5.1",
    "next-themes": "^0.3.0",
    "nanoid": "^5.0.7",
    "tailwindcss": "^3.4.4",
    "lucide-react": "^0.395.0",
    "clsx": "^2.1.1",
    "tailwind-merge": "^2.3.0"
  },
  "devDependencies": {
    "prisma": "^5.14.0",
    "tsx": "^4.15.7",
    "@types/node": "^20.14.0",
    "@types/react": "^18.3.3"
  }
}
```

---

## 13. Deployment

### Vercel (Recommended)

```bash
# Install Vercel CLI
npm i -g vercel

# Deploy
vercel --prod
```

Add environment variables in Vercel dashboard under **Settings → Environment Variables**.

### Supabase (PostgreSQL)

1. Create a project at [supabase.com](https://supabase.com)
2. Copy the **Connection String** (Transaction Mode, port 6543)
3. Set as `DATABASE_URL` — append `?pgbouncer=true&connection_limit=1`

### Google OAuth Setup

1. Go to [console.cloud.google.com](https://console.cloud.google.com)
2. Create a project → **APIs & Services → Credentials → OAuth 2.0 Client**
3. Authorized redirect URIs:
   - `http://localhost:3000/api/auth/callback/google` (dev)
   - `https://your-domain.com/api/auth/callback/google` (prod)

### Initial Setup Commands

```bash
# Clone & install
git clone <repo> && cd orgchart-manager
npm install

# Setup DB
npx prisma generate
npx prisma migrate dev --name init

# Seed
npx prisma db seed

# Run dev
npm run dev
```

### Docker Compose (Self-hosted alternative)

```yaml
version: "3.8"
services:
  app:
    build: .
    ports: ["3000:3000"]
    env_file: .env
    depends_on: [db]

  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: orgchart_db
      POSTGRES_USER: user
      POSTGRES_PASSWORD: password
    volumes:
      - postgres_data:/var/lib/postgresql/data
    ports: ["5432:5432"]

volumes:
  postgres_data:
```

```dockerfile
# Dockerfile
FROM node:20-alpine AS base
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npx prisma generate
RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=base /app/.next ./.next
COPY --from=base /app/node_modules ./node_modules
COPY --from=base /app/package.json ./
EXPOSE 3000
CMD ["npm", "start"]
```

---

## 14. Next.js Middleware (Route Protection)

### `src/middleware.ts`

```typescript
import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PUBLIC_PATHS = ["/login", "/charts/", "/api/auth/"];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Allow public paths
  if (PUBLIC_PATHS.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  // Require auth for everything else
  const session = await auth();
  if (!session) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|public/).*)"],
};
```

---

## 15. TypeScript Session Augmentation (`src/types/next-auth.d.ts`)

```typescript
import type { DefaultSession } from "next-auth";
import type { Role } from "@prisma/client";

declare module "next-auth" {
  interface Session {
    user: DefaultSession["user"] & {
      id: string;
      role: Role;
      isActive: boolean;
    };
  }
}
```

---

## Summary & Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                         Browser                                  │
│  Public /charts/[slug]  │  Protected /dashboard (auth required) │
└────────────┬────────────┴──────────────┬────────────────────────┘
             │ SSR/RSC                   │ SSR + Client Components
             ▼                           ▼
┌─────────────────────────────────────────────────────────────────┐
│                    Next.js App (Vercel)                          │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────────┐  │
│  │ Page RSCs    │  │ API Routes   │  │ NextAuth.js v5       │  │
│  │ (SSR/SSG)    │  │ REST         │  │ Google OAuth         │  │
│  └──────────────┘  └──────┬───────┘  └──────────────────────┘  │
│                            │ Prisma ORM                          │
└────────────────────────────┼────────────────────────────────────┘
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                  PostgreSQL (Supabase)                           │
│  users │ charts │ nodes │ chart_versions │ audit_logs           │
└─────────────────────────────────────────────────────────────────┘

RBAC Matrix:
┌──────────────────┬─────────────┬───────┬────────────┐
│ Permission        │ Super Admin │ Admin │ Super User │
├──────────────────┼─────────────┼───────┼────────────┤
│ chart:view        │      ✓      │   ✓   │     ✓      │
│ chart:create      │      ✓      │   ✓   │     ✗      │
│ chart:update      │      ✓      │   ✓   │     ✓      │
│ chart:delete      │      ✓      │   ✓   │     ✗      │
│ chart:publish     │      ✓      │   ✓   │     ✗      │
│ chart:rollback    │      ✓      │   ✗   │     ✗      │
│ users:manage      │      ✓      │   ✗   │     ✗      │
│ audit:view        │      ✓      │   ✗   │     ✗      │
└──────────────────┴─────────────┴───────┴────────────┘
```
