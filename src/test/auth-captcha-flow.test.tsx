import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  karacterFetch: vi.fn(),
  signedIn: false,
  lastSignInBody: null as Record<string, unknown> | null,
  lastRecoveryBody: null as Record<string, unknown> | null,
}));

vi.mock("@/lib/karacter-fetch", () => ({ karacterFetch: mocks.karacterFetch }));

vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  return {
    ...actual,
    Link: ({
      children,
      to,
      className,
    }: {
      children: ReactNode;
      to: string;
      className?: string;
    }) => (
      <a href={to} className={className}>
        {children}
      </a>
    ),
    useNavigate: () => mocks.navigate,
  };
});

vi.mock("@hcaptcha/react-hcaptcha", () => ({
  default: ({
    onReady,
    onVerify,
    onExpire,
  }: {
    onReady: () => void;
    onVerify: (token: string) => void;
    onExpire: () => void;
  }) => (
    <div>
      <button type="button" onClick={onReady}>Load CAPTCHA</button>
      <button type="button" onClick={() => onVerify("verified-captcha-token")}>Verify CAPTCHA</button>
      <button type="button" onClick={onExpire}>Expire CAPTCHA</button>
    </div>
  ),
}));

import { AuthPage } from "@/routes/auth";

function jsonResponse(payload: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => payload,
  } as Response;
}

function renderAuthPage() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthPage />
    </QueryClientProvider>,
  );
}

function getAuthForm() {
  return screen.getByLabelText("Email").closest("form") as HTMLFormElement;
}

describe("authentication CAPTCHA flows", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_HCAPTCHA_SITE_KEY", "public-site-key");
    mocks.navigate.mockResolvedValue(undefined);
    mocks.signedIn = false;
    mocks.lastSignInBody = null;
    mocks.lastRecoveryBody = null;
    mocks.karacterFetch.mockReset();
    mocks.karacterFetch.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      if (path === "/api/auth/session") {
        return jsonResponse({ authenticated: mocks.signedIn, isAdmin: false });
      }
      if (path === "/api/auth/sign-in") {
        mocks.lastSignInBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        mocks.signedIn = true;
        return jsonResponse({ authenticated: true });
      }
      if (path === "/api/auth/recovery") {
        mocks.lastRecoveryBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return jsonResponse({ sent: true });
      }
      return jsonResponse({ authenticated: false });
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("requires a fresh CAPTCHA token for password sign-in and clears it when the email changes", async () => {
    renderAuthPage();
    const form = getAuthForm();

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "person@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "password123" } });

    const submit = within(form).getByRole("button", { name: "Sign in" });
    expect(submit).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Load CAPTCHA" }));
    fireEvent.click(screen.getByRole("button", { name: "Verify CAPTCHA" }));
    expect(submit).toBeEnabled();

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "other@example.com" },
    });
    expect(submit).toBeDisabled();
    expect(mocks.lastSignInBody).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Load CAPTCHA" }));
    fireEvent.click(screen.getByRole("button", { name: "Verify CAPTCHA" }));
    fireEvent.click(submit);

    await waitFor(() => {
      expect(mocks.lastSignInBody).toEqual({
        email: "other@example.com",
        password: "password123",
        captchaToken: "verified-captcha-token",
      });
    });
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/chat", replace: true });
    expect(submit).toBeDisabled();
  });

  it("toggles password visibility and shows password strength on sign-up", async () => {
    renderAuthPage();
    const createAccountButton = screen.getAllByRole("button", { name: "Create account" }).at(0);
    if (!createAccountButton) throw new Error("The create-account mode button was not found.");
    fireEvent.click(createAccountButton);
    const password = screen.getByLabelText("Password") as HTMLInputElement;
    expect(password.type).toBe("password");
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(password.type).toBe("text");
    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(password.type).toBe("password");
    fireEvent.change(password, { target: { value: "StrongPass123!" } });
    expect(screen.getByText("Strong")).toBeInTheDocument();
    expect(screen.getByRole("meter", { name: "Password strength" })).toHaveAttribute("aria-valuenow", "5");
    expect(screen.getByText("Symbol")).toBeInTheDocument();
  });

  it("renders policy links and branded OAuth marks", () => {
    renderAuthPage();
    expect(screen.getByRole("link", { name: "Terms of Service" })).toHaveAttribute("href", "/resources.html?topic=terms-of-service");
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/resources.html?topic=privacy-policy");
    expect(document.querySelector(".provider-google-mark")).toBeInTheDocument();
    expect(document.querySelector(".provider-github-mark")).toBeInTheDocument();
  });

  it("sends a CAPTCHA token with password reset requests", async () => {
    renderAuthPage();
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "person@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));
    fireEvent.click(screen.getByRole("button", { name: "Load CAPTCHA" }));
    fireEvent.click(screen.getByRole("button", { name: "Verify CAPTCHA" }));
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));

    await waitFor(() => {
      expect(mocks.lastRecoveryBody).toEqual({
        email: "person@example.com",
        captchaToken: "verified-captcha-token",
      });
    });
    expect(
      screen.getByText("If an account exists for that email, a password reset link is on its way."),
    ).toHaveAttribute("role", "status");
  });
});
