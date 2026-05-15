import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { can } from "@/lib/rbac";
import { NewChartForm } from "./NewChartForm";

export default async function NewChartPage() {
  const session = await auth();
  if (!session) redirect("/login");
  if (!can(session.user.role, "chart:create")) redirect("/charts");

  return (
    <div className="space-y-6 p-6">
      <h1 className="text-2xl font-bold">New chart</h1>
      <NewChartForm />
    </div>
  );
}
