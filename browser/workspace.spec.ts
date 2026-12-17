import { test, expect } from "@playwright/test";
test("import, inspect and correct a synthetic construct",async({page})=>{
  await page.goto("/");
  await page.getByRole("button",{name:"Evidence",exact:true}).click();
  await page.getByPlaceholder("Human statement or conversation JSON").fill("I prefer small technical experiments before committing.");
  await page.getByRole("button",{name:"Store and process"}).click();
  await expect(page.getByRole("status")).toContainText("applied");
  await page.getByRole("button",{name:"Psych Map",exact:true}).click();
  await page.getByRole("button",{name:/I prefer small technical experiments/}).first().click();
  await expect(page.locator("blockquote").first()).toContainText("small technical experiments");
  await page.getByLabel("Revised description").fill("Prefers small technical experiments.");
  await page.getByRole("button",{name:"Confirm",exact:true}).click();
  await expect(page.getByRole("status")).toContainText("Revision recorded");
});
