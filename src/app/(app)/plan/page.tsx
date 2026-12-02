import { Suspense } from "react";
import PlanView from "./plan-view";

export const metadata = { title: "Plan" };

export default function PlanPage() {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-600">Loading…</p>}>
      <PlanView />
    </Suspense>
  );
}
