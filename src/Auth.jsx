import { useState, useEffect } from "react";
import { supabase } from "./supabase";
import { useAuth } from "./AuthContext";

const G = {
  bg: "#FFF", bg2: "#F5F5F5", bdr: "#D4D4D4",
  t1: "#111", t2: "#555", t3: "#888", tm: "#AAA",
  bk: "#000", wh: "#FFF",
};

const inp = {
  width: "100%", padding: "14px 16px", borderRadius: 12,
  border: `2px solid ${G.bdr}`, fontSize: 16, outline: "none",
  boxSizing: "border-box", color: G.t1, background: G.bg2, marginBottom: 10,
};

// ── Password Reset (shown when user arrives via reset-password link) ─────────
export function PasswordReset() {
  const [pw,   setPw]   = useState("");
  const [pw2,  setPw2]  = useState("");
  const [err,  setErr]  = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  const handle = async () => {
    setErr(""); setInfo("");
    if (pw.length < 6)    { setErr("Password must be at least 6 characters"); return; }
    if (pw !== pw2)        { setErr("Passwords do not match"); return; }
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: pw });
      if (error) setErr(error.message);
      else setInfo("Password updated! Signing you in…");
    } finally { setBusy(false); }
  };

  return (
    <div style={{ maxWidth: 390, margin: "0 auto", minHeight: "100dvh", display: "flex",
                  flexDirection: "column", justifyContent: "center", background: G.bg,
                  fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Helvetica Neue', sans-serif",
                  padding: "0 24px", boxSizing: "border-box" }}>
      <div style={{ textAlign: "center", marginBottom: 36 }}>
        <div style={{ width: 56, height: 56, borderRadius: 14, background: G.bk, color: G.wh,
                      display: "inline-flex", alignItems: "center", justifyContent: "center",
                      fontSize: 26, fontWeight: 800, marginBottom: 16 }}>₹</div>
        <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: -0.5 }}>Set New Password</div>
      </div>

      {err  && <div style={{ background: "#FFF0F0", border: "1.5px solid #FFCCCC", borderRadius: 10,
                             padding: "12px 16px", fontSize: 14, color: "#CC0000", marginBottom: 14 }}>{err}</div>}
      {info && <div style={{ background: "#F0FFF4", border: "1.5px solid #B2F2CC", borderRadius: 10,
                             padding: "12px 16px", fontSize: 14, color: "#007A33", marginBottom: 14 }}>{info}</div>}

      <input type="password" placeholder="New password" value={pw} onChange={e => setPw(e.target.value)}
             onKeyDown={e => e.key === "Enter" && handle()} style={inp} autoFocus />
      <input type="password" placeholder="Confirm password" value={pw2} onChange={e => setPw2(e.target.value)}
             onKeyDown={e => e.key === "Enter" && handle()} style={{ ...inp, marginBottom: 20 }} />

      <button onClick={handle} disabled={busy}
              style={{ width: "100%", padding: 16, borderRadius: 14, border: "none",
                       background: busy ? G.tm : G.bk, color: G.wh, fontSize: 18,
                       fontWeight: 700, cursor: busy ? "default" : "pointer" }}>
        {busy ? "…" : "Update Password"}
      </button>
    </div>
  );
}

// ── Main Auth screen ─────────────────────────────────────────────────────────
export default function Auth() {
  const { needsPasswordReset } = useAuth();
  if (needsPasswordReset) return <PasswordReset />;

  return <AuthInner />;
}

// Anonymous daily counts for the last 7 days, or null until (and unless) they load.
function useDailyCounts() {
  const [daily, setDaily] = useState(null);
  useEffect(() => {
    fetch("/api/stats").then(r => r.json())
      .then(d => { if (d.ok && Array.isArray(d.daily) && d.daily.some(x => x.count > 0)) setDaily(d.daily); })
      .catch(() => {}); // the page works without them
  }, []);
  return daily;
}

// The last 7 finished days as bars, busiest in black. Shows nothing if the numbers aren't there.
function WeekBars({ daily }) {
  const total = daily.reduce((sum, d) => sum + d.count, 0);
  const max = Math.max(...daily.map(d => d.count));
  const weekday = (day, style) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: style, timeZone: "UTC" });
  const busiest = daily.filter(d => d.count === max);
  const note = busiest.length === 1 ? `${weekday(busiest[0].day, "long")} was the busiest.` : "";
  return (
    <div>
      <div role="img" aria-label={`Expenses logged each day over the last 7 days. ${note}`}
           style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 8, height: "clamp(72px, 20dvh, 190px)" }}>
        {daily.map(d => (
          <div key={d.day} style={{ display: "grid", gridTemplateRows: "minmax(0, 1fr) auto" }}>
            <div style={{ alignSelf: "end", height: `${(d.count / max) * 100}%`, minHeight: 3, borderRadius: 6,
                          background: busiest.length === 1 && d.count === max ? G.t1 : "#DCDCDC" }} />
            <div style={{ fontSize: 13, lineHeight: "16px", marginTop: 6, color: "#666", textAlign: "center" }}>{weekday(d.day, "narrow")}</div>
          </div>
        ))}
      </div>
      <div style={{ fontSize: 16, lineHeight: 1.4, color: G.t2, marginTop: 14 }}>
        <strong style={{ color: G.t1 }}>{total.toLocaleString("en-IN")} expenses</strong> logged here in the last 7 days. {note}
      </div>
    </div>
  );
}

function AuthInner() {
  const [mode,     setMode]     = useState("start");   // "start" | "login" | "register" | "forgot"
  const [email,    setEmail]    = useState("");
  const [password, setPassword] = useState("");
  const [err,      setErr]      = useState("");
  const [info,     setInfo]     = useState("");
  const [busy,     setBusy]     = useState(false);
  const daily = useDailyCounts();

  // Coming back from Google's page with the back button restores this page as it was left,
  // with the buttons still disabled.
  useEffect(() => {
    const onShow = (e) => { if (e.persisted) setBusy(false); };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  const reset = (m) => { setMode(m); setErr(""); setInfo(""); };

  const handleGoogle = async () => {
    setBusy(true);
    setErr("");
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: "https://expenses.gurjarbooks.com" },
      });
      if (error) { setErr(error.message); setBusy(false); return; }
      // Normally the page has left for Google by now. If that was stopped or dismissed
      // (the installed app has no reload button), make the buttons work again.
      setTimeout(() => setBusy(false), 8000);
    } catch { setErr("Couldn't open Google. Check your connection."); setBusy(false); }
  };

  const handleForgot = async () => {
    setErr(""); setInfo("");
    if (!email.trim()) { setErr("Enter your email first"); return; }
    setBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: "https://expenses.gurjarbooks.com",
      });
      if (error) setErr(error.message);
      else setInfo("Check your email for the password reset link.");
    } finally { setBusy(false); }
  };

  const [resending, setResending] = useState(false);
  const [signedUpEmail, setSignedUpEmail] = useState("");

  const handleResend = async () => {
    if (!signedUpEmail) return;
    setResending(true);
    try {
      const { error } = await supabase.auth.resend({ type: "signup", email: signedUpEmail });
      if (error) setErr(error.message);
      else setInfo("Confirmation email resent! Check your inbox and spam folder.");
    } finally { setResending(false); }
  };

  const handle = async () => {
    if (busy) return;
    if (mode === "forgot") { handleForgot(); return; }
    setErr(""); setInfo("");
    if (!email.trim() || !password) { setErr("Email and password required"); return; }
    if (password.length < 6) { setErr("Password must be at least 6 characters"); return; }
    setBusy(true);
    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) {
          if (/email.*not.*confirmed/i.test(error.message))
            setErr("Please confirm your email first. Check your inbox (and spam folder).");
          else if (/invalid.*credentials|invalid.*password|invalid.*login/i.test(error.message))
            setErr("Wrong email or password. Try again or reset your password.");
          else setErr(error.message);
        }
      } else {
        const { data: signUpData, error } = await supabase.auth.signUp({ email: email.trim(), password });
        if (error) {
          if (/already registered|already exists|already.*sign/i.test(error.message)) setErr("__exists__");
          else setErr(error.message);
        } else if (signUpData?.user?.identities?.length === 0) {
          // Supabase returns fake success for existing emails (anti-enumeration)
          setErr("__exists__");
        } else {
          setSignedUpEmail(email.trim());
          setInfo("__confirm__");
          setMode("login");
          setPassword("");
        }
      }
    } finally { setBusy(false); }
  };

  const textButton = { background: "none", border: "none", padding: "0 4px", minHeight: 44, fontSize: 15, color: G.t2, cursor: "pointer" };
  const bigButton = { width: "100%", height: 54, borderRadius: 14, fontSize: 17, fontWeight: 700, cursor: busy ? "default" : "pointer",
                      display: "flex", alignItems: "center", justifyContent: "center", gap: 10 };

  return (
    <div style={{ maxWidth: 430, margin: "0 auto", minHeight: "100dvh", display: "flex",
                  flexDirection: "column", background: G.bg, color: G.t1,
                  fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Helvetica Neue', sans-serif",
                  padding: "max(24px, env(safe-area-inset-top)) 24px max(20px, env(safe-area-inset-bottom))", boxSizing: "border-box" }}>

      <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 16, fontWeight: 700 }}>
        <div style={{ width: 34, height: 34, borderRadius: 9, background: G.bk, color: G.wh, display: "grid", placeItems: "center", fontSize: 17, fontWeight: 800 }}>₹</div>
        Expense Tracker
      </div>

      <h1 style={{ fontSize: mode === "start" ? "clamp(28px, 8.8vw, 40px)" : 28, lineHeight: 1.08, letterSpacing: -1.2, fontWeight: 800, margin: mode === "start" ? "24px 0 0" : "24px 0 22px" }}>
        {mode === "start" ? <>Your bank texts you.<br />This writes it down.</>
          : mode === "login" ? "Sign in with email"
          : mode === "register" ? "Create an account"
          : "Reset your password"}
      </h1>

      {/* Takes up the free space, so the buttons stay at the bottom within thumb reach */}
      {mode === "start" && (
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", padding: "20px 0" }}>
          {daily && <WeekBars daily={daily} />}
        </div>
      )}

      {err  && <div role="alert" style={{ background: "#FFF0F0", border: "1.5px solid #FFCCCC", borderRadius: 10,
                             padding: "12px 16px", fontSize: 14, color: "#CC0000", marginBottom: 14 }}>
        {err === "__exists__" ? (<>Account already exists — <button onClick={() => reset("login")} style={{ background: "none", border: "none", padding: 0, fontSize: 14, fontWeight: 700, color: "#CC0000", cursor: "pointer", textDecoration: "underline" }}>try signing in</button></>) : err}
      </div>}
      {info && (info === "__confirm__" ? (
        <div role="status" style={{ background: "#F0F7FF", border: "2px solid #CCE0FF", borderRadius: 14,
                      padding: "18px 18px", marginBottom: 16, textAlign: "center" }}>
          <div style={{ fontSize: 32, marginBottom: 8 }}>✓</div>
          <div style={{ fontSize: 16, fontWeight: 700, color: "#0055CC", marginBottom: 6 }}>Confirmation Email Sent!</div>
          <div style={{ fontSize: 14, color: "#0055CC", lineHeight: 1.5, marginBottom: 10 }}>
            Check your inbox (and spam folder) for <strong>{signedUpEmail}</strong>. Click the link to verify, then sign in below.
          </div>
          <button onClick={handleResend} disabled={resending} style={{ background: "none", border: "none", padding: 0, fontSize: 14, fontWeight: 700, color: "#0055CC", cursor: "pointer", textDecoration: "underline" }}>{resending ? "Sending…" : "Resend email"}</button>
        </div>
      ) : (
        <div role="status" style={{ background: "#F0F7FF", border: "1.5px solid #CCE0FF", borderRadius: 10,
                      padding: "12px 16px", fontSize: 14, color: "#0055CC", marginBottom: 14 }}>{info}</div>
      ))}

      {mode === "start" ? (<>
        <button onClick={handleGoogle} disabled={busy}
                style={{ ...bigButton, border: "none", background: busy ? "#767676" : G.t1, color: G.wh, marginBottom: 10 }}>
          <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true" style={{ background: G.wh, borderRadius: "50%", padding: 3, boxSizing: "border-box" }}>
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/>
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
          </svg>
          {busy ? "Opening Google\u2026" : "Continue with Google"}
        </button>
        <button onClick={() => reset("login")} disabled={busy}
                style={{ ...bigButton, border: `1.5px solid ${G.bdr}`, background: G.bg, color: G.t1 }}>Use email</button>
      </>) : (
      <form onSubmit={e => { e.preventDefault(); handle(); }}>
        <input type="email" placeholder="Email" aria-label="Email" value={email} autoComplete="username" autoFocus
               onChange={e => setEmail(e.target.value)}
               style={{ ...inp, background: G.bg }} />

        {mode !== "forgot" && (
          <input type="password" placeholder={mode === "register" ? "Password (min 6 characters)" : "Password"} aria-label="Password" value={password}
                 autoComplete={mode === "login" ? "current-password" : "new-password"}
                 onChange={e => setPassword(e.target.value)}
                 style={{ ...inp, background: G.bg }} />
        )}

        <button type="submit" disabled={busy}
                style={{ ...bigButton, border: "none", background: busy ? "#767676" : G.t1, color: G.wh, marginBottom: 6 }}>
          {busy ? (mode === "login" ? "Signing in\u2026" : mode === "register" ? "Creating account\u2026" : "Sending\u2026")
            : mode === "login"    ? "Sign In"
            : mode === "register" ? "Create Account"
            :                       "Send Reset Link"}
        </button>

        <div style={{ display: "flex", justifyContent: "space-between" }}>
          {mode === "login" && (<>
            <button type="button" disabled={busy} onClick={() => reset("register")} style={textButton}>No account? <strong style={{ color: G.t1 }}>Register</strong></button>
            <button type="button" disabled={busy} onClick={() => reset("forgot")} style={textButton}>Forgot password?</button>
          </>)}
          {mode === "register" && (
            <button type="button" disabled={busy} onClick={() => reset("login")} style={textButton}>Have an account? <strong style={{ color: G.t1 }}>Sign In</strong></button>
          )}
        </div>
        {/* Google accounts have no password here, so point them back to the Google button */}
        <button type="button" disabled={busy} onClick={() => reset(mode === "forgot" ? "login" : "start")} style={textButton}>
          {mode === "forgot" ? "Back to Sign In" : "Back, or use Google instead"}
        </button>
      </form>)}
    </div>
  );
}
