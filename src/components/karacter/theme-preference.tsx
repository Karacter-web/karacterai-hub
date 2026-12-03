import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Moon, Sun } from "lucide-react";

import { Button } from "@/components/ui/button";

const THEME_STORAGE_KEY = "karacter-theme";

type ThemeContextValue = {
  isDark: boolean;
  toggleTheme: () => void;
  storageError: string;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemePreferenceProvider({ children }: { children: ReactNode }) {
  const [isDark, setIsDark] = useState(false);
  const [storageError, setStorageError] = useState("");

  useEffect(() => {
    try {
      const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
      const dark = savedTheme === "dark";
      setIsDark(dark);
      document.documentElement.classList.toggle("dark", dark);
    } catch {
      document.documentElement.classList.remove("dark");
      setStorageError("Theme preference could not be loaded from this browser.");
    }
  }, []);

  const toggleTheme = useCallback(() => {
    const nextIsDark = !isDark;
    setIsDark(nextIsDark);
    document.documentElement.classList.toggle("dark", nextIsDark);
    setStorageError("");

    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextIsDark ? "dark" : "light");
    } catch {
      setStorageError("Theme changed for this session, but could not be saved in this browser.");
    }
  }, [isDark]);

  const value = useMemo(
    () => ({ isDark, toggleTheme, storageError }),
    [isDark, toggleTheme, storageError],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function ThemeToggle() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("ThemeToggle must be used within ThemePreferenceProvider.");

  const { isDark, toggleTheme, storageError } = context;
  return (
    <div className="theme-toggle">
      <Button
        type="button"
        variant="ghost"
        className="theme-toggle__button"
        aria-label={`Switch to ${isDark ? "light" : "dark"} mode`}
        aria-pressed={isDark}
        onClick={toggleTheme}
      >
        {isDark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
        <span>{isDark ? "Light mode" : "Dark mode"}</span>
      </Button>
      {storageError && (
        <span className="theme-toggle__error" role="status">
          {storageError}
        </span>
      )}
    </div>
  );
}
