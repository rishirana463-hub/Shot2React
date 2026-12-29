import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { User, Usage } from "@shot2react/shared";
import { api, HttpError, sessionExpired } from "./lib";
import { showcaseOnly } from "./showcase";
type PendingDrop = { owner: string; files: File[] };
type Account = { user: User; usage: Usage };
type Context = {
  pendingDrop: MutableRefObject<PendingDrop | null>;
  user?: User;
  usage?: Usage;
  loading: boolean;
  error?: Error | null;
  config?: {
    provider: string;
    hasApiKey?: boolean;
    googleEnabled: boolean;
    uploadBudget?: number;
    highFidelity?: boolean;
    dailyLimit: number;
  };
  refresh: () => Promise<void>;
  endSession: () => void;
  notify: (message: string) => void;
};
const AppContext = createContext<Context>(null!);
export function AppProvider({ children }: { children: ReactNode }) {
  // Keep private files out of history.state and release them on route handoff.
  const pendingDrop = useRef<PendingDrop | null>(null);
  const client = useQueryClient();
  const [toast, setToast] = useState("");
  const channel = useRef<BroadcastChannel | null>(null);
  const clearPrivate = useCallback(() => {
    pendingDrop.current = null;
    setToast("");
    client.removeQueries({ queryKey: ["project"] });
    client.removeQueries({ queryKey: ["projects"] });
  }, [client]);
  const forgetAccount = useCallback(() => {
    void client.cancelQueries({ queryKey: ["me"] });
    clearPrivate();
    client.setQueryData(["me"], null);
  }, [clearPrivate, client]);
  useEffect(() => {
    window.addEventListener(sessionExpired, forgetAccount);
    if ("BroadcastChannel" in window) {
      channel.current = new BroadcastChannel("shot2react:auth");
      channel.current.onmessage = () => {
        clearPrivate();
        void client.resetQueries({ queryKey: ["me"] });
      };
    }
    return () => {
      window.removeEventListener(sessionExpired, forgetAccount);
      channel.current?.close();
      channel.current = null;
    };
  }, [clearPrivate, client, forgetAccount]);
  const me = useQuery<Account | null>({
    enabled: !showcaseOnly,
    queryKey: ["me"],
    queryFn: async ({ signal }) => {
      const current = await api<Account>("/me", { signal }).catch((error) => {
        if (error instanceof HttpError && error.status === 401) return null;
        throw error;
      });
      signal.throwIfAborted();
      const previous = client.getQueryData<Account | null>(["me"]);
      if (previous?.user.id !== current?.user.id) {
        clearPrivate();
        if (previous !== undefined) channel.current?.postMessage("changed");
      }
      return current;
    },
    retry: false,
    refetchInterval: (query) => (query.state.data ? 15_000 : false),
    refetchOnWindowFocus: "always",
  });
  useEffect(() => {
    if (!me.data) return;
    const delay = Math.max(
      250,
      new Date(me.data.usage.resetsAt).getTime() - Date.now() + 100,
    );
    const timer = setTimeout(() => {
      void client.invalidateQueries({ queryKey: ["me"] });
    }, delay);
    return () => clearTimeout(timer);
  }, [me.data?.usage.resetsAt, client]);
  const conf = useQuery({
    enabled: !showcaseOnly,
    queryKey: ["config"],
    queryFn: () => api<NonNullable<Context["config"]>>("/config"),
  });
  const notify = (message: string) => {
    setToast(message);
    setTimeout(
      () => setToast((current) => (current === message ? "" : current)),
      4200,
    );
  };
  return (
    <AppContext.Provider
      key={me.data?.user.id ?? "guest"}
      value={{
        pendingDrop,
        user: me.data?.user,
        usage: me.data?.usage,
        loading: me.isLoading,
        error: me.error,
        endSession: () => {
          forgetAccount();
          channel.current?.postMessage("changed");
        },
        config: conf.data,
        refresh: async () => {
          await client.invalidateQueries({ queryKey: ["me"] });
          await client.invalidateQueries({ queryKey: ["projects"] });
        },
        notify,
      }}
    >
      {children}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </AppContext.Provider>
  );
}
export const useApp = () => useContext(AppContext);
