import {
  lazy,
  memo,
  Suspense,
  useEffect,
  useState,
  type ComponentProps,
} from "react";
import { Loading } from "./components";

const Sandbox = lazy(() => import("./preview"));
type PreviewProps = Omit<ComponentProps<typeof Sandbox>, "code"> & {
  code: string | null;
};

// Each version or share has its own key. Drop the old iframe immediately and
// wait for a stable selection before loading Sandpack or sending it source.
export const PreviewPane = memo(function PreviewPane({
  code,
  ...props
}: PreviewProps) {
  const [ready, setReady] = useState<string | null>(null);
  useEffect(() => {
    if (!code) {
      setReady(null);
      return;
    }
    const timer = window.setTimeout(() => setReady(code), 180);
    return () => window.clearTimeout(timer);
  }, [code]);
  if (!code)
    return (
      <p role="status">
        This version failed the current preview checks. You can still review its
        source in Code.
      </p>
    );
  if (code !== ready) return <Loading />;
  return (
    <Suspense fallback={<Loading />}>
      <Sandbox code={code} {...props} />
    </Suspense>
  );
});
