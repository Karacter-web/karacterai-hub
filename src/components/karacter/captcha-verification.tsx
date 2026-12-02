import HCaptcha from "@hcaptcha/react-hcaptcha";
import { useState } from "react";

import { Button } from "@/components/ui/button";

interface CaptchaVerificationProps {
  siteKey: string;
  onTokenChange: (token: string | null) => void;
  onRetry: () => void;
}

export function CaptchaVerification({ siteKey, onTokenChange, onRetry }: CaptchaVerificationProps) {
  const [isLoaded, setIsLoaded] = useState(false);
  const [error, setError] = useState("");

  if (!siteKey) {
    return (
      <p className="form-message form-message--error" role="alert">
        CAPTCHA is not configured. Please contact support before trying again.
      </p>
    );
  }

  return (
    <div className="auth-captcha" role="group" aria-label="Security verification">
      <p className="auth-captcha__label">Complete the security check to continue.</p>
      {!isLoaded && (
        <p className="auth-captcha__status" role="status" aria-live="polite">
          Loading security check…
        </p>
      )}
      <HCaptcha
        sitekey={siteKey}
        tabIndex={0}
        onReady={() => {
          setIsLoaded(true);
          setError("");
        }}
        onVerify={(token) => {
          setError("");
          onTokenChange(token || null);
        }}
        onExpire={() => {
          onTokenChange(null);
          setError("Your verification expired. Complete the security check again.");
        }}
        onError={() => {
          onTokenChange(null);
          setIsLoaded(true);
          setError("The security check could not load. Check your connection and try again.");
        }}
      />
      {error && (
        <div className="auth-captcha__error" role="alert">
          <p className="form-message form-message--error">{error}</p>
          <Button type="button" size="sm" variant="outline" onClick={onRetry}>
            Reload security check
          </Button>
        </div>
      )}
    </div>
  );
}
