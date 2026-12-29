import { test, expect } from "@playwright/test";

test("a visitor sees the landing page and can get to sign-up", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Keep the final say");

    await page.getByRole("link", { name: "Sign up", exact: true }).click();
    await expect(page).toHaveURL("/signup");
});

test("a visitor who isn't signed in is sent to sign-in", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL("/signin");
});
