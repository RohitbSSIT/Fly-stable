
"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Plane,
  Check,
  ShieldCheck,
} from "lucide-react";

import {
  signup as apiSignup,
  login as apiLogin,
  requestOtp,
  verifyOtp,
} from "@/lib/legacyAuthApi";

export default function AuthPanel({ mode = "login" }) {
  const signup = mode === "signup";
  const router = useRouter();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [otp, setOtp] = useState("");
  const [emailOtp, setEmailOtp] = useState("");
  const [phoneOtp, setPhoneOtp] = useState("");

  const [authMode, setAuthMode] = useState("email");
  const [otpSent, setOtpSent] = useState(false);
  const [verificationStage, setVerificationStage] = useState(false);

  const [emailVerified, setEmailVerified] = useState(false);
  const [phoneVerified, setPhoneVerified] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const run = async (action) => {
    setError("");
    setNotice("");
    setBusy(true);

    try {
      await action();
    } catch (e) {
      setError(e.message || "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const submit = async (event) => {
    event.preventDefault();

    if (signup) {
      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }

      if (password.length < 8) {
        setError("Password must contain at least 8 characters.");
        return;
      }

      await run(async () => {
        await apiSignup({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password,
          password_confirmation: confirmPassword,
        });

        setVerificationStage(true);
        setNotice(
          "Your account has been created. Check your email and phone for verification codes."
        );
      });

      return;
    }

    if (authMode === "phone") {
      if (!otpSent) {
        await run(async () => {
          await requestOtp("phone", phone.trim(), "login");
          setOtpSent(true);
          setNotice("Verification code sent to your phone.");
        });
      } else {
        await run(async () => {
          const result = await verifyOtp(
            "phone",
            phone.trim(),
            otp.trim(),
            "login"
          );

          if (result.access_token) {
            router.push("/dashboard");
          } else {
            setNotice(
              "Phone verified. Your account may still require email verification before login."
            );
          }
        });
      }

      return;
    }

    await run(async () => {
      await apiLogin(email.trim(), password);
      router.push("/dashboard");
    });
  };

  const verifyRegistrationOtp = async (channel) => {
    const destination = channel === "email" ? email.trim() : phone.trim();
    const code = channel === "email" ? emailOtp.trim() : phoneOtp.trim();

    if (!code) {
      setError(`Enter your ${channel} verification code.`);
      return;
    }

    await run(async () => {
      await verifyOtp(channel, destination, code, "registration");

      if (channel === "email") {
        setEmailVerified(true);
        setNotice("Email verified successfully.");
      } else {
        setPhoneVerified(true);
        setNotice("Phone number verified successfully.");
      }
    });
  };

  const resendOtp = async (channel) => {
    const destination = channel === "email" ? email.trim() : phone.trim();

    await run(async () => {
      await requestOtp(channel, destination, "registration");
      setNotice(`A new verification code was requested for your ${channel}.`);
    });
  };

  const social = (provider) => {
    setError("");
    setNotice(
      `${provider} sign-in will be enabled after the Google/Apple provider credentials are configured.`
    );
  };

  const resetPassword = () => {
    setError("");
    setNotice(
      "Password recovery will be connected to the backend in the next step."
    );
  };

  return (
    <main className="auth-page">
      <header className="site-nav">
        <Link href="/" className="site-brand">
          <span className="brand-icon">
            <Plane size={18} fill="currentColor" />
          </span>
          <b>Fly Stable</b>
        </Link>

        <nav className="site-links" aria-label="Main navigation">
          <Link href="/#home">Home</Link>
          <Link href="/#features">Features</Link>
          <Link href="/#mentors">Mentors/Tutors</Link>
          <Link href="/#rental">Rental</Link>
          <Link href="/#news">News</Link>
          <Link href="/#about">About us</Link>
        </nav>

        <div className="nav-actions">
          <Link
            className={!signup ? "nav-login selected" : "nav-login"}
            href="/login"
          >
            Login
          </Link>
          <Link className="nav-signup" href="/signup">
            Sign up
          </Link>
        </div>
      </header>

      <div className="auth-back-row">
        <Link href="/" className="back-home">
          <span><ArrowLeft size={17} /></span>
          Back to Home
        </Link>
      </div>

      <section className="auth-content">
        <div className="auth-copy">
          <div className="auth-eyebrow">
            DGCA AVIATION TRAINING PLATFORM
          </div>

          <h1>
            {signup ? (
              <>Your journey<br /><em>starts here.</em></>
            ) : (
              <>Cleared for<br /><em>take-off.</em></>
            )}
          </h1>

          <p>
            {signup
              ? "Create your Fly Stable account and begin your DGCA preparation with a clear study plan and free sample chapters."
              : "Log in to continue your DGCA preparation, or create a free account and start with a sample chapter in every core subject."}
          </p>

          <div className="auth-benefits">
            <span>Free samples</span>
            <span>Structured courses</span>
            <span>Mock exams</span>
            <span>Progress tracking</span>
          </div>
        </div>

        <section
          className="auth-card"
          aria-label={signup ? "Create your account" : "Log in to Fly Stable"}
        >
          <div className="auth-tabs">
            <Link href="/login" className={!signup ? "active" : ""}>
              Login
            </Link>
            <Link href="/signup" className={signup ? "active" : ""}>
              Sign up
            </Link>
          </div>

          <h2>
            {verificationStage
              ? "Verify your account"
              : signup
                ? "Create your account"
                : "Welcome back"}
          </h2>

          <p className="card-subtitle">
            {verificationStage
              ? "Verify your email address and phone number to activate your account."
              : signup
                ? "Set up your account and start your flight plan."
                : "Pick up your study plan where you left off."}
          </p>

          {!verificationStage && (
            <>
              <div className="social-row">
                <button
                  type="button"
                  onClick={() => social("Google")}
                  disabled={busy}
                >
                  <GoogleMark />
                  Continue with Google
                </button>

                <button
                  type="button"
                  className="apple-button"
                  onClick={() => social("Apple")}
                  disabled={busy}
                >
                  <AppleMark />
                  Continue with Apple
                </button>
              </div>

              <div className="auth-divider">
                <span />or continue with<span />
              </div>

              {!signup && (
                <div className="method-tabs">
                  <button
                    type="button"
                    className={authMode === "email" ? "active" : ""}
                    onClick={() => {
                      setAuthMode("email");
                      setOtpSent(false);
                      setOtp("");
                      setError("");
                      setNotice("");
                    }}
                  >
                    Email
                  </button>

                  <button
                    type="button"
                    className={authMode === "phone" ? "active" : ""}
                    onClick={() => {
                      setAuthMode("phone");
                      setOtpSent(false);
                      setOtp("");
                      setError("");
                      setNotice("");
                    }}
                  >
                    Phone OTP
                  </button>
                </div>
              )}
            </>
          )}

          {verificationStage ? (
            <div className="auth-form">
              <label>
                Email verification code
                <input
                  inputMode="numeric"
                  value={emailOtp}
                  onChange={(e) => setEmailOtp(e.target.value)}
                  placeholder="Enter email OTP"
                  disabled={emailVerified}
                />
              </label>

              <div className="form-options">
                <span>
                  {emailVerified ? "Email verified" : "Check your email"}
                </span>
                {!emailVerified && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => resendOtp("email")}
                    disabled={busy}
                  >
                    Resend code
                  </button>
                )}
              </div>

              {!emailVerified && (
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => verifyRegistrationOtp("email")}
                  disabled={busy}
                >
                  Verify email <ArrowRight size={18} />
                </button>
              )}

              <label>
                Phone verification code
                <input
                  inputMode="numeric"
                  value={phoneOtp}
                  onChange={(e) => setPhoneOtp(e.target.value)}
                  placeholder="Enter phone OTP"
                  disabled={phoneVerified}
                />
              </label>

              <div className="form-options">
                <span>
                  {phoneVerified ? "Phone verified" : "Check your phone"}
                </span>
                {!phoneVerified && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => resendOtp("phone")}
                    disabled={busy}
                  >
                    Resend code
                  </button>
                )}
              </div>

              {!phoneVerified && (
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => verifyRegistrationOtp("phone")}
                  disabled={busy}
                >
                  Verify phone <ArrowRight size={18} />
                </button>
              )}

              {emailVerified && phoneVerified && (
                <div className="auth-message success">
                  Your account is verified. You can now log in.
                  <p>
                    <Link href="/login">Continue to login</Link>
                  </p>
                </div>
              )}
            </div>
          ) : (
            <form className="auth-form" onSubmit={submit}>
              {signup ? (
                <>
                  <label>
                    Full name
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Enter your full name"
                      autoComplete="name"
                      required
                    />
                  </label>

                  <label>
                    Email
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      autoComplete="email"
                      required
                    />
                  </label>

                  <label>
                    Phone number
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      autoComplete="tel"
                      required
                    />
                  </label>

                  <label>
                    Password
                    <div className="password-wrap">
                      <input
                        type={showPassword ? "text" : "password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Create a password"
                        minLength={8}
                        autoComplete="new-password"
                        required
                      />
                      <button
                        type="button"
                        className="show-pass"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                  </label>

                  <label>
                    Confirm password
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Confirm your password"
                      minLength={8}
                      autoComplete="new-password"
                      required
                    />
                  </label>
                </>
              ) : authMode === "email" ? (
                <>
                  <label>
                    Email
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      autoComplete="email"
                      required
                    />
                  </label>

                  <label>
                    Password
                    <div className="password-wrap">
                      <input
                        type={showPassword ? "text" : "password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Your password"
                        autoComplete="current-password"
                        required
                      />
                      <button
                        type="button"
                        className="show-pass"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                  </label>

                  <div className="form-options">
                    <label className="remember">
                      <input
                        type="checkbox"
                        checked={remember}
                        onChange={(e) => setRemember(e.target.checked)}
                      />
                      <span className="checkmark"><Check size={12} /></span>
                      Remember me
                    </label>

                    <button
                      type="button"
                      className="text-button"
                      onClick={resetPassword}
                    >
                      Forgot password?
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <label>
                    Phone number
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      autoComplete="tel"
                      required
                    />
                  </label>

                  {otpSent && (
                    <label>
                      Verification code
                      <input
                        inputMode="numeric"
                        value={otp}
                        onChange={(e) => setOtp(e.target.value)}
                        placeholder="Enter the 6-digit code"
                        required
                      />
                    </label>
                  )}
                </>
              )}

              <button className="primary-button" type="submit" disabled={busy}>
                {busy
                  ? "Please wait..."
                  : signup
                    ? "Create account"
                    : authMode === "phone"
                      ? otpSent
                        ? "Verify and continue"
                        : "Send verification code"
                      : "Login"}
                <ArrowRight size={18} />
              </button>
            </form>
          )}

          {error && (
            <div className="auth-message error" role="alert">
              {error}
            </div>
          )}

          {notice && (
            <div className="auth-message success" role="status">
              {notice}
            </div>
          )}

          <p className="auth-switch">
            {signup ? "Already have an account?" : "New to Fly Stable?"}{" "}
            <Link href={signup ? "/login" : "/signup"}>
              {signup ? "Login" : "Create a free account"}
            </Link>
          </p>

          <p className="auth-legal">
            By continuing, you agree to Fly Stable&apos;s{" "}
            <Link href="/terms">Terms</Link> and{" "}
            <Link href="/privacy">Privacy Policy</Link>.
          </p>
        </section>
      </section>

      <footer className="auth-footer">
        <span>
          <ShieldCheck size={14} /> Secure sign-in for aspiring pilots
        </span>
        <span>© 2026 Fly Stable</span>
      </footer>
    </main>
  );
}

function GoogleMark() {
  return (
    <svg width="19" height="19" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.7c3.9-3.6 6-8.8 6-15z" />
      <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.7-5.1c-1.8 1.2-4.1 2-6.8 2-5.2 0-9.7-3.5-11.3-8.2H5.8v5.2A20 20 0 0 0 24 44z" />
      <path fill="#4A90E2" d="M12.7 27.9a12 12 0 0 1 0-7.8v-5.2H5.8a20 20 0 0 0 0 18.2z" />
      <path fill="#EA4335" d="M24 11.9c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 5.8 29.5 4 24 4A20 20 0 0 0 5.8 14.9l6.9 5.2c1.6-4.7 6.1-8.2 11.3-8.2z" />
    </svg>
  );
}

function AppleMark() {
  return (
    <svg width="19" height="21" viewBox="0 0 24 26" fill="currentColor" aria-hidden="true">
      <path d="M17.1 13.8c0-2.6 2.1-3.9 2.2-4-1.2-1.8-3.1-2-3.8-2-1.6-.2-3.1 1-3.9 1-.8 0-2-1-3.3-1C6.6 7.9 5 9 4.1 10.7c-1.9 3.3-.5 8.2 1.3 10.9.9 1.3 1.9 2.8 3.3 2.7 1.3-.1 1.8-.9 3.4-.9 1.6 0 2.1.9 3.4.9 1.4 0 2.3-1.3 3.2-2.7 1-1.5 1.4-3 1.4-3.1-.1 0-3-.1-3-4.7ZM14.5 6.1c.7-.9 1.2-2.1 1.1-3.3-1.1 0-2.4.7-3.1 1.6-.7.8-1.3 2-1.1 3.2 1.2.1 2.4-.6 3.1-1.5Z" />
    </svg>
  );
}
