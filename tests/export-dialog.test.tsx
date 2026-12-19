// @vitest-environment jsdom
import { expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import ExportDialog from "../apps/web/src/ExportDialog";

// JSDOM has no native dialog activation.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
};

it("offers the selected starter to StackBlitz without including private version metadata", () => {
  const version = {
    id: "private-id",
    version_no: 2,
    base_version_no: 1,
    instruction: "private instruction",
    options: { typescript: true, responsive: true },
    code: "export default function App() { return <main>Hello!</main> }",
    created_at: "",
    status: "succeeded",
    analysis: { colors: ["private-color"], fonts: [] },
  };
  const view = render(
    <ExportDialog version={version} title="Design" onClose={() => {}} />,
  );
  const form = screen
    .getByRole("button", { name: /open in stackblitz/i })
    .closest("form")!;
  expect(form.method).toBe("post");
  expect(new URL(form.action).origin + new URL(form.action).pathname).toBe(
    "https://stackblitz.com/run",
  );
  expect(form.getAttribute("rel")).toContain("noreferrer");
  expect(form.target).toBe("_blank");
  expect(new FormData(form).has("project[files][src/main.tsx]")).toBe(true);
  fireEvent.click(screen.getByRole("radio", { name: /next\.js/i }));
  const payload = new FormData(form);
  expect(payload.get("project[files][src/App.tsx]")).toBe(version.code);
  expect(payload.has("project[files][src/main.tsx]")).toBe(false);
  expect(payload.has("project[files][src/pages/index.tsx]")).toBe(true);
  expect(payload.get("project[template]")).toBe("node");
  expect([...payload.values()].join(" ")).not.toContain("private-");
  expect([...payload.values()].join(" ")).not.toContain(version.instruction);
  view.unmount();
});
