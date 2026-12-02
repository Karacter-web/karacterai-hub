import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Github } from "lucide-react";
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
import { supabase } from "@/integrations/supabase/client";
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

export function AuthPage() {
  const navigate = useNavigate();
  const passwordRecovery = useRef(false);
  const [mode, setMode] = useState<AuthMode>("sign-in");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [language, setLanguage] = useState<LanguageCode>(DEFAULT_LANGUAGE);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaRevision, setCaptchaRevision] = useState(0);
  const siteKey = import.meta.env["VITE_HCAPTCHA_SITE_KEY"]?.trim() ?? "";
  const isRecovery = mode === "reset-password";
  const needsCaptcha = !isRecovery;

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
    const hashParams = new URLSearchParams(window.location.hash.slice(1));
    const isAuthCallback =
      searchParams.has("code") ||
      searchParams.has("type") ||
      hashParams.has("access_token") ||
      hashParams.has("type");
    const isPasswordRecovery =
      searchParams.get("type") === "recovery" || hashParams.get("type") === "recovery";

    if (isPasswordRecovery) {
      passwordRecovery.current = true;
      setMode("reset-password");
    }

    const enterWorkspace = () => {
      if (!active || redirecting) return;
      redirecting = true;
      void navigate({ to: "/chat", replace: true }).catch(() => {
        redirecting = false;
      });
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        passwordRecovery.current = true;
        setMode("reset-password");
        resetCaptcha();
      } else if (event === "SIGNED_IN" && session?.user && !passwordRecovery.current) {
        enterWorkspace();
      }
    });

    if (!isAuthCallback) {
      void supabase.auth
        .getUser()
        .then(({ data, error: userError }) => {
          if (!userError && data.user && !passwordRecovery.current) enterWorkspace();
        })
        .catch(() => undefined);
    }

    return () => {
      active = false;
      subscription.unsubscribe();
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
        await navigate({ to: "/chat", replace: true });
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email,
          password,
          options: { captchaToken: getCaptchaToken() },
        });
        if (signInError) throw signInError;
      }

      if (!isRecovery) await navigate({ to: "/chat", replace: true });
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "We couldn't complete sign in. Try again.",
      );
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
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: `${window.location.origin}/auth` },
      });
      if (oauthError) throw oauthError;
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
                  <span className="provider-g" aria-hidden="true">
                    G
                  </span>{" "}
                  Google
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void handleOAuth("github")}
                >
                  <Github aria-hidden="true" /> GitHub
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
                <Input
                  id="password"
                  type="password"
                  autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={8}
                  required
                />
              </div>
            )}
            {isRecovery && (
              <div className="form-field">
                <Label htmlFor="confirm-password">Confirm new password</Label>
                <Input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  minLength={8}
                  required
                />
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

          <p className="auth-footnote">
            Google and GitHub sign-in are managed by the connected Supabase project. Supabase
            CAPTCHA protection applies to email sign-in, sign-up, and password reset requests.
          </p>
        </div>
      </section>
    </main>
  );
}
