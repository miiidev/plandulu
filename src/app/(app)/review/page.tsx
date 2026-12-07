import { Suspense } from "react";
import ReviewEditor from "./review-editor";

export const metadata = { title: "Review" };

export default function ReviewPage() {
  return (
    <Suspense fallback={<p className="p-4 text-[13px] leading-5 text-muted">Loading…</p>}>
      <ReviewEditor />
    </Suspense>
  );
}
