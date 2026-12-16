import { useState, type FormEvent } from "react";
import { Lock } from "lucide-react";
import { api } from "../lib/api";
import type { Appearance } from "../hooks/useTheme";
import { AppearanceMenu } from "./AppearanceMenu";
import { useI18n } from "../lib/i18n";

interface LoginPageProps {
  onSuccess: () => void;
  appearance: Appearance;
}

export function LoginPage({ onSuccess, appearance }: LoginPageProps) {
  const { t } = useI18n();
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await api.login(token);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Login failed"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative h-screen flex items-center justify-center bg-surface-0">
      <div className="absolute right-3 top-3">
        <AppearanceMenu appearance={appearance} />
      </div>
      <div className="w-80">
        <div className="flex flex-col items-center mb-6">
          <div className="h-10 w-10 rounded-lg bg-accent/10 flex items-center justify-center mb-3">
            <Lock className="h-5 w-5 text-accent" />
          </div>
          <h1 className="text-lg font-semibold text-ink">
            CloakBrowser Manager
          </h1>
          <p className="text-xs text-ink-muted mt-1">{t("Enter your access token")}</p>
        </div>
        <form onSubmit={handleSubmit}>
          <input
            type="password"
            className="input mb-3"
            placeholder={t("Access token")}
            value={token}
            onChange={(e) => setToken(e.target.value)}
            autoFocus
          />
          {error && <p className="text-err text-xs mb-3">{error}</p>}
          <button
            type="submit"
            disabled={loading || !token}
            className="btn-primary w-full disabled:opacity-50"
          >
            {t(loading ? "Authenticating..." : "Unlock")}
          </button>
        </form>
      </div>
    </div>
  );
}
