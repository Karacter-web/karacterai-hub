import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  rpc: vi.fn(),
  auth: {
    onAuthStateChange: vi.fn(),
    getUser: vi.fn(),
    signUp: vi.fn(),
    signInWithPassword: vi.fn(),
    resetPasswordForEmail: vi.fn(),
    updateUser: vi.fn(),
    signInWithOAuth: vi.fn(),
  },
}));

vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: mocks.auth, rpc: mocks.rpc } }));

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
      <button type="button" onClick={onReady}>
        Load CAPTCHA
      </button>
      <button type="button" onClick={() => onVerify("verified-captcha-token")}>
        Verify CAPTCHA
      </button>
      <button type="button" onClick={onExpire}>
        Expire CAPTCHA
      </button>
    </div>
  ),
}));

import { AuthPage } from "@/routes/auth";

function getAuthForm() {
  return screen.getByLabelText("Email").closest("form") as HTMLFormElement;
}

describe("authentication CAPTCHA flows", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_HCAPTCHA_SITE_KEY", "public-site-key");
    mocks.navigate.mockResolvedValue(undefined);
    mocks.rpc.mockResolvedValue({ data: false, error: null });
    mocks.auth.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
    mocks.auth.getUser.mockResolvedValue({ data: { user: null }, error: null });
    mocks.auth.signInWithPassword.mockResolvedValue({ error: null });
    mocks.auth.resetPasswordForEmail.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("requires a fresh CAPTCHA token for password sign-in and clears it when the email changes", async () => {
    render(<AuthPage />);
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
    expect(mocks.auth.signInWithPassword).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Load CAPTCHA" }));
    fireEvent.click(screen.getByRole("button", { name: "Verify CAPTCHA" }));
    fireEvent.click(submit);

    await waitFor(() => {
      expect(mocks.auth.signInWithPassword).toHaveBeenCalledWith({
        email: "other@example.com",
        password: "password123",
        options: { captchaToken: "verified-captcha-token" },
      });
    });
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/chat", replace: true });
    expect(submit).toBeDisabled();
  });

  it("toggles password visibility and shows password strength on sign-up", async () => {
    render(<AuthPage />);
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
    render(<AuthPage />);
    expect(screen.getByRole("link", { name: "Terms of Service" })).toHaveAttribute("href", "/resources.html?topic=terms-of-service");
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/resources.html?topic=privacy-policy");
    expect(document.querySelector(".provider-google-mark")).toBeInTheDocument();
    expect(document.querySelector(".provider-github-mark")).toBeInTheDocument();
  });
  it("sends a CAPTCHA token with password reset requests", async () => {
    render(<AuthPage />);
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "person@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));
    fireEvent.click(screen.getByRole("button", { name: "Load CAPTCHA" }));
    fireEvent.click(screen.getByRole("button", { name: "Verify CAPTCHA" }));
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));

    await waitFor(() => {
      expect(mocks.auth.resetPasswordForEmail).toHaveBeenCalledWith(
        "person@example.com",
        expect.objectContaining({ captchaToken: "verified-captcha-token" }),
      );
    });
    expect(
      screen.getByText("If an account exists for that email, a password reset link is on its way."),
    ).toHaveAttribute("role", "status");
  });
});
