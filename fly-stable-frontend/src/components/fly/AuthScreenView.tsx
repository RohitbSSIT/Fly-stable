// Generated from the Claude Design handoff "Fly Stable Final" by dc2jsx, then reviewed and connected to
// the backend. Inline styles are the design's own; hover/focus/active states live in src/styles/design-states.css.
import Link from "next/link";
import { useId, useRef, type CSSProperties, type InputHTMLAttributes, type ReactNode, type RefObject } from "react";
import { A } from "@/components/fly/A";
import { SiteChrome } from "@/components/fly/SiteChrome";
import { SocialSignIn } from "@/components/fly/SocialSignIn";
import type { AuthActions, AuthField, AuthState } from "./AuthScreen";

type Props = {
  s: AuthState;
  a: AuthActions;
  heroRef: RefObject<HTMLElement | null>;
  skyRef: RefObject<HTMLCanvasElement | null>;
  googleRef: RefObject<HTMLDivElement | null>;
};

const LINE = "rgba(10,10,10,.15)";
const ERR = "#EF4444";
const labelStyle: CSSProperties = { display: "flex", flexDirection: "column", gap: "6px", fontSize: "13px", fontWeight: "500" };
const inputStyle = (bad: boolean): CSSProperties => ({ height: "48px", padding: "0 16px", borderRadius: "12px", border: `1px solid ${bad ? ERR : LINE}`, background: "#fff", font: "400 15px 'DM Sans',sans-serif", color: "#0A0A0A", outline: "none", transition: "border-color .25s,box-shadow .25s" });
const stack: CSSProperties = { display: "flex", flexDirection: "column", gap: "12px" };
const linkButton = (size = 14): CSSProperties => ({ background: "none", border: "0", padding: "0 0 1px", cursor: "pointer", font: `700 ${size}px 'DM Sans',sans-serif`, color: "#0A0A0A", borderBottom: "2px solid #f59e0b" });
const muted: CSSProperties = { margin: "0", fontSize: "14px", color: "rgba(10,10,10,.62)", textAlign: "center" };

const LEFT = {
  student: {
    eyebrow: "DGCA aviation training platform",
    h1a: "Cleared for",
    h1b: "take-off.",
    sub: "Log in to continue your DGCA preparation, or create a free account and start with a sample chapter in every core subject.",
    points: ["Free samples", "Structured courses", "Mock exams", "Progress tracking"],
  },
  admin: {
    eyebrow: "Fly Stable administration",
    h1a: "Admin",
    h1b: "console.",
    sub: "Manage subjects, study content, question banks, mock exams and mentors. Only administrator accounts can sign in here.",
    points: ["Study content", "Question bank", "Mock exams", "Mentors"],
  },
};

/** A design text field. `field` ties it to the error message (red border, aria-invalid). */
function Field({ label, field, s, after, ...input }: { label: string; field: AuthField; s: AuthState; after?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  const bad = s.errorField === field;
  const control = (
    <label style={labelStyle}>
      {label}
      <input className="sa007d70" aria-invalid={bad || undefined} aria-describedby={bad ? "auth-error" : undefined} style={inputStyle(bad)} {...input} />
    </label>
  );
  // Extra controls (e.g. "Resend code") sit under the field, outside its label.
  return after ? (<div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>{control}{after}</div>) : control;
}

function PasswordField({ label, field, s, a, ...input }: { label: string; field: AuthField; s: AuthState; a: AuthActions } & InputHTMLAttributes<HTMLInputElement>) {
  const bad = s.errorField === field;
  const id = useId();
  // The show/hide button sits outside the label so the field is named just by its label.
  return (
    <div style={labelStyle}>
      <label htmlFor={id}>{label}</label>
      <span style={{ position: "relative", display: "block" }}>
        <input id={id} className="sa007d70" type={s.showPw ? "text" : "password"} aria-invalid={bad || undefined} aria-describedby={bad ? "auth-error" : undefined} style={{ ...inputStyle(bad), width: "100%", boxSizing: "border-box", padding: "0 70px 0 16px" }} {...input} />
        <button type="button" onClick={a.togglePw} aria-label={s.showPw ? "Hide password" : "Show password"} aria-pressed={s.showPw} style={{ position: "absolute", right: "8px", top: "8px", height: "32px", padding: "0 10px", border: "0", borderRadius: "8px", background: "rgba(10,10,10,.05)", cursor: "pointer", font: "500 11px 'JetBrains Mono',monospace", letterSpacing: ".08em", color: "rgba(10,10,10,.7)" }}>{s.showPw ? "HIDE" : "SHOW"}</button>
      </span>
    </div>
  );
}

/** Indian mobile number with the design's +91 prefix (outside the label, so the field is named "Mobile number"). */
function MobileField({ s, value, onChange, label = "Mobile number", id }: { s: AuthState; value: string; onChange: (v: string) => void; label?: string; id: string }) {
  const bad = s.errorField === "phone";
  return (
    <div style={labelStyle}>
      <label htmlFor={id}>{label}</label>
      <span style={{ display: "flex", gap: "8px" }}>
        <span aria-hidden="true" style={{ height: "48px", padding: "0 14px", borderRadius: "12px", border: `1px solid ${LINE}`, background: "rgba(10,10,10,.03)", display: "flex", alignItems: "center", font: "500 14px 'JetBrains Mono',monospace" }}>+91</span>
        <input id={id} className="sa007d70" type="tel" inputMode="tel" autoComplete="tel-national" value={value} onChange={(e) => onChange(e.target.value)} placeholder="98765 43210" aria-invalid={bad || undefined} aria-describedby={bad ? "auth-error" : undefined} style={{ ...inputStyle(bad), flex: "1", minWidth: "0" }} />
      </span>
    </div>
  );
}

function CodeField({ label, field, s, value, onChange, after }: { label: string; field: AuthField; s: AuthState; value: string; onChange: (v: string) => void; after?: ReactNode }) {
  return (
    <Field label={label} field={field} s={s} after={after} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="6-digit code" value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))} style={{ ...inputStyle(s.errorField === field), font: "500 18px 'JetBrains Mono',monospace", letterSpacing: ".3em" }} />
  );
}

function Cta({ busy, children, busyText }: { busy: boolean; children: ReactNode; busyText: string }) {
  return (
    <button type="submit" className="s63624cc" disabled={busy} aria-busy={busy} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", height: "52px", marginTop: "4px", border: "0", borderRadius: "12px", background: "#f59e0b", cursor: busy ? "progress" : "pointer", font: "700 15px 'DM Sans',sans-serif", letterSpacing: ".05em", color: "#0A0A0A", transition: ".3s", opacity: busy ? 0.85 : 1 }}>
      {busy ? (<span aria-hidden="true" style={{ width: "16px", height: "16px", borderRadius: "50%", border: "2px solid rgba(10,10,10,.25)", borderTopColor: "#0A0A0A", animation: "spin .7s linear infinite" }}></span>) : null}
      {busy ? busyText : children}
    </button>
  );
}

function Messages({ s }: { s: AuthState }) {
  return (
    <>
      {s.notice ? (<p role="status" style={{ margin: "0", fontSize: "13px", lineHeight: "1.5", color: "#065F46", background: "rgba(16,185,129,.08)", border: "1px solid rgba(16,185,129,.28)", borderRadius: "12px", padding: "10px 12px" }}>{s.notice}</p>) : null}
      {s.error ? (<span id="auth-error" role="alert" style={{ fontSize: "13px", color: "#B91C1C", whiteSpace: "pre-line" }}>{s.error}</span>) : null}
    </>
  );
}

function Resend({ s, onClick, label }: { s: AuthState; onClick: () => void; label: string }) {
  return s.resendIn > 0 ? (
    <span style={{ fontSize: "13px", color: "rgba(10,10,10,.62)" }}>Resend code in 0:{String(s.resendIn).padStart(2, "0")}</span>
  ) : (
    <button type="button" onClick={onClick} disabled={s.busy} style={{ ...linkButton(13), alignSelf: "flex-start" }}>{label}</button>
  );
}

function Heading({ title, sub }: { title: string; sub: ReactNode }) {
  return (
    <div>
      <h2 style={{ fontFamily: "'Space Grotesk',sans-serif", fontSize: "30px", lineHeight: "1.08", letterSpacing: "-.03em", fontWeight: "700", margin: "6px 0 6px" }}>{title}</h2>
      <p style={{ margin: "0", color: "rgba(10,10,10,.62)", fontSize: "15px" }}>{sub}</p>
    </div>
  );
}

function Back({ onClick, label = "← Back" }: { onClick: () => void; label?: string }) {
  return (<button type="button" onClick={onClick} style={{ ...linkButton(13), alignSelf: "flex-start", borderBottomColor: "transparent", color: "rgba(10,10,10,.7)" }}>{label}</button>);
}

/** Six single-digit boxes (design); typing moves on, Backspace moves back, a pasted code fills them all. */
function OtpBoxes({ s, a }: { s: AuthState; a: AuthActions }) {
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const bad = s.errorField === "code";
  const focus = (i: number) => boxes.current[Math.max(0, Math.min(5, i))]?.focus();
  return (
    <div role="group" aria-label="6-digit code" style={{ display: "grid", gridTemplateColumns: "repeat(6,1fr)", gap: "8px" }}>
      {s.otp.map((digit, i) => (
        <input
          key={i}
          ref={(el) => { boxes.current[i] = el; }}
          className="sa007d70"
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          aria-label={`Digit ${i + 1} of 6`}
          aria-invalid={bad || undefined}
          aria-describedby={bad ? "auth-error" : undefined}
          value={digit}
          onChange={(e) => {
            const raw = e.target.value.replace(/\D/g, "");
            // Typing over a filled box keeps the new digit; longer input is a pasted or autofilled code.
            const value = raw.length === 2 && digit && raw.startsWith(digit) ? raw.slice(1) : raw;
            const count = a.setOtpDigit(i, value);
            if (count > 0) focus(i + count);
          }}
          onKeyDown={(e) => { if (e.key === "Backspace" && !digit && i > 0) focus(i - 1); }}
          onPaste={(e) => { e.preventDefault(); const count = a.setOtpDigit(i, e.clipboardData.getData("text")); if (count > 0) focus(i + count); }}
          style={{ height: "52px", textAlign: "center", borderRadius: "12px", border: `1px solid ${bad ? ERR : LINE}`, background: "#fff", font: "500 20px 'JetBrains Mono',monospace", outline: "none", minWidth: "0", width: "100%", boxSizing: "border-box", padding: "0" }}
        />
      ))}
    </div>
  );
}

function Tabs({ s, a }: { s: AuthState; a: AuthActions }) {
  const admin = s.variant === "admin-login" || s.variant === "admin-request";
  const second = s.variant === "signup" || s.variant === "admin-request";
  const tab = (on: boolean, label: string, onClick: () => void) => (
    <button type="button" role="tab" aria-selected={on} onClick={onClick} style={{ position: "relative", zIndex: "1", flex: "1", background: "none", border: "0", cursor: "pointer", padding: "10px", borderRadius: "999px", font: "700 14px 'DM Sans',sans-serif", letterSpacing: ".03em", color: "#0A0A0A" }}>{label}</button>
  );
  return (
    <div role="tablist" aria-label={admin ? "Admin access" : "Login or sign up"} style={{ position: "relative", display: "flex", background: "rgba(10,10,10,.05)", borderRadius: "999px", padding: "4px" }}>
      <span aria-hidden="true" style={{ position: "absolute", top: "4px", bottom: "4px", left: second ? "50%" : "4px", width: "calc(50% - 4px)", borderRadius: "999px", background: "#f59e0b", boxShadow: "0 6px 20px rgba(245,158,11,.45)", transition: "left .45s cubic-bezier(.3,1.3,.5,1)" }}></span>
      {tab(!second, admin ? "Admin login" : "Login", a.tabLogin)}
      {tab(second, admin ? "Request access" : "Sign up", a.tabSignup)}
    </div>
  );
}

/** Login / sign-up / admin login: the design's tabbed form. */
function MainForm({ s, a, googleRef }: { s: AuthState; a: AuthActions; googleRef: RefObject<HTMLDivElement | null> }) {
  const signup = s.variant === "signup";
  const adminLogin = s.variant === "admin-login";
  const email = signup || adminLogin || s.method === "email";
  const titles = {
    login: ["Welcome back", "Pick up your study plan where you left off."],
    signup: ["Create your account", "Free sample chapters in every subject. No card needed."],
    "admin-login": ["Administrator login", "Only accounts with administrator access can continue."],
  } as const;
  const [title, sub] = titles[s.variant as keyof typeof titles];
  const pill = (on: boolean): CSSProperties => ({ padding: "6px 14px", borderRadius: "99px", border: `1px solid ${on ? "#0A0A0A" : LINE}`, background: on ? "#0A0A0A" : "#fff", color: on ? "#fff" : "rgba(10,10,10,.55)", font: "700 12px 'DM Sans',sans-serif", cursor: "pointer", transition: ".35s" });
  return (
    <>
      <Tabs s={s} a={a} />
      <Heading title={title} sub={sub} />
      {!adminLogin ? (<>
        <SocialSignIn configured={s.providers} googleRef={googleRef} onApple={a.apple} onUnavailable={a.socialUnavailable} disabled={s.busy} />
        <div aria-hidden="true" style={{ display: "flex", alignItems: "center", gap: "12px", fontSize: "12px", color: "rgba(10,10,10,.5)" }}><span style={{ flex: "1", borderTop: "1px dashed rgba(10,10,10,.16)" }}></span>or continue with<span style={{ flex: "1", borderTop: "1px dashed rgba(10,10,10,.16)" }}></span></div>
      </>) : null}
      {!signup && !adminLogin ? (
        <div role="group" aria-label="Login method" style={{ display: "flex", gap: "7px" }}>
          <button type="button" aria-pressed={s.method === "email"} onClick={a.pickEmail} style={pill(s.method === "email")}>Email</button>
          <button type="button" aria-pressed={s.method === "phone"} onClick={a.pickPhone} style={pill(s.method === "phone")}>Phone OTP</button>
        </div>
      ) : null}
      {email ? (
        <form noValidate onSubmit={a.submitEmail} style={stack}>
          {signup ? (<Field label="Full name" field="name" s={s} name="name" autoComplete="name" value={s.name} onChange={(e) => a.setName(e.target.value)} placeholder="Aarav Mehta" />) : null}
          <Field label="Email" field="email" s={s} type="email" name="email" autoComplete={signup ? "email" : "username"} value={s.email} onChange={(e) => a.setEmail(e.target.value)} placeholder="you@example.com" />
          {signup ? (<MobileField id="signup-phone" s={s} value={s.phone} onChange={a.setPhone} />) : null}
          <PasswordField label="Password" field="password" s={s} a={a} name="password" autoComplete={signup ? "new-password" : "current-password"} value={s.password} onChange={(e) => a.setPassword(e.target.value)} placeholder={signup ? "At least 8 characters" : "Your password"} />
          {signup ? (<PasswordField label="Confirm password" field="confirm" s={s} a={a} name="password-confirmation" autoComplete="new-password" value={s.confirm} onChange={(e) => a.setConfirm(e.target.value)} placeholder="Repeat your password" />) : null}
          <Messages s={s} />
          {!signup ? (
            <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: "10px", fontSize: "13px" }}>
              <button type="button" onClick={a.openReset} style={linkButton(13)}>{adminLogin ? "Set up or reset password" : "Forgot password?"}</button>
            </div>
          ) : null}
          <Cta busy={s.busy} busyText={signup ? "Creating account…" : "Logging in…"}>{signup ? "Create free account" : "Login"}</Cta>
        </form>
      ) : (
        <form noValidate onSubmit={a.submitPhone} style={stack}>
          <MobileField id="login-phone" s={s} value={s.phone} onChange={a.setPhone} />
          {s.otpSent ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "13px", fontWeight: "500" }}>
              <span>Enter the 6-digit code sent to +91 {s.phone}</span>
              <OtpBoxes s={s} a={a} />
              <span style={{ display: "flex", justifyContent: "space-between", gap: "10px", fontWeight: "400", color: "rgba(10,10,10,.62)" }}>
                <Resend s={s} onClick={a.resendPhoneCode} label="Didn’t get it? Resend code" />
                <button type="button" onClick={a.changeNumber} style={linkButton(13)}>Change number</button>
              </span>
            </div>
          ) : null}
          <Messages s={s} />
          <Cta busy={s.busy} busyText={s.otpSent ? "Verifying…" : "Sending…"}>{s.otpSent ? "Verify and continue" : "Send OTP"}</Cta>
        </form>
      )}
      {adminLogin ? (
        <>
          <p style={muted}>Need access? <A href="/admin/signup" style={linkButton()}>Request admin access</A></p>
          <p style={{ ...muted, margin: "-6px 0 0" }}>Not an administrator? <A href="/login" style={linkButton(12)}>Student login</A></p>
        </>
      ) : (
        <p style={muted}>{signup ? "Already have an account?" : "New to Fly Stable?"} <button type="button" onClick={signup ? a.tabLogin : a.tabSignup} style={linkButton()}>{signup ? "Log in" : "Create a free account"}</button></p>
      )}
      {!signup && !adminLogin ? (
        <p style={{ ...muted, margin: "-6px 0 0" }}>Manage Fly Stable? <A href="/admin/login" style={linkButton(12)}>Admin sign in</A></p>
      ) : null}
      {!signup && !adminLogin ? (
        <p style={{ ...muted, margin: "-6px 0 0", fontSize: "12px" }}>Signed up but never verified? <button type="button" onClick={a.openVerify} style={linkButton(12)}>Finish verifying your account</button></p>
      ) : signup ? (
        <p style={{ margin: "-6px 0 0", fontSize: "12px", color: "rgba(10,10,10,.5)", textAlign: "center" }}>By creating an account you agree to the Terms and <Link href="/privacy" style={{ textDecoration: "underline" }}>Privacy Policy</Link>.</p>
      ) : null}
    </>
  );
}

function AdminRequest({ s, a }: { s: AuthState; a: AuthActions }) {
  return (
    <>
      <Tabs s={s} a={a} />
      <Heading title="Request admin access" sub="Send your details to the Super Admin for review. Your role and permissions are assigned after approval." />
      <form noValidate onSubmit={a.submitAdminRequest} style={stack}>
        <Field label="Full name" field="name" s={s} name="name" autoComplete="name" value={s.name} onChange={(e) => a.setName(e.target.value)} placeholder="Aarav Mehta" />
        <Field label="Email" field="email" s={s} type="email" name="email" autoComplete="email" value={s.email} onChange={(e) => a.setEmail(e.target.value)} placeholder="you@example.com" />
        <MobileField id="admin-request-phone" s={s} value={s.phone} onChange={a.setPhone} />
        <PasswordField label="Password" field="password" s={s} a={a} name="password" autoComplete="new-password" value={s.password} onChange={(e) => a.setPassword(e.target.value)} placeholder="At least 8 characters" />
        <PasswordField label="Confirm password" field="confirm" s={s} a={a} name="password-confirmation" autoComplete="new-password" value={s.confirm} onChange={(e) => a.setConfirm(e.target.value)} placeholder="Repeat your password" />
        <Messages s={s} />
        <Cta busy={s.busy} busyText="Sending request…">Request admin access</Cta>
      </form>
      <p style={muted}><button type="button" onClick={a.openAdminVerification} style={linkButton()}>Verify an existing request</button></p>
      <p style={muted}>Already an administrator? <button type="button" onClick={a.tabLogin} style={linkButton()}>Admin login</button></p>
    </>
  );
}

function AdminVerification({ s, a }: { s: AuthState; a: AuthActions }) {
  return (
    <>
      <Back onClick={a.backToForm} label="← Back to request" />
      <Heading title="Verify your email" sub="Enter the code sent to your email so the Super Admin can approve your request." />
      <form noValidate onSubmit={a.submitAdminVerification} style={stack}>
        <Field label="Email" field="email" s={s} type="email" autoComplete="email" value={s.email} onChange={(e) => a.setEmail(e.target.value)} />
        <PasswordField label="Password" field="password" s={s} a={a} autoComplete="current-password" value={s.password} onChange={(e) => a.setPassword(e.target.value)} />
        <CodeField
          label="Email code"
          field="emailCode"
          s={s}
          value={s.codes.email}
          onChange={(value) => a.setCode("email", value)}
          after={<Resend s={s} onClick={a.resendAdminVerification} label="Resend email code" />}
        />
        <Messages s={s} />
        <Cta busy={s.busy} busyText="Verifying…">Verify request</Cta>
      </form>
      <p style={muted}>You can sign in only after your request is verified and approved.</p>
    </>
  );
}

function Verify({ s, a }: { s: AuthState; a: AuthActions }) {
  return (
    <>
      <Back onClick={a.backToForm} />
      <Heading title={s.codesSent ? "Verify your account" : "Finish verifying your account"} sub={s.codesSent ? "Enter the 6-digit codes sent to your email and mobile number." : "Enter the email and mobile number you signed up with and we’ll send new codes."} />
      <form noValidate onSubmit={a.submitVerify} style={stack}>
        {!s.codesSent ? (<>
          <Field label="Email" field="email" s={s} type="email" autoComplete="email" value={s.email} onChange={(e) => a.setEmail(e.target.value)} placeholder="you@example.com" autoFocus />
          <MobileField id="verify-phone" s={s} value={s.phone} onChange={a.setPhone} />
        </>) : (<>
          <CodeField label={`Email code${s.verified.email ? " ✓ verified" : ""}`} field="emailCode" s={s} value={s.codes.email} onChange={(v) => a.setCode("email", v)}
            after={!s.verified.email ? <Resend s={s} onClick={() => a.resendCode("email")} label="Resend email code" /> : null} />
          <CodeField label={`Mobile code${s.verified.phone ? " ✓ verified" : ""}`} field="phoneCode" s={s} value={s.codes.phone} onChange={(v) => a.setCode("phone", v)}
            after={!s.verified.phone ? <Resend s={s} onClick={() => a.resendCode("phone")} label="Resend mobile code" /> : null} />
        </>)}
        <Messages s={s} />
        <Cta busy={s.busy} busyText={s.codesSent ? "Verifying…" : "Sending…"}>{s.codesSent ? "Verify and continue" : "Send verification codes"}</Cta>
      </form>
    </>
  );
}

function ResetRequest({ s, a }: { s: AuthState; a: AuthActions }) {
  const admin = s.variant === "admin-login";
  return (
    <>
      <Back onClick={a.backToForm} label="← Back to login" />
      <Heading title={admin ? "Set up or reset your admin password" : "Reset your password"} sub={admin ? "Enter your approved admin email to get a 6-digit code." : "Enter your email or mobile number and we’ll send you a 6-digit code."} />
      <form noValidate onSubmit={a.submitResetRequest} style={stack}>
        <Field label={admin ? "Admin email" : "Email or mobile number"} field="identifier" s={s} autoComplete="username" value={s.identifier} onChange={(e) => a.setIdentifier(e.target.value)} placeholder={admin ? "you@example.com" : "you@example.com or 98765 43210"} autoFocus />
        <Messages s={s} />
        <Cta busy={s.busy} busyText="Sending…">Send reset code</Cta>
      </form>
    </>
  );
}

function ResetCode({ s, a }: { s: AuthState; a: AuthActions }) {
  return (
    <>
      <Back onClick={a.backToForm} label="← Back to login" />
      <Heading title="Choose a new password" sub={<>Enter the code sent to {s.identifier}.</>} />
      <form noValidate onSubmit={a.submitResetCode} style={stack}>
        <CodeField label="Reset code" field="code" s={s} value={s.resetCode} onChange={a.setResetCode} after={<Resend s={s} onClick={a.resendResetCode} label="Resend code" />} />
        <PasswordField label="New password" field="password" s={s} a={a} autoComplete="new-password" value={s.password} onChange={(e) => a.setPassword(e.target.value)} placeholder="At least 8 characters" />
        <PasswordField label="Confirm new password" field="confirm" s={s} a={a} autoComplete="new-password" value={s.confirm} onChange={(e) => a.setConfirm(e.target.value)} placeholder="Repeat your new password" />
        <Messages s={s} />
        <Cta busy={s.busy} busyText="Saving…">Change password</Cta>
      </form>
    </>
  );
}

function SocialPhone({ s, a }: { s: AuthState; a: AuthActions }) {
  return (
    <>
      <Back onClick={a.backToForm} label="← Cancel" />
      <Heading title="Add your mobile number" sub="Every Fly Stable account has a verified mobile number." />
      <form noValidate onSubmit={a.submitSocialPhone} style={stack}>
        <Field label="Full name" field="name" s={s} autoComplete="name" value={s.socialName} onChange={(e) => a.setSocialName(e.target.value)} placeholder="Aarav Mehta" />
        <MobileField id="social-phone" s={s} value={s.socialPhone} onChange={a.setSocialPhone} />
        <Messages s={s} />
        <Cta busy={s.busy} busyText="Sending…">Send code</Cta>
      </form>
    </>
  );
}

function SocialCode({ s, a }: { s: AuthState; a: AuthActions }) {
  return (
    <>
      <Back onClick={a.backToForm} label="← Cancel" />
      <Heading title="Verify your mobile number" sub={<>Enter the code sent to {s.socialPhone}.</>} />
      <form noValidate onSubmit={a.submitSocialCode} style={stack}>
        <CodeField label="Mobile code" field="code" s={s} value={s.socialCode} onChange={a.setSocialCode} after={<Resend s={s} onClick={a.resendSocialCode} label="Resend code" />} />
        <Messages s={s} />
        <Cta busy={s.busy} busyText="Verifying…">Verify and continue</Cta>
      </form>
    </>
  );
}

function Done({ s }: { s: AuthState }) {
  return (
    <div role="status" style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: "14px", padding: "24px 0 8px" }}>
      <span aria-hidden="true" style={{ position: "relative", display: "grid", placeItems: "center", width: "74px", height: "74px", borderRadius: "50%", background: "#f59e0b", fontSize: "30px", fontWeight: "700" }}>
        <span style={{ position: "absolute", inset: "0", borderRadius: "50%", border: "2px solid #f59e0b", animation: "png 2.2s ease-out infinite" }}></span>✓
      </span>
      <h2 style={{ fontFamily: "'Space Grotesk',sans-serif", fontSize: "28px", letterSpacing: "-.03em", fontWeight: "700", margin: "8px 0 0" }}>{s.doneTitle}</h2>
      <p style={{ margin: "0", color: "rgba(10,10,10,.62)", maxWidth: "340px" }}>
        {s.variant === "admin-request" ? s.notice : <>Taking you to your {s.variant === "admin-login" ? "admin panel" : "dashboard"}…</>}
      </p>
    </div>
  );
}

export function AuthScreenView({ s, a, heroRef, skyRef, googleRef }: Props) {
  const left = s.variant === "admin-login" || s.variant === "admin-request" ? LEFT.admin : LEFT.student;
  const shake = s.shake ? (s.shake % 2 ? "shakeA" : "shakeB") + " .5s cubic-bezier(.36,.07,.19,.97) both" : "none";
  const card = (() => {
    switch (s.view) {
      case "verify": return <Verify s={s} a={a} />;
      case "admin-verify": return <AdminVerification s={s} a={a} />;
      case "reset-request": return <ResetRequest s={s} a={a} />;
      case "reset-code": return <ResetCode s={s} a={a} />;
      case "social-phone": return <SocialPhone s={s} a={a} />;
      case "social-code": return <SocialCode s={s} a={a} />;
      case "done": return null;
      default: return s.variant === "admin-request" ? <AdminRequest s={s} a={a} /> : <MainForm s={s} a={a} googleRef={googleRef} />;
    }
  })();
  return (
    <>

<div className="fs-auth" style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "#FDFCFB" }}>
<SiteChrome>
<main ref={heroRef} data-screen-label="Login / Sign up" data-auth-main="" style={{ position: "relative", flex: "1", minHeight: "100svh", overflow: "hidden", display: "flex", alignItems: "center", background: "radial-gradient(120% 100% at 50% 46%,#FFFFFF 0%,#F4F4F3 55%,#E6E5E3 100%)", isolation: "isolate" }}>
<canvas ref={skyRef} aria-hidden="true" style={{ position: "absolute", inset: "0", width: "100%", height: "100%", zIndex: "1", display: "block" }}></canvas>
<div style={{ position: "absolute", inset: "0", zIndex: "2", pointerEvents: "none", background: "radial-gradient(50% 46% at 50% 50%,rgba(255,255,255,.5),rgba(255,255,255,.18) 65%,transparent 100%)" }}></div>
<div style={{ position: "absolute", left: "0", right: "0", bottom: "0", height: "60px", background: "linear-gradient(to top,#FDFCFB,transparent)", zIndex: "3", pointerEvents: "none" }}></div>
<A className="sc68e4c1" href="index.html" data-home="" style={{ position: "absolute", left: "clamp(16px,3vw,32px)", top: "90px", zIndex: "5", display: "inline-flex", alignItems: "center", gap: "10px", minHeight: "44px", padding: "0 20px 0 8px", borderRadius: "999px", background: "#FFFFFF", border: "1px solid rgba(10,10,10,.12)", boxShadow: "0 10px 26px -14px rgba(10,10,10,.35)", font: "600 14.5px 'DM Sans',sans-serif", color: "#0A0A0A", transition: "border-color .3s,color .3s,box-shadow .3s,transform .3s" }}><span aria-hidden="true" style={{ width: "30px", height: "30px", borderRadius: "50%", background: "#F59E0B", color: "#0A0A0A", display: "grid", placeItems: "center", fontSize: "15px" }}>←</span>Back to Home</A>
<div data-auth-wrap="" style={{ position: "relative", zIndex: "4", width: "100%", maxWidth: "1200px", margin: "0 auto", padding: "clamp(140px,17vh,156px) 24px clamp(24px,5vh,64px)", boxSizing: "border-box", display: "flex", flexWrap: "wrap", gap: "clamp(24px,5vh,56px)", alignItems: "center", justifyContent: "center", flexDirection: "row" }}>
<div style={{ flex: "1 1 440px", minWidth: "0", maxWidth: "620px", display: "flex", flexDirection: "column", alignItems: "flex-start", textAlign: "left", textShadow: "0 0 26px rgba(255,255,255,.95),0 0 8px rgba(255,255,255,.8)" }}>
<span style={{ color: "#f59e0b", fontSize: "12px", letterSpacing: ".18em", fontWeight: "700", textTransform: "uppercase", marginBottom: "14px", display: "block", opacity: "0", transform: "translateY(18px)", animation: "fi .9s cubic-bezier(.2,.8,.2,1) .4s forwards" }}>{left.eyebrow}</span>
<h1 data-auth-h1="" style={{ fontFamily: "'Space Grotesk',sans-serif", fontSize: "clamp(44px,6.4vw,92px)", lineHeight: ".95", margin: "0 0 24px", fontWeight: "700", letterSpacing: "-.045em", color: "#0A0A0A" }}>
<span style={{ display: "block", overflow: "hidden", paddingBottom: ".08em" }}><b style={{ display: "inline-block", transform: "translateY(105%)", animation: "up 1s cubic-bezier(.2,.8,.2,1) .6s forwards" }}>{left.h1a}</b></span>
<span style={{ display: "block", overflow: "hidden", paddingBottom: ".08em" }}><b style={{ display: "inline-block", transform: "translateY(105%)", animation: "up 1s cubic-bezier(.2,.8,.2,1) .78s forwards", color: "#f59e0b" }}>{left.h1b}</b></span>
</h1>
<p style={{ maxWidth: "520px", color: "rgba(10,10,10,.72)", fontSize: "clamp(16px,1.5vw,18px)", margin: "0", opacity: "0", transform: "translateY(18px)", animation: "fi .9s cubic-bezier(.2,.8,.2,1) .95s forwards" }}>{left.sub}</p>
<div style={{ display: "flex", gap: "18px", flexWrap: "wrap", justifyContent: "flex-start", color: "rgba(10,10,10,.62)", fontSize: "13px", marginTop: "26px", opacity: "0", transform: "translateY(18px)", animation: "fi .9s cubic-bezier(.2,.8,.2,1) 1.25s forwards" }}>
{left.points.map((point) => (<span key={point} style={{ display: "flex", alignItems: "center", gap: "8px" }}><i style={{ width: "7px", height: "7px", background: "#f59e0b", borderRadius: "50%" }}></i>{point}</span>))}
</div>
</div>
<div style={{ flex: "0 1 460px", width: "100%", opacity: "0", transform: "translateY(18px)", animation: "fi .9s cubic-bezier(.2,.8,.2,1) 1.1s forwards" }}>
<div data-auth-card="" style={{ position: "relative", background: "rgba(255,255,255,.9)", backdropFilter: "blur(14px) saturate(150%)", WebkitBackdropFilter: "blur(14px) saturate(150%)", border: "1px solid rgba(10,10,10,.1)", borderRadius: "24px", boxShadow: "0 24px 60px rgba(10,10,10,.1)", padding: "clamp(22px,4vw,32px)", animation: shake }}>
<span style={{ position: "absolute", inset: "-1px", borderRadius: "inherit", padding: "1.5px", background: "conic-gradient(from var(--a),transparent 0 72%,#f59e0b 88%,transparent 100%)", WebkitMask: "linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0)", WebkitMaskComposite: "xor", mask: "linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0)", maskComposite: "exclude", animation: "ang 6s linear infinite", pointerEvents: "none" }}></span>
{s.view === "done" ? (<Done s={s} />) : (
<div data-auth-stack="" style={{ position: "relative", display: "flex", flexDirection: "column", gap: "16px" }}>
{card}
</div>
)}
</div>
</div>
</div>
</main>
</SiteChrome>
</div>

    </>
  );
}
