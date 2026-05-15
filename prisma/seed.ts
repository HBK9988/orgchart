import { PrismaClient, Role } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("🌱 Seeding database...");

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

  await prisma.user.upsert({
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

  const allNodes = await prisma.node.findMany({ where: { chartId: chart.id } });
  await prisma.chartVersion.create({
    data: {
      chartId: chart.id,
      versionNum: 1,
      label: "Initial seed",
      snapshot: allNodes as object,
    },
  });

  await prisma.auditLog.createMany({
    data: [
      {
        userId: superAdmin.id,
        chartId: chart.id,
        action: "CHART_CREATED",
        payload: { name: "Engineering Team" },
      },
      {
        userId: superAdmin.id,
        chartId: chart.id,
        action: "CHART_PUBLISHED",
        payload: {},
      },
    ],
  });

  console.log("✅ Chart seeded:", chart.id);
  console.log("🎉 Seeding complete!");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
