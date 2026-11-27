"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from "react";
import { adminAccessApi, ApiError, authApi, isAdminRole, type AuthUser, type OAuthSignInResponse } from "@/lib/api";
import { useAuth } from "@/lib/auth/AuthContext";
import { destinationAfterLogin, goTo, reloadWhenRestoredFromCache } from "@/lib/auth/redirect";
import { configuredProviders, renderGoogleButton, signInWithApple, type ProviderCredential, type SocialProvider } from "@/lib/socialSignIn";
import { isEmail, isName, isOtp, isPassword, normalizeIdentifier, normalizePhone } from "@/lib/auth/validation";
import { AuthScreenView } from "./AuthScreenView";

/** Which page this is: student login / sign-up, or the admin login / admin access request. */
export type AuthVariant = "login" | "signup" | "admin-login" | "admin-request";

/** What the card shows. */
export type AuthView = "form" | "verify" | "admin-verify" | "reset-request" | "reset-code" | "social-phone" | "social-code" | "done";

export type AuthField = "name" | "email" | "phone" | "password" | "confirm" | "code" | "emailCode" | "phoneCode" | "identifier";

type Channel = "email" | "phone";

const RESEND_SECONDS = 30;

const variantFor = (pathname: string): AuthVariant =>
  pathname === "/signup" ? "signup" : pathname === "/admin/login" ? "admin-login" : pathname === "/admin/signup" ? "admin-request" : "login";

const messageOf = (error: unknown): string => (error instanceof Error && error.message ? error.message : "Something went wrong. Please try again.");

/** The provider popup was closed: not an error worth showing. */
const wasDismissed = (error: unknown): boolean =>
  typeof error === "object" && error !== null && (error as { error?: unknown }).error === "popup_closed_by_user";

/**
 * Login, sign-up and admin access screen, connected to the FastAPI backend:
 * email + password or phone code login, sign-up with email and phone verification, password reset,
 * and Google / Apple when their client IDs are configured. After signing in, people go to the page
 * they came from (validated) or to their role's home: /dashboard for students, /admin for admins.
 */
export function AuthScreen() {
  const pathname = usePathname();
  const router = useRouter();
  const variant = variantFor(pathname);
  const admin = variant === "admin-login" || variant === "admin-request";
  const { user, login, logout, signInWithTokens } = useAuth();

  const [view, setView] = useState<AuthView>("form");
  const [method, setMethod] = useState<"email" | "phone">("email");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [phone, setPhone] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [otp, setOtp] = useState<string[]>(["", "", "", "", "", ""]);
  const [otpSent, setOtpSent] = useState(false);
  const [codes, setCodes] = useState<Record<Channel, string>>({ email: "", phone: "" });
  const [verified, setVerified] = useState<Record<Channel, boolean>>({ email: false, phone: false });
  const [codesSent, setCodesSent] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [socialName, setSocialName] = useState("");
  const [socialPhone, setSocialPhone] = useState("");
  const [socialCode, setSocialCode] = useState("");
  const [signupToken, setSignupToken] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const [error, setError] = useState("");
  const [errorField, setErrorField] = useState<AuthField | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(0);
  const [doneTitle, setDoneTitle] = useState("");

  const heroRef = useRef<HTMLElement | null>(null);
  const skyRef = useRef<HTMLCanvasElement | null>(null);
  const googleRef = useRef<HTMLDivElement | null>(null);
  const credential = useRef<{ provider: SocialProvider; value: ProviderCredential } | null>(null);
  /** Set once a login succeeded and the browser is leaving for the portal. */
  const [leaving, setLeaving] = useState(false);
  /** A message to show on the page a tab switch lands on. */
  const carriedNotice = useRef("");

  // Each page (tab) starts on its form; tab switches keep what was typed.
  const [shownVariant, setShownVariant] = useState(variant);
  if (shownVariant !== variant) {
    setShownVariant(variant);
    setView("form");
    setError("");
    setErrorField(null);
    setNotice("");
  }

  const providers = admin ? [] : configuredProviders();

  /* ---------------- lifecycle ---------------- */

  // The design's animated sky behind the card.
  useEffect(() => {
    let stop: (() => void) | undefined;
    let dead = false;
    import("@/lib/design/sky-v2").then(({ startSky }) => {
      if (dead || !skyRef.current || !heroRef.current) return;
      stop = startSky(skyRef.current, heroRef.current);
    });
    return () => {
      dead = true;
      stop?.();
    };
  }, []);

  useEffect(reloadWhenRestoredFromCache, []);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  // Old design links use /login?tab=signup.
  useEffect(() => {
    if (variant === "login" && new URLSearchParams(window.location.search).get("tab") === "signup") {
      router.replace("/signup");
    }
  }, [variant, router]);

  useEffect(() => {
    if (!carriedNotice.current) return;
    const message = carriedNotice.current;
    carriedNotice.current = "";
    const t = setTimeout(() => setNotice(message), 0);
    return () => clearTimeout(t);
  }, [variant]);

  /** Leaves for the portal: the validated `next` page, else the role's home. */
  const leave = (me: AuthUser) => {
    setLeaving(true);
    setDoneTitle(isAdminRole(me.role) ? "Welcome back, administrator" : "You’re logged in");
    setView("done");
    const next = new URLSearchParams(window.location.search).get("next");
    goTo(destinationAfterLogin(me.role, next), { replace: true });
  };

  // Already signed in (session restored from the refresh cookie): go on, as after a login.
  // Admin pages keep a signed-in student here so they can log in with an admin account; an
  // administrator who opens the access-request page goes to the Command Center instead.
  const alreadySignedIn =
    Boolean(user) && !leaving && !busy &&
    (variant === "admin-request" ? Boolean(user && isAdminRole(user.role)) : !(variant === "admin-login" && user && !isAdminRole(user.role)));
  useEffect(() => {
    if (!alreadySignedIn || !user) return;
    const next = new URLSearchParams(window.location.search).get("next");
    goTo(destinationAfterLogin(user.role, next), { replace: true });
  }, [alreadySignedIn, user]);
  const studentOnAdminLogin =
    variant === "admin-login" && user && !isAdminRole(user.role) && !busy
      ? `You are signed in as ${user.name}, a student account. Log in with an administrator account to continue.`
      : "";

  /* ---------------- helpers ---------------- */

  const fail = (message: string, field: AuthField | null = null) => {
    setError(message);
    setErrorField(field);
    setShake((n) => n + 1);
  };

  const run = async (action: () => Promise<void>, fallback?: string) => {
    setError("");
    setErrorField(null);
    setNotice("");
    setBusy(true);
    try {
      await action();
    } catch (err) {
      if (!wasDismissed(err)) fail(err instanceof ApiError && err.status === 429 ? messageOf(err) : fallback ?? messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  /** Admin pages only let administrators through; anyone else is signed out again. */
  const completeLogin = async (me: AuthUser) => {
    if (variant === "admin-login" && !isAdminRole(me.role)) {
      await logout();
      throw new Error("This account does not have administrator access. Students can log in on the student login page.");
    }
    leave(me);
  };

  const switchTo = (path: string) => {
    if (pathname === path) return;
    router.replace(`${path}${window.location.search}`, { scroll: false });
  };

  /* ---------------- login (email + password) ---------------- */

  const submitEmail = (e?: FormEvent) => {
    e?.preventDefault();
    if (variant === "signup") return submitSignup();
    const id = normalizeIdentifier(email);
    if (!id || !id.includes("@")) return fail("Enter a valid email address.", "email");
    if (!password) return fail("Enter your password.", "password");
    run(
      async () => completeLogin(await login(id, password)),
      "We couldn’t sign you in with those details. Check them and try again.",
    );
  };

  const submitAdminRequest = (e?: FormEvent) => {
    e?.preventDefault();
    if (!isName(name)) return fail("Enter your full name.", "name");
    if (!isEmail(email)) return fail("Enter a valid email address.", "email");
    const digits = normalizePhone(phone);
    if (!digits) return fail("Enter a 10-digit mobile number.", "phone");
    if (!isPassword(password)) return fail("Use 8 to 128 characters for your password.", "password");
    if (password !== confirm) return fail("The passwords do not match.", "confirm");
    run(async () => {
      const request = await adminAccessApi.request({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        phone: digits,
        password,
        password_confirmation: confirm,
      });
      setConfirm("");
      if (request.email_verification_required) {
        openAdminVerification();
        setResendIn(RESEND_SECONDS);
        setNotice("Enter the 6-digit code sent to your email. Your request is already visible to the Super Admin.");
      } else {
        setDoneTitle("Request received");
        setView("done");
        setPassword("");
        setConfirm("");
        setNotice("Your request is pending Super Admin approval. You can sign in with these details after approval.");
      }
    });
  };

  const openAdminVerification = () => {
    setCodes((current) => ({ ...current, email: "" }));
    setError("");
    setErrorField(null);
    setNotice("");
    setView("admin-verify");
  };

  const submitAdminVerification = (e?: FormEvent) => {
    e?.preventDefault();
    if (!isEmail(email)) return fail("Enter a valid email address.", "email");
    if (!isPassword(password)) return fail("Enter the password you chose when applying.", "password");
    if (!isOtp(codes.email)) return fail("Enter the 6-digit email code.", "emailCode");
    run(async () => {
      await adminAccessApi.verifyEmail(email.trim().toLowerCase(), password, codes.email);
      setDoneTitle("Request verified");
      setView("done");
      setPassword("");
      setConfirm("");
      setNotice("Your request is pending Super Admin approval. You can sign in with your chosen password after approval.");
    });
  };

  const resendAdminVerification = () => {
    if (resendIn > 0) return;
    if (!isEmail(email)) return fail("Enter a valid email address.", "email");
    run(async () => {
      await adminAccessApi.resendVerification(email.trim().toLowerCase());
      setResendIn(RESEND_SECONDS);
      setNotice("If your request is awaiting verification, a new code is on its way.");
    });
  };

  /* ---------------- login (phone + code) ---------------- */

  const submitPhone = (e?: FormEvent) => {
    e?.preventDefault();
    const digits = normalizePhone(phone);
    if (!digits) return fail("Enter a 10-digit mobile number.", "phone");
    if (!otpSent) {
      run(async () => {
        await authApi.requestOtp("phone", digits, "login");
        setOtpSent(true);
        setOtp(["", "", "", "", "", ""]);
        setResendIn(RESEND_SECONDS);
      });
      return;
    }
    const code = otp.join("");
    if (!isOtp(code)) return fail("Enter all 6 digits of the code.", "code");
    run(async () => {
      const result = await authApi.verifyOtp("phone", digits, "login", code);
      if (!result.access_token || !result.expires_in) {
        throw new Error("This account is not fully verified yet. Use “Finish verifying your account” to verify your email and phone.");
      }
      await completeLogin(await signInWithTokens({ access_token: result.access_token, expires_in: result.expires_in }));
    });
  };

  const resendPhoneCode = () => {
    const digits = normalizePhone(phone);
    if (!digits || resendIn > 0) return;
    run(async () => {
      await authApi.requestOtp("phone", digits, "login");
      setResendIn(RESEND_SECONDS);
      setNotice("A new code is on its way.");
    });
  };

  /* ---------------- sign-up + verification ---------------- */

  function submitSignup() {
    if (!isName(name)) return fail("Enter your full name.", "name");
    if (!isEmail(email)) return fail("Enter a valid email address.", "email");
    const digits = normalizePhone(phone);
    if (!digits) return fail("Enter a 10-digit mobile number.", "phone");
    if (!isPassword(password)) return fail("Use 8 to 128 characters for your password.", "password");
    if (password !== confirm) return fail("The passwords do not match.", "confirm");
    const referralCode = new URLSearchParams(window.location.search).get("ref")?.trim().toUpperCase();
    run(async () => {
      try {
        await authApi.signup({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          phone: digits,
          password,
          password_confirmation: confirm,
          ...(referralCode ? { referral_code: referralCode } : {}),
        });
      } catch (err) {
        // The link's referral code is unknown (404): there is no field to clear it, so drop it from the
        // address and let the next submit create the account without it (MED-04).
        if (referralCode && err instanceof ApiError && err.status === 404) {
          const url = new URL(window.location.href);
          url.searchParams.delete("ref");
          window.history.replaceState(window.history.state, "", url);
          throw new ApiError(404, "This referral link is not valid. Select Create free account again to sign up without it.");
        }
        throw err;
      }
      setPhone(digits);
      setVerified({ email: false, phone: false });
      setCodes({ email: "", phone: "" });
      setCodesSent(true);
      setResendIn(RESEND_SECONDS);
      setView("verify");
      setNotice("Account created. Enter the 6-digit codes sent to your email and mobile number.");
    });
  }

  const destination = (channel: Channel) => (channel === "email" ? email.trim().toLowerCase() : normalizePhone(phone) ?? "");

  /** "Finish verifying": an account created earlier whose codes were never entered. */
  const sendVerificationCodes = (e?: FormEvent) => {
    e?.preventDefault();
    if (!isEmail(email)) return fail("Enter a valid email address.", "email");
    if (!normalizePhone(phone)) return fail("Enter a 10-digit mobile number.", "phone");
    run(async () => {
      await Promise.all((["email", "phone"] as Channel[]).map((c) => authApi.requestOtp(c, destination(c), "registration")));
      setCodesSent(true);
      setResendIn(RESEND_SECONDS);
      setNotice("If an unverified account matches, codes were sent to its email and mobile number.");
    });
  };

  const resendCode = (channel: Channel) => {
    if (resendIn > 0) return;
    run(async () => {
      await authApi.requestOtp(channel, destination(channel), "registration");
      setResendIn(RESEND_SECONDS);
      setNotice(`A new code was sent to your ${channel === "email" ? "email" : "mobile number"}.`);
    });
  };

  const submitVerify = (e?: FormEvent) => {
    e?.preventDefault();
    if (!codesSent) return sendVerificationCodes();
    for (const channel of ["email", "phone"] as Channel[]) {
      if (!verified[channel] && !isOtp(codes[channel])) {
        return fail(`Enter the 6-digit ${channel === "email" ? "email" : "mobile"} code.`, channel === "email" ? "emailCode" : "phoneCode");
      }
    }
    run(async () => {
      const done = { ...verified };
      for (const channel of ["email", "phone"] as Channel[]) {
        if (done[channel]) continue;
        await authApi.verifyOtp(channel, destination(channel), "registration", codes[channel].trim());
        done[channel] = true;
        setVerified({ ...done });
      }
      if (password) {
        await completeLogin(await login(email.trim().toLowerCase(), password));
      } else {
        const verifiedNotice = "Your account is verified. Log in to continue.";
        setView("form");
        setMethod("email");
        setNotice(verifiedNotice);
        carriedNotice.current = verifiedNotice;
        switchTo(admin ? "/admin/login" : "/login");
      }
    });
  };

  /* ---------------- password reset ---------------- */

  const openReset = () => {
    setIdentifier(method === "phone" ? phone : email);
    setResetCode("");
    setPassword("");
    setConfirm("");
    setError("");
    setNotice("");
    setView("reset-request");
  };

  const submitResetRequest = (e?: FormEvent) => {
    e?.preventDefault();
    const id = normalizeIdentifier(identifier);
    if (!id || (admin && !id.includes("@"))) {
      return fail(admin ? "Enter your admin email address." : "Enter your email address or 10-digit mobile number.", "identifier");
    }
    run(async () => {
      if (admin) await authApi.requestAdminSetup(id);
      else await authApi.forgotPassword(id);
      setIdentifier(id);
      setResendIn(RESEND_SECONDS);
      setView("reset-code");
      setNotice("If an account matches, we sent it a 6-digit reset code.");
    });
  };

  const resendResetCode = () => {
    const id = normalizeIdentifier(identifier);
    if (!id || resendIn > 0) return;
    run(async () => {
      if (admin) await authApi.requestAdminSetup(id);
      else await authApi.forgotPassword(id);
      setResendIn(RESEND_SECONDS);
      setNotice("If an account matches, a new code is on its way.");
    });
  };

  const submitResetCode = (e?: FormEvent) => {
    e?.preventDefault();
    if (!isOtp(resetCode)) return fail("Enter the 6-digit reset code.", "code");
    if (!isPassword(password)) return fail("Use 8 to 128 characters for your new password.", "password");
    if (password !== confirm) return fail("The passwords do not match.", "confirm");
    run(async () => {
      if (admin) await authApi.verifyAdminSetup(identifier, resetCode.trim(), password);
      else await authApi.resetPassword(identifier, resetCode.trim(), password);
      if (identifier.includes("@")) {
        setEmail(identifier);
        setMethod("email");
      }
      setPassword("");
      setConfirm("");
      setView("form");
      setNotice("Your password has been changed. Log in with your new password.");
    });
  };

  /* ---------------- Google / Apple ---------------- */

  const handleSocial = async (response: OAuthSignInResponse) => {
    if (response.status === "signed_in" && response.access_token && response.expires_in) {
      await completeLogin(await signInWithTokens({ access_token: response.access_token, expires_in: response.expires_in }));
    } else if (response.status === "phone_required" && response.signup_token) {
      setSignupToken(response.signup_token);
      setSocialName(response.name ?? "");
      setView("social-phone");
      setNotice(`Almost there: add your mobile number to finish creating the account for ${response.email ?? "you"}.`);
    } else if (response.status === "verify_phone" && response.phone) {
      setSocialPhone(response.phone);
      setSocialCode("");
      setResendIn(RESEND_SECONDS);
      setView("social-code");
      setNotice(`Enter the 6-digit code sent to ${response.phone}.`);
    } else {
      throw new Error("The sign-in could not be completed. Please try again.");
    }
  };

  const exchange = async (provider: SocialProvider, value: ProviderCredential) => {
    credential.current = { provider, value };
    await handleSocial(await authApi.oauthSignIn(provider, { id_token: value.idToken, nonce: value.nonce, name: value.name }));
  };
  const onGoogleCredential = useEffectEvent((value: ProviderCredential) => run(() => exchange("google", value)));
  const onGoogleError = useEffectEvent((err: unknown) => fail(messageOf(err)));

  const googleEnabled = providers.includes("google");
  useEffect(() => {
    const container = googleRef.current;
    if (!googleEnabled || view !== "form" || !container) return;
    renderGoogleButton(container, (value) => onGoogleCredential(value)).catch((err: unknown) => onGoogleError(err));
  }, [googleEnabled, view]);

  const apple = () => run(async () => exchange("apple", await signInWithApple()));

  /** The design keeps both buttons; a provider without a client ID explains instead of failing later. */
  const socialUnavailable = (provider: SocialProvider) => {
    const label = provider === "google" ? "Google" : "Apple";
    const env = provider === "google" ? "GOOGLE_CLIENT_ID" : "APPLE_CLIENT_ID";
    fail(
      process.env.NODE_ENV === "production"
        ? `${label} sign-in isn’t available right now. Please continue with email or phone.`
        : `${label} sign-in is not configured. Set NEXT_PUBLIC_${env} (frontend) and ${env} (backend); see docs/SOCIAL-SIGN-IN.md.`
    );
  };

  const submitSocialPhone = (e?: FormEvent) => {
    e?.preventDefault();
    if (!isName(socialName)) return fail("Enter your full name.", "name");
    const digits = normalizePhone(socialPhone);
    if (!digits) return fail("Enter a 10-digit mobile number.", "phone");
    run(async () => handleSocial(await authApi.oauthComplete({ signup_token: signupToken, name: socialName.trim(), phone: digits })));
  };

  const submitSocialCode = (e?: FormEvent) => {
    e?.preventDefault();
    if (!isOtp(socialCode)) return fail("Enter the 6-digit code.", "code");
    run(async () => {
      const current = credential.current;
      if (!current) throw new Error("Please sign in with your provider again.");
      await authApi.verifyOtp("phone", socialPhone, "registration", socialCode.trim());
      await exchange(current.provider, current.value);
    });
  };

  const resendSocialCode = () => {
    if (resendIn > 0) return;
    run(async () => {
      await authApi.requestOtp("phone", socialPhone, "registration");
      setResendIn(RESEND_SECONDS);
      setNotice(`A new code was sent to ${socialPhone}.`);
    });
  };

  /* ---------------- OTP boxes ---------------- */

  const setOtpDigit = (index: number, value: string) => {
    const digits = value.replace(/\D/g, "");
    setOtp((prev) => {
      const next = [...prev];
      if (digits.length > 1) {
        // Pasted or autofilled code: spread it over the boxes.
        digits.slice(0, 6 - index).split("").forEach((d, i) => (next[index + i] = d));
      } else {
        next[index] = digits;
      }
      return next;
    });
    return digits.length;
  };

  const backToForm = () => {
    credential.current = null;
    setView("form");
    setError("");
    setErrorField(null);
    setNotice("");
  };

  const pick = (m: "email" | "phone") => {
    setMethod(m);
    setError("");
    setErrorField(null);
  };

  return (
    <AuthScreenView
      heroRef={heroRef}
      skyRef={skyRef}
      googleRef={googleRef}
      s={{
        variant,
        view: alreadySignedIn ? "done" : view,
        method,
        name,
        email,
        password,
        confirm,
        phone,
        showPw,
        otp,
        otpSent,
        codes,
        verified,
        codesSent,
        identifier,
        resetCode,
        socialName,
        socialPhone,
        socialCode,
        resendIn,
        error,
        errorField,
        notice: notice || studentOnAdminLogin,
        busy,
        shake,
        doneTitle: alreadySignedIn ? "You’re already logged in" : doneTitle,
        providers,
      }}
      a={{
        setName,
        setEmail,
        setPassword,
        setConfirm,
        setPhone,
        setIdentifier,
        setResetCode,
        setSocialName,
        setSocialPhone,
        setSocialCode,
        setCode: (channel: Channel, value: string) => setCodes((prev) => ({ ...prev, [channel]: value.replace(/\D/g, "").slice(0, 6) })),
        togglePw: () => setShowPw((v) => !v),
        pickEmail: () => pick("email"),
        pickPhone: () => pick("phone"),
        tabLogin: () => switchTo(admin ? "/admin/login" : "/login"),
        tabSignup: () => switchTo(admin ? "/admin/signup" : "/signup"),
        submitEmail,
        submitAdminRequest,
        openAdminVerification,
        submitAdminVerification,
        resendAdminVerification,
        submitPhone,
        resendPhoneCode,
        changeNumber: () => {
          setOtpSent(false);
          setError("");
          setErrorField(null);
        },
        setOtpDigit,
        openVerify: () => {
          setCodesSent(false);
          setVerified({ email: false, phone: false });
          setCodes({ email: "", phone: "" });
          setError("");
          setNotice("");
          setView("verify");
        },
        submitVerify,
        resendCode,
        openReset,
        submitResetRequest,
        submitResetCode,
        resendResetCode,
        apple,
        socialUnavailable,
        submitSocialPhone,
        submitSocialCode,
        resendSocialCode,
        backToForm,
      }}
    />
  );
}

export type AuthState = {
  variant: AuthVariant;
  view: AuthView;
  method: "email" | "phone";
  name: string;
  email: string;
  password: string;
  confirm: string;
  phone: string;
  showPw: boolean;
  otp: string[];
  otpSent: boolean;
  codes: Record<Channel, string>;
  verified: Record<Channel, boolean>;
  codesSent: boolean;
  identifier: string;
  resetCode: string;
  socialName: string;
  socialPhone: string;
  socialCode: string;
  resendIn: number;
  error: string;
  errorField: AuthField | null;
  notice: string;
  busy: boolean;
  shake: number;
  doneTitle: string;
  providers: SocialProvider[];
};

export type AuthActions = {
  setName: (v: string) => void;
  setEmail: (v: string) => void;
  setPassword: (v: string) => void;
  setConfirm: (v: string) => void;
  setPhone: (v: string) => void;
  setIdentifier: (v: string) => void;
  setResetCode: (v: string) => void;
  setSocialName: (v: string) => void;
  setSocialPhone: (v: string) => void;
  setSocialCode: (v: string) => void;
  setCode: (channel: Channel, value: string) => void;
  togglePw: () => void;
  pickEmail: () => void;
  pickPhone: () => void;
  tabLogin: () => void;
  tabSignup: () => void;
  submitEmail: (e?: FormEvent) => void;
  submitAdminRequest: (e?: FormEvent) => void;
  openAdminVerification: () => void;
  submitAdminVerification: (e?: FormEvent) => void;
  resendAdminVerification: () => void;
  submitPhone: (e?: FormEvent) => void;
  resendPhoneCode: () => void;
  changeNumber: () => void;
  /** Sets one OTP box; returns how many digits were entered (a paste fills several boxes). */
  setOtpDigit: (index: number, value: string) => number;
  openVerify: () => void;
  submitVerify: (e?: FormEvent) => void;
  resendCode: (channel: Channel) => void;
  openReset: () => void;
  submitResetRequest: (e?: FormEvent) => void;
  submitResetCode: (e?: FormEvent) => void;
  resendResetCode: () => void;
  apple: () => void;
  socialUnavailable: (provider: SocialProvider) => void;
  submitSocialPhone: (e?: FormEvent) => void;
  submitSocialCode: (e?: FormEvent) => void;
  resendSocialCode: () => void;
  backToForm: () => void;
};
