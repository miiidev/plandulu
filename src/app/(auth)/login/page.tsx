import { Suspense } from "react";
import LoginForm from "./login-form";

// Login screen (W-6 / D3). Mobile: the drenched deep-navy canvas with the
// ghost week + white sheet. Desktop (D3): 50/50 split — drenched left with
// the ghost week showcase, white auth panel right.
export default function LoginPage() {
  return (
    <div className="min-h-dvh bg-navy">
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
