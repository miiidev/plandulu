import { Suspense } from "react";
import LoginForm from "./login-form";

// Login screen. The form is a client component wrapped in Suspense because
// it reads search params (see Next.js missing-suspense-with-csr-bailout).
export default function LoginPage() {
  return (
    <div className="flex min-h-dvh flex-col justify-center px-6 py-12">
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
