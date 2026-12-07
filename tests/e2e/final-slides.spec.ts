import { expect, test } from "@playwright/test";
import { signIn, testEmail } from "./helpers";

test("the lab walkthrough link still works after choosing another slide", async ({ page }) => {
  await signIn(page, testEmail("final-slides"));
  await page.getByRole("link", { name: "Final class slides" }).click();
  const jump = page.getByRole("link", { name: "Jump to the lab walkthrough" });
  const slideNumber = page.getByRole("combobox", { name: "Slide number" });
  await jump.click();
  await expect(slideNumber).toHaveValue("3");
  await slideNumber.selectOption("7");
  await expect(page.getByText("AI check across our 21 written labs", { exact: true })).toBeVisible();
  await jump.click();
  await expect(slideNumber).toHaveValue("3");
  await expect(page.getByText("Lab A1 · Don't guess on patient identity", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/slides\?slide=3$/);
});
