// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { BallotForm } from "@/app/spring-poll/BallotForm";
import { submitVote } from "@/app/spring-poll/actions";
import { readBallot } from "@/lib/spring-poll";

vi.mock("@/app/spring-poll/actions", () => ({
  submitVote: vi.fn(async () => "Vote saved."),
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

it("saves preferred dates as available and allows a replacement vote with no dates", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(() => root.render(createElement(BallotForm, { saved: null })));
    const click = async (selector: string) => {
      const control = container.querySelector<HTMLInputElement>(selector)!;
      await act(async () => { control.click(); });
    };
    await click('input[name="preferred"]');
    expect(container.querySelector<HTMLInputElement>('input[name="available"]')!.checked).toBe(true);
    await click('button');
    expect(readBallot(vi.mocked(submitVote).mock.calls[0][1])).toEqual({
      available: ["2027-01-22"], preferred: ["2027-01-22"], none: false,
    });
    await click('input[name="none"]');
    await click('button');
    expect(readBallot(vi.mocked(submitVote).mock.calls[1][1])).toEqual({ available: [], preferred: [], none: true });
    expect(container.querySelector('[role="status"]')!.textContent).toContain("Vote saved");
  } finally { await act(() => root.unmount()); container.remove(); }
});
