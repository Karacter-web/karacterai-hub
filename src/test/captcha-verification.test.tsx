import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CaptchaVerification } from "@/components/karacter/captcha-verification";

vi.mock("@hcaptcha/react-hcaptcha", () => ({
  default: ({
    sitekey,
    onReady,
    onVerify,
    onExpire,
    onError,
  }: {
    sitekey: string;
    onReady: () => void;
    onVerify: (token: string) => void;
    onExpire: () => void;
    onError: (message: string) => void;
  }) => (
    <div data-testid="hcaptcha" data-sitekey={sitekey}>
      <button type="button" onClick={onReady}>
        Load widget
      </button>
      <button type="button" onClick={() => onVerify("verified-token")}>
        Verify widget
      </button>
      <button type="button" onClick={onExpire}>
        Expire widget
      </button>
      <button type="button" onClick={() => onError("script-error")}>
        Fail widget
      </button>
    </div>
  ),
}));

describe("CAPTCHA verification", () => {
  it("shows loading state, passes through successful verification, and clears expired tokens", () => {
    const onTokenChange = vi.fn();
    render(
      <CaptchaVerification
        siteKey="public-site-key"
        onTokenChange={onTokenChange}
        onRetry={vi.fn()}
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Loading security check");
    expect(screen.getByTestId("hcaptcha")).toHaveAttribute("data-sitekey", "public-site-key");

    fireEvent.click(screen.getByRole("button", { name: "Load widget" }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Verify widget" }));
    expect(onTokenChange).toHaveBeenLastCalledWith("verified-token");

    fireEvent.click(screen.getByRole("button", { name: "Expire widget" }));
    expect(onTokenChange).toHaveBeenLastCalledWith(null);
    expect(screen.getByRole("alert")).toHaveTextContent("Your verification expired");
  });

  it("shows a usable error and lets the user retry a failed widget", () => {
    const onRetry = vi.fn();
    const onTokenChange = vi.fn();
    render(
      <CaptchaVerification
        siteKey="public-site-key"
        onTokenChange={onTokenChange}
        onRetry={onRetry}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Fail widget" }));

    expect(onTokenChange).toHaveBeenLastCalledWith(null);
    expect(screen.getByRole("alert")).toHaveTextContent("could not load");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reload security check" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("fails closed when the public sitekey is missing", () => {
    const onTokenChange = vi.fn();
    render(<CaptchaVerification siteKey="" onTokenChange={onTokenChange} onRetry={vi.fn()} />);

    expect(screen.getByRole("alert")).toHaveTextContent("CAPTCHA is not configured");
    expect(screen.queryByTestId("hcaptcha")).not.toBeInTheDocument();
    expect(onTokenChange).not.toHaveBeenCalled();
  });
});
