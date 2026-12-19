import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { User, Usage } from "@shot2react/shared";
import { api, HttpError } from "./lib";
type PendingDrop = { owner: string; files: File[] };
type Context = {
  pendingDrop: MutableRefObject<PendingDrop | null>;
  user?: User;
  usage?: Usage;
  loading: boolean;
  error?: Error | null;
  config?: { provider: string; googleEnabled: boolean; dailyLimit: number };
  refresh: () => Promise<void>;
  notify: (message: string) => void;
};
const AppContext = createContext<Context>(null!);
export function AppProvider({ children }: { children: ReactNode }) {
  // Keep private files out of history.state and release them on route handoff.
  const pendingDrop = useRef<PendingDrop | null>(null);
  const client = useQueryClient();
  const [toast, setToast] = useState("");
  const me = useQuery<{ user: User; usage: Usage }>({
    queryKey: ["me"],
    queryFn: () => api("/me"),
    retry: false,
    refetchInterval: (query) => (query.state.data ? 15_000 : false),
    refetchOnWindowFocus: true,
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
      value={{
        pendingDrop,
        user: me.data?.user,
        usage: me.data?.usage,
        loading: me.isLoading,
        error:
          me.error instanceof HttpError && me.error.status === 401
            ? null
            : me.error,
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
