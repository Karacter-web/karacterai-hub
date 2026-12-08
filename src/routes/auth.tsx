import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Eye, EyeOff, Github } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CaptchaVerification } from "@/components/karacter/captcha-verification";
import { karacterFetch } from "@/lib/karacter-fetch";
import {
  DEFAULT_LANGUAGE,
  isLanguageCode,
  SUPPORTED_LANGUAGES,
  type LanguageCode,
} from "@/lib/languages";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in | Karacter Hub" },
      { name: "description", content: "Sign in or create your Karacter Hub account." },
      { property: "og:title", content: "Sign in | Karacter Hub" },
      { property: "og:description", content: "Sign in or create your Karacter Hub account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AuthPage,
});

type AuthMode = "sign-in" | "sign-up" | "forgot-password" | "reset-password";
type OAuthProvider = "google" | "github";

async function getAuthenticatedDestination(): Promise<"/admin" | "/chat"> {
  const response = await karacterFetch("/api/auth/session");
  const payload = await response.json().catch(() => null) as
    | { authenticated?: boolean; isAdmin?: boolean; error?: string }
    | null;
  if (!response.ok || !payload?.authenticated) {
    throw new Error(payload?.error ?? "Your sign-in session could not be verified. Please try again.");
  }
  return payload.isAdmin === true ? "/admin" : "/chat";
}

function getPasswordStrength(password: string) {
  const checks = [
    { label: "At least 8 characters", passed: password.length >= 8 },
    { label: "Lowercase letter", passed: /[a-z]/.test(password) },
    { label: "Uppercase letter", passed: /[A-Z]/.test(password) },
    { label: "Number", passed: /\d/.test(password) },
    { label: "Symbol", passed: /[^A-Za-z0-9]/.test(password) },
  ];
  const score = checks.filter((check) => check.passed).length;
  const label = password.length === 0 ? "Not entered" : score <= 2 ? "Weak" : score === 3 ? "Fair" : score === 4 ? "Good" : "Strong";
  const level =
    password.length === 0
      ? "empty"
      : score <= 2
        ? "weak"
        : score === 3
          ? "fair"
          : score === 4
            ? "good"
            : "strong";
  return { checks, score, label, level };
}

export function AuthPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const passwordRecovery = useRef(false);
  const [mode, setMode] = useState<AuthMode>("sign-in");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmPasswordVisible, setConfirmPasswordVisible] = useState(false);
  const [language, setLanguage] = useState<LanguageCode>(DEFAULT_LANGUAGE);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaRevision, setCaptchaRevision] = useState(0);
  const siteKey = import.meta.env["VITE_HCAPTCHA_SITE_KEY"]?.trim() ?? "";
  const isRecovery = mode === "reset-password";
  const needsCaptcha = !isRecovery;
  const showPasswordStrength = mode === "sign-up" || isRecovery;
  const passwordStrength = getPasswordStrength(password);

  function resetCaptcha() {
    setCaptchaToken(null);
    setCaptchaRevision((revision) => revision + 1);
  }

  function changeMode(nextMode: AuthMode) {
    setMode(nextMode);
    passwordRecovery.current = nextMode === "reset-password";
    setError("");
    setNotice("");
    resetCaptcha();
  }

  useEffect(() => {
    let active = true;
    let redirecting = false;
    const searchParams = new URLSearchParams(window.location.search);
    const isPasswordRecovery = searchParams.get("type") === "recovery";

    if (isPasswordRecovery) {
      passwordRecovery.current = true;
      setMode("reset-password");
    }
    if (searchParams.get("verified") === "true") {
      setNotice("Your email address is confirmed. You can now sign in.");
    }

    const callbackError = searchParams.get("error");
    if (callbackError) {
      const messages: Record<string, string> = {
        oauth_state_invalid: "The sign-in request expired or could not be verified. Try again.",
        oauth_callback_invalid: "The sign-in provider returned an incomplete response. Try again.",
        oauth_exchange_failed: "The sign-in provider could not complete authentication. Try again.",
        role_check_failed: "Your account role could not be verified. Please try again.",
        session_creation_failed: "A secure sign-in session could not be created. Please try again.",
      };
      setError(messages[callbackError] ?? "Authentication could not be completed. Try again.");
    }

    if (!isPasswordRecovery && !callbackError) {
      void karacterFetch("/api/auth/session")
        .then(async (response) => {
          if (!response.ok) return null;
          return await response.json() as { authenticated?: boolean; isAdmin?: boolean };
        })
        .then(async (session) => {
          if (!active || redirecting || !session?.authenticated) return;
          redirecting = true;
          await navigate({ to: session.isAdmin === true ? "/admin" : "/chat", replace: true });
        })
        .catch(() => undefined);
    }

    return () => {
      active = false;
    };
  }, [navigate]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");

    if (needsCaptcha && !captchaToken) {
      setError("Complete the security check before continuing.");
      return;
    }
    if (isRecovery && password !== confirmPassword) {
      setError("Your passwords do not match.");
      return;
    }

    const getCaptchaToken = () => {
      if (!captchaToken) throw new Error("Complete the security check before continuing.");
      return captchaToken;
    };

    setBusy(true);

    try {
      if (mode === "sign-up") {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { display_name: displayName.trim(), preferred_language: language },
            emailRedirectTo: `${window.location.origin}/auth`,
            captchaToken: getCaptchaToken(),
          },
        });

        if (signUpError) throw signUpError;
        if (!data.session) {
          setNotice("Check your email to confirm your account, then return here to sign in.");
          return;
        }
      } else if (mode === "forgot-password") {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/auth`,
          captchaToken: getCaptchaToken(),
        });
        if (resetError) throw resetError;
        setNotice("If an account exists for that email, a password reset link is on its way.");
        return;
      } else if (isRecovery) {
        const { error: updateError } = await supabase.auth.updateUser({ password });
        if (updateError) throw updateError;
        queryClient.clear();
      await navigate({ to: await getAuthenticatedDestination(), replace: true });
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email,
          password,
          options: { captchaToken: getCaptchaToken() },
        });
        if (signInError) throw signInError;
      }

      if (!isRecovery) await navigate({ to: await getAuthenticatedDestination(), replace: true });
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "We couldn't complete sign in. Try again.",
      );
    } finally {
      if (needsCaptcha) resetCaptcha();
      setBusy(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");

    if (needsCaptcha && !captchaToken) {
      setError("Complete the security check before continuing.");
      return;
    }
    if (isRecovery && password !== confirmPassword) {
      setError("Your passwords do not match.");
      return;
    }

    const getCaptchaToken = () => {
      if (!captchaToken) throw new Error("Complete the security check before continuing.");
      return captchaToken;
    };

    setBusy(true);
    try {
      if (mode === "sign-up") {
        const response = await karacterFetch("/api/auth/sign-up", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email,
            password,
            displayName,
            language,
            captchaToken: getCaptchaToken(),
          }),
        });
        const result = await response.json().catch(() => null) as
          | { requiresEmailConfirmation?: boolean; error?: string }
          | null;
        if (!response.ok) throw new Error(result?.error ?? "We couldn't create your account.");
        if (result?.requiresEmailConfirmation) {
          setNotice("Check your email to confirm your account, then return here to sign in.");
          return;
        }
      } else if (mode === "forgot-password") {
        const response = await karacterFetch("/api/auth/recovery", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, captchaToken: getCaptchaToken() }),
        });
        const result = await response.json().catch(() => null) as { error?: string } | null;
        if (!response.ok) throw new Error(result?.error ?? "The password reset request could not be sent.");
        setNotice("If an account exists for that email, a password reset link is on its way.");
        return;
      } else if (isRecovery) {
        const response = await karacterFetch("/api/auth/password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password }),
        });
        const result = await response.json().catch(() => null) as { error?: string } | null;
        if (!response.ok) throw new Error(result?.error ?? "Your password could not be updated.");
      } else {
        const response = await karacterFetch("/api/auth/sign-in", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password, captchaToken: getCaptchaToken() }),
        });
        const result = await response.json().catch(() => null) as { error?: string } | null;
        if (!response.ok) throw new Error(result?.error ?? "We couldn't complete sign in. Try again.");
      }

      await navigate({ to: await getAuthenticatedDestination(), replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "We couldn't complete sign in. Try again.");
    } finally {
      if (needsCaptcha) resetCaptcha();
      setBusy(false);
    }
  }

  async function handleOAuth(provider: OAuthProvider) {
    setError("");
    setNotice("");
    resetCaptcha();
    setBusy(true);

    try {
      const response = await karacterFetch("/api/auth/oauth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider }),
      });
      const result = await response.json().catch(() => null) as { url?: string; error?: string } | null;
      if (!response.ok || !result?.url) {
        throw new Error(result?.error ?? "That sign-in option is unavailable.");
      }
      window.location.assign(result.url);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "That sign-in option is unavailable.");
      setBusy(false);
    }
  }

  const pageTitle =
    mode === "sign-up"
      ? "Make room for your voice"
      : mode === "forgot-password"
        ? "Reset your password"
        : isRecovery
          ? "Choose a new password"
          : "Welcome back";
  const pageDescription =
    mode === "sign-up"
      ? "Create an account to begin."
      : mode === "forgot-password"
        ? "Enter your email and we’ll send a password reset link."
        : isRecovery
          ? "Choose a new password for your account."
          : "Sign in to continue your conversations.";

  return (
    <main className="auth-page">
      <section className="auth-visual" aria-label="Karacter Hub">
        <img
          src="/images/karacter-hero.webp"
          alt="A woman in a Lagos workspace using her laptop and phone."
        />
        <div className="auth-visual__content">
          <Link to="/" className="auth-visual__brand">
            <img className="wordmark__symbol" src="/logo.png" alt="" /> Karacter Hub
          </Link>
          <p className="auth-visual__line">
            Come as you are.
            <br />
            Speak as you think.
          </p>
          <p className="auth-visual__languages">EN · PCM · IG · YO · HA</p>
        </div>
      </section>

      <section className="auth-panel">
        <div className="auth-panel__top">
          <Link to="/" className="auth-back">
            ← Back to Karacter Hub
          </Link>
          {isRecovery ? (
            <Button type="button" size="sm" variant="ghost" onClick={() => changeMode("sign-in")}>
              Back to sign in
            </Button>
          ) : mode === "forgot-password" ? (
            <Button type="button" size="sm" variant="ghost" onClick={() => changeMode("sign-in")}>
              Back to sign in
            </Button>
          ) : (
            <div className="auth-switch" role="group" aria-label="Account action">
              <Button
                type="button"
                size="sm"
                variant={mode === "sign-in" ? "secondary" : "ghost"}
                onClick={() => changeMode("sign-in")}
              >
                Sign in
              </Button>
              <Button
                type="button"
                size="sm"
                variant={mode === "sign-up" ? "secondary" : "ghost"}
                onClick={() => changeMode("sign-up")}
              >
                Create account
              </Button>
            </div>
          )}
        </div>

        <div className="auth-card">
          <p className="auth-card__eyebrow">KARACTER HUB / ACCOUNT</p>
          <h1>{pageTitle}</h1>
          <p className="auth-card__description">{pageDescription}</p>

          {(mode === "sign-in" || mode === "sign-up") && (
            <>
              <div className="auth-providers">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void handleOAuth("google")}
                >
                  <svg className="provider-google-mark" viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
                    <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11c-.5 2.5-2 4.6-4.2 6v5h6.8c4-3.7 6-9 6-14.7z" />
                    <path fill="#34A853" d="M24 44c5.4 0 10-1.8 13.4-4.8l-6.8-5c-1.9 1.3-4.2 2-6.6 2-5.1 0-9.4-3.4-11-8H4v5.2C7.4 39.8 15.1 44 24 44z" />
                    <path fill="#FBBC05" d="M13 28.2a12.3 12.3 0 0 1 0-8.4v-5.2H4a20 20 0 0 0 0 18.8z" />
                    <path fill="#EA4335" d="M24 11.8c2.9 0 5.5 1 7.5 3.1l5.6-5.6C33.7 5.9 29.1 4 24 4 15.1 4 7.4 8.2 4 14.6l9 5.2c1.6-4.6 5.9-8 11-8z" />
                  </svg>
                  Google
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void handleOAuth("github")}
                >
                  <Github className="provider-github-mark" aria-hidden="true" /> GitHub
                </Button>
              </div>

              <div className="auth-divider">
                <span>or use email</span>
              </div>
            </>
          )}

          <form className="auth-form" onSubmit={(event) => void handleSubmit(event)}>
            {mode === "sign-up" && (
              <>
                <div className="form-field">
                  <Label htmlFor="display-name">Display name</Label>
                  <Input
                    id="display-name"
                    autoComplete="name"
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    required
                    maxLength={80}
                  />
                </div>
                <div className="form-field">
                  <Label htmlFor="preferred-language">Preferred language</Label>
                  <Select
                    value={language}
                    onValueChange={(value) => {
                      if (isLanguageCode(value)) setLanguage(value);
                    }}
                  >
                    <SelectTrigger id="preferred-language">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SUPPORTED_LANGUAGES.map((item) => (
                        <SelectItem key={item.code} value={item.code}>
                          {item.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </>
            )}
            {!isRecovery && (
              <div className="form-field">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    if (captchaToken) resetCaptcha();
                  }}
                  required
                />
              </div>
            )}
            {mode !== "forgot-password" && (
              <div className="form-field">
                <Label htmlFor="password">{isRecovery ? "New password" : "Password"}</Label>
                <div className="auth-password-input">
                  <Input
                    id="password"
                    className="auth-password-input__field"
                    type={passwordVisible ? "text" : "password"}
                    autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    minLength={8}
                    required
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="auth-password-toggle"
                    aria-label={passwordVisible ? "Hide password" : "Show password"}
                    aria-pressed={passwordVisible}
                    onClick={() => setPasswordVisible((visible) => !visible)}
                  >
                    {passwordVisible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                  </Button>
                </div>
                {showPasswordStrength && (
                  <div className="password-strength" aria-live="polite">
                    <div className="password-strength__header">
                      <span>Password strength</span>
                      <strong className={"password-strength__label is-" + passwordStrength.level}>
                        {passwordStrength.label}
                      </strong>
                    </div>
                    <div
                      className={"password-strength__track is-" + passwordStrength.level}
                      role="meter"
                      aria-label="Password strength"
                      aria-valuemin={0}
                      aria-valuemax={5}
                      aria-valuenow={passwordStrength.score}
                      aria-valuetext={passwordStrength.label}
                    >
                      <span style={{ width: (passwordStrength.score / 5) * 100 + "%" }} />
                    </div>
                    <ul className="password-strength__checks">
                      {passwordStrength.checks.map((check) => (
                        <li key={check.label} className={check.passed ? "is-passed" : ""}>
                          <span aria-hidden="true">{check.passed ? "✓" : "○"}</span>
                          {check.label}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
            {isRecovery && (
              <div className="form-field">
                <Label htmlFor="confirm-password">Confirm new password</Label>
                <div className="auth-password-input">
                  <Input
                    id="confirm-password"
                    className="auth-password-input__field"
                    type={confirmPasswordVisible ? "text" : "password"}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    minLength={8}
                    required
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="auth-password-toggle"
                    aria-label={confirmPasswordVisible ? "Hide confirmation password" : "Show confirmation password"}
                    aria-pressed={confirmPasswordVisible}
                    onClick={() => setConfirmPasswordVisible((visible) => !visible)}
                  >
                    {confirmPasswordVisible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                  </Button>
                </div>
              </div>
            )}
            {mode === "sign-in" && (
              <button
                className="auth-link"
                type="button"
                onClick={() => changeMode("forgot-password")}
              >
                Forgot password?
              </button>
            )}

            {needsCaptcha && (
              <CaptchaVerification
                key={captchaRevision}
                siteKey={siteKey}
                onTokenChange={setCaptchaToken}
                onRetry={resetCaptcha}
              />
            )}

            {error && (
              <p className="form-message form-message--error" role="alert">
                {error}
              </p>
            )}
            {notice && (
              <p className="form-message form-message--success" role="status">
                {notice}
              </p>
            )}

            <Button
              className="auth-submit"
              type="submit"
              size="lg"
              disabled={busy || (needsCaptcha && !captchaToken)}
            >
              {busy
                ? "Please wait…"
                : mode === "sign-in"
                  ? "Sign in"
                  : mode === "sign-up"
                    ? "Create account"
                    : mode === "forgot-password"
                      ? "Send reset link"
                      : "Update password"}
            </Button>
          </form>

          <p className="auth-legal-links">
            By continuing, you agree to our{" "}
            <a href="/resources.html?topic=terms-of-service">Terms of Service</a> and acknowledge
            our <a href="/resources.html?topic=privacy-policy">Privacy Policy</a>.
          </p>
          <p className="auth-footnote">
            Google and GitHub sign-in are managed by the connected Supabase project. Supabase
            CAPTCHA protection applies to email sign-in, sign-up, and password reset requests.
          </p>
        </div>
      </section>
    </main>
  );
}
