// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { Checklist } from "@/components/finale/Checklist";
import { setFinalClassMark } from "@/components/finale/actions";

vi.mock("@/components/finale/actions", () => ({ setFinalClassMark: vi.fn() }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

it("keeps the last channel and exports the note when a save is in flight", async () => {
  let finish!: () => void;
  vi.mocked(setFinalClassMark).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValue(undefined);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const exported = vi.fn((_blob: Blob) => "blob:test");
  vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL: exported, revokeObjectURL: () => {} }));
  const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  try {
    await act(() => root.render(createElement(Checklist, {
      rows: [{ id: "s", name: "Test Student", team: "Team", values: {} }], kinds: ["asked", "answered"],
    })));
    const input = container.querySelector<HTMLInputElement>(".final-note")!;
    input.focus();
    await act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Who owns the handoff?");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(() => input.blur());
    const zoom = container.querySelectorAll<HTMLButtonElement>(".final-channels button")[1];
    await act(() => zoom.click());
    const csv = [...container.querySelectorAll("button")].find(button => button.textContent === "Download CSV")!;
    await act(() => csv.click());
    expect(setFinalClassMark).toHaveBeenCalledTimes(1);
    expect(download).not.toHaveBeenCalled();
    await act(async () => { finish(); });
    expect(setFinalClassMark).toHaveBeenLastCalledWith("s", "asked", true, { channel: "zoom", note: "Who owns the handoff?" });
    expect(container.querySelector(".final-summary-stats strong")?.textContent).toBe("1 / 1");
    expect(download).toHaveBeenCalledOnce();
    const file = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsText(vi.mocked(exported).mock.calls[0][0]);
    });
    expect(file).toContain('"Yes","zoom","Who owns the handoff?"');
  } finally {
    await act(() => root.unmount());
    container.remove();
    download.mockRestore();
    vi.unstubAllGlobals();
  }
});
