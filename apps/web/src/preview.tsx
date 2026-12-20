import { instrumentPreview, inspectorModule } from "./workspace-inspector";
import { useEffect, useMemo, useRef } from "react";
import {
  SandpackLayout,
  SandpackProvider,
  SandpackPreview,
  useSandpack,
} from "@codesandbox/sandpack-react";

type PreviewError = {
  message: string;
  title?: string;
  path?: string;
  line?: number;
  column?: number;
};

export function formatPreviewError(error: PreviewError) {
  const title = error.title?.trim();
  const message = error.message.trim();
  const location = error.path
    ? `${error.path}${error.line ? `:${error.line}${error.column ? `:${error.column}` : ""}` : ""}`
    : "";
  return [title && !message.startsWith(title) ? title : "", message, location]
    .filter(Boolean)
    .join("\n")
    .slice(0, 4000);
}

export function PreviewErrorListener({
  onError,
}: {
  onError?: (error: string) => void;
}) {
  const { sandpack, listen } = useSandpack();
  const hasEventError = useRef(false);
  const report = useRef(onError);
  report.current = onError;

  useEffect(() => {
    let active = true;
    const unsubscribe = listen((message) => {
      if (!active) return;
      if (message.type === "start") {
        hasEventError.current = false;
        report.current?.("");
      } else if (message.type === "action" && message.action === "show-error") {
        // Sandpack routes both transpiler errors and uncaught runtime errors here.
        // Use its channel-aware listener rather than reading the cross-origin iframe.
        hasEventError.current = true;
        report.current?.(formatPreviewError(message));
      }
      // A compile-done event can follow a runtime error. It is not proof that
      // rendering succeeded; keep that error until the next preview run starts.
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [listen]);

  useEffect(() => {
    // Also pick up errors already present before this listener was mounted.
    if (sandpack.error && !hasEventError.current)
      report.current?.(formatPreviewError(sandpack.error));
  }, [sandpack.error]);
  return null;
}

export default function Preview({
  code,
  typescript = false,
  inspect,
  onError,
}: {
  code: string;
  typescript?: boolean;
  inspect?: "preview" | "split";
  onError?: (error: string) => void;
}) {
  const previewSource = useMemo(
    () =>
      inspect
        ? (inspect === "split" ? instrumentPreview(code) : code) +
          '\nimport "./shot-inspector.js";'
        : code,
    [inspect, code],
  );
  return (
    <SandpackProvider
      template={typescript ? "react-ts" : "react"}
      files={{
        [typescript ? "/App.tsx" : "/App.js"]: {
          code: previewSource,
          active: true,
        },
        ...(inspect
          ? {
              "/shot-inspector.js": {
                code: inspectorModule(inspect === "split"),
                hidden: true,
              },
            }
          : {}),
        "/styles.css": {
          code: "*{box-sizing:border-box}body{margin:0}button,a,input,textarea,select{font:inherit}",
          hidden: true,
        },
      }}
      customSetup={{ dependencies: { "lucide-react": "0.468.0" } }}
      options={{
        externalResources: ["https://cdn.tailwindcss.com"],
        recompileMode: "delayed",
        autorun: true,
      }}
    >
      <PreviewErrorListener onError={onError} />
      {/* Layout supplies Sandpack's lazy observer anchor. Without it StrictMode
          can start two clients and strand the first client's loading overlay. */}
      <SandpackLayout style={{ border: 0, borderRadius: 0 }}>
        <SandpackPreview
          showOpenInCodeSandbox={false}
          showOpenNewtab={false}
          showRefreshButton={false}
          showNavigator={false}
          style={{ height: "100%", minHeight: 580 }}
        />
      </SandpackLayout>
    </SandpackProvider>
  );
}
