import { expect, test } from "@playwright/test";
import { signIn, testEmail } from "./helpers";

test("the lab walkthrough link still works after choosing another slide", async ({ page }) => {
  await signIn(page, testEmail("final-slides"));
  await page.getByRole("link", { name: "Final class slides" }).click();
  const jump = page.getByRole("link", { name: "Jump to the lab walkthrough" });
  const slideNumber = page.getByRole("combobox", { name: "Slide number" });
  await jump.click();
  await expect(slideNumber).toHaveValue("11");
  await slideNumber.selectOption("15");
  await expect(page.getByText("How often did two AI checkers flag the same work?", { exact: true })).toBeVisible();
  await jump.click();
  await expect(slideNumber).toHaveValue("11");
  await expect(page.getByText("A1 · Would you link these two charts?", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/slides\?slide=11$/);
});
