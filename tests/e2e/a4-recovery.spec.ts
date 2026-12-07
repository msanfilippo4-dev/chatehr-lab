import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { testEmail } from "./helpers";

test("recovers both owned browser copies without changing storage or loading the simulation", async ({ page }, info) => {
  const owner = testEmail("a4-inspect-" + info.project.name);
  const workspaceRequests: string[] = [];
  page.on("request", request => {
    if (/\/api\/course\/(bootstrap|sync|submit)\b/.test(new URL(request.url()).pathname)) workspaceRequests.push(request.url());
  });
  await page.goto("/a4-recovery");
  const form = page.getByTestId("test-auth");
  await form.getByLabel("Test email").fill(owner);
  await form.getByRole("button", { name: "Sign in as test account" }).click();
  await expect(page.getByText("No saved A4 work", { exact: false })).toBeVisible();
  expect(await page.evaluate(async () => (await indexedDB.databases()).some(db => db.name === "fordham-ehr-practice-v3"))).toBe(false);
  const readOrSeed = async ({ email, operation }: { email: string; operation: "seed" | "read" | "other" }) => {
    const db: IDBDatabase = await new Promise((resolve, reject) => {
      const request = indexedDB.open("fordham-ehr-practice-v3", 3);
      request.onupgradeneeded = () => request.result.createObjectStore("course-state");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction("course-state", operation === "read" ? "readonly" : "readwrite");
        const store = tx.objectStore("course-state");
        if (operation === "seed") store.put({ workspace: { meta: { owner: email },
          assignmentDrafts: { "FORDMS-A4": "Current analysis", "FORDMS-A2": "Unrelated assignment" } } }, email);
        if (operation !== "read") store.put({ meta: { owner: operation === "other" ? "other@fordham.edu" : email },
          assignmentDrafts: { "FORDMS-A4": "Earlier draft with the original analysis" },
          audit: [{ action: "Record go-live recommendation", detail: "Learner safeguards" }],
        }, "active");
        const active = store.get("active"), account = store.get(email);
        tx.oncomplete = () => resolve([active.result, account.result]);
        tx.onabort = () => reject(tx.error);
      });
    } finally { db.close(); }
  };
  const original = await page.evaluate(readOrSeed, { email: owner, operation: "seed" as const });
  const fallback = await page.evaluate(email => {
    const raw = JSON.stringify({ workspace: { meta: { owner: email }, assignmentDrafts: { "FORDMS-A4": "Fallback draft" } } });
    localStorage.setItem("fordms-browser-copy:" + email, raw);
    return raw;
  }, owner);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Account copy" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Fallback browser copy" })).toBeVisible();
  const earlier = page.getByRole("article").filter({ hasText: "Earlier browser copy" });
  const downloaded = page.waitForEvent("download");
  await earlier.getByRole("button", { name: "Download readable copy" }).click();
  const file = await (await downloaded).path();
  const report = await readFile(file!, "utf8");
  expect(report).toContain("Earlier draft with the original analysis");
  expect(report).toContain("Learner safeguards");
  expect(report).not.toContain("Unrelated assignment");
  expect(await page.evaluate(readOrSeed, { email: owner, operation: "read" as const })).toEqual(original);
  expect(await page.evaluate(email => localStorage.getItem("fordms-browser-copy:" + email), owner)).toBe(fallback);

  await page.evaluate(readOrSeed, { email: owner, operation: "other" as const });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Account copy" })).toBeVisible();
  await expect(earlier).toHaveCount(0);
  const differentOwner = await page.goto("/a4-recovery?learner=" + encodeURIComponent("other@fordham.edu"));
  expect(differentOwner?.status()).toBe(404);
  expect(workspaceRequests).toEqual([]);
});
