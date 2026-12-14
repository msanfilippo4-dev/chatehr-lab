"use client";

import { Icon } from "@/components/ui/Icon";
import Image from "next/image";
import campus from "./campus.webp";
import "./login.css";
import { signIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

function LoginCard() {
  const params = useSearchParams();
  const [connectionError, setConnectionError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [testEmail, setTestEmail] = useState("e2e-student@fordham.edu");
  const [testRole, setTestRole] = useState("student");
  const [testAuth, setTestAuth] = useState(false);
  useEffect(() => {
    fetch("/api/auth/providers", { cache: "no-store" }).then((response) => (response.ok ? response.json() : {})).then((providers: Record<string, unknown>) => setTestAuth(Boolean(providers && providers["fordms-test"]))).catch(() => setTestAuth(false));
  }, []);
  const error = params.get("error");
  const reason = params.get("reason");
  const callbackUrl = params.get("callbackUrl") ?? "/";
  return <main className="login-page">
    <div className="login-frame">
      <section className="login-brand" aria-label="FordMS EHR">
        <div className="login-university"><span className="login-mark" aria-hidden="true">F</span>Fordham University</div>
        <h1>FordMS EHR</h1>
        <p>HINF 6105 · Electronic Health Records</p>
        <Image className="campus-plate" src={campus} alt="" priority unoptimized />
      </section>
      <section className="login-card" aria-labelledby="signin-title">
        <h2 id="signin-title">Course sign-in</h2>
        <p>Use your <strong>@fordham.edu</strong> Google account to open your practice EHR, assignments, grades, and instructor feedback.</p>
        {reason === "expired" && <div className="login-error" role="status">Your eight-hour session ended. Sign in with the same account on this browser to recover pending work.</div>}
        {error && <div className="login-error" role="alert">We couldn’t sign you in. Choose your verified Fordham account or contact your instructor.</div>}
        {connectionError && <div className="login-error" role="alert">We couldn’t connect to Google. Check your connection and try again.</div>}
        <button type="button" className="google-button" disabled={loading} aria-busy={loading} onClick={async () => {
          setLoading(true);
          setConnectionError(false);
          try { await signIn("google", { callbackUrl }); }
          catch { setConnectionError(true); }
          finally { setLoading(false); }
        }}>
          <svg className="google-g" width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.1 3.5-8.8Z" />
            <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3A7.2 7.2 0 0 1 5.2 14.3h-4v3.1A12 12 0 0 0 12 24Z" />
            <path fill="#FBBC05" d="M5.2 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8Z" />
            <path fill="#EA4335" d="M12 4.7c1.8 0 3.5.6 4.8 1.9l3.5-3.5A12 12 0 0 0 1.2 6.6l4 3.1A7.2 7.2 0 0 1 12 4.7Z" />
          </svg>
          {loading ? "Connecting to Google…" : "Continue with Fordham Google"}
        </button>
        <div className="login-privacy">
          <Icon name="shield" size={21} />
          <div>
            <h3>Teaching simulation</h3>
            <p>All patients and clinical events are fictional. Never enter real patient information. Your instructor can see your course activity.</p>
          </div>
        </div>
        {testAuth && <form className="test-auth" data-testid="test-auth" onSubmit={async (event) => {
          event.preventDefault();
          setLoading(true);
          try { await signIn("fordms-test", { email: testEmail, role: testRole, callbackUrl }); } finally { setLoading(false); }
        }}>
          <h3>Automated test sign-in</h3>
          <label>Test email<input aria-label="Test email" value={testEmail} onChange={(e) => setTestEmail(e.target.value)} /></label>
          <label>Role<select aria-label="Test role" value={testRole} onChange={(e) => setTestRole(e.target.value)}><option>student</option><option>instructor</option><option>admin</option></select></label>
          <button type="submit">Sign in as test account</button>
        </form>}
      </section>
    </div>
    <p className="login-footer">Fordham University · Applied Health Informatics</p>
  </main>;
}

export default function LoginPage() {
  return <Suspense fallback={<main className="login-page"><p>Loading secure course sign-in…</p></main>}><LoginCard /></Suspense>;
}
