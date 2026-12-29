import { DEMO_SHOP_EMAIL } from "@/lib/demoShop";
import { prisma } from "@/lib/prisma";
import test, { expect, Page } from "@playwright/test";

const PASSWORD = "Passw0rd!";

// A browser far from India, where the server's dates and the browser's dates would differ if either used its own zone
test.use({ timezoneId: "America/Los_Angeles" });

// Each test removes the accounts it made, so the shared dev database doesn't fill up
let emails: string[] = [];

test.afterEach(async () => {
    const wallet = { user: { email: { in: emails } } };
    await prisma.transaction.deleteMany({ where: { OR: [{ senderWallet: wallet }, { receiverWallet: wallet }] } });
    await prisma.refreshToken.deleteMany({ where: wallet });
    await prisma.wallet.deleteMany({ where: wallet });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    emails = [];
});

async function signUp(page: Page, name: string) {
    const email = `e2e-${crypto.randomUUID()}@example.com`;
    emails.push(email);

    await page.goto("/signup");
    await page.getByLabel("Name").fill(name);
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByLabel("Confirm Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign Up" }).click();
    // The first signup also waits for the dev server to compile its route
    await expect(page).toHaveURL("/dashboard", { timeout: 45_000 });
    return email;
}

async function signOut(page: Page) {
    await page.getByRole("button", { name: "Sign Out" }).click();
    await page.getByRole("alertdialog", { name: "Sign out?" }).getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL("/signin");
}

test("signup lands on the dashboard with the demo money", async ({ page }) => {
    test.setTimeout(90_000);
    await signUp(page, "E2E Test User");
    await expect(page.getByText("₹10,000.00")).toBeVisible();
});

test("a new visitor can send demo money to the Demo Shop", async ({ page }) => {
    test.setTimeout(120_000);
    await signUp(page, "E2E Visitor");

    await page.goto("/transfer");
    await page.getByRole("button", { name: "Use Demo Shop" }).click();
    await expect(page.getByLabel("Recipient Email")).toHaveValue(DEMO_SHOP_EMAIL);
    await expect(page.getByLabel("Amount (₹)")).toBeFocused();

    await page.keyboard.type("250");
    await page.keyboard.press("Enter");
    await page.getByRole("alertdialog", { name: "Confirm transfer" }).getByRole("button", { name: "Confirm" }).click();
    await expect(page).toHaveURL("/dashboard", { timeout: 45_000 });
    await expect(page.getByText("₹9,750.00")).toBeVisible();
    await expect(page.getByText("Demo Shop")).toBeVisible();
});

test("full flow: two signups, a transfer sent with the keyboard, and it showing up everywhere", async ({ page }) => {
    // Many first visits to a page, each of which the dev server has to compile
    test.setTimeout(120_000);
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    const recipientEmail = await signUp(page, "E2E Recipient");
    await signOut(page);
    const senderEmail = await signUp(page, "E2E Sender");
    await signOut(page);

    await page.getByLabel("Email").fill(senderEmail);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL("/dashboard", { timeout: 45_000 });

    await page.goto("/transfer");
    await page.getByLabel("Recipient Email").fill(recipientEmail);
    await page.getByLabel("Amount (₹)").fill("100");
    await page.getByRole("button", { name: "Review transfer" }).click();

    // Focus must stay in the box while it's open, however often Tab is pressed
    const dialog = page.getByRole("alertdialog", { name: "Confirm transfer" });
    await expect(dialog).toContainText(recipientEmail);
    for (let i = 0; i < 5; i++) {
        await page.keyboard.press("Tab");
        await expect(dialog.locator(":focus")).toHaveCount(1);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("button", { name: "Review transfer" })).toBeFocused();

    await page.keyboard.press("Enter");
    await dialog.getByRole("button", { name: "Confirm" }).press("Enter");
    await expect(page).toHaveURL("/dashboard", { timeout: 45_000 });
    await expect(page.getByText("₹9,900.00")).toBeVisible();

    await page.goto("/transactions");
    const row = page.getByRole("button", { name: /Sent to E2E Recipient/ });
    await row.press("Enter");
    await expect(page.getByRole("dialog", { name: "Transaction details" })).toContainText("₹100.00");
    await page.keyboard.press("Escape");
    await expect(row).toBeFocused();

    expect(pageErrors).toEqual([]);
});

test.describe("when the reply to a transfer is lost", () => {
    async function sendWithLostReply(page: Page) {
        const recipientEmail = `e2e-${crypto.randomUUID()}@example.com`;
        emails.push(recipientEmail);
        await prisma.user.create({ data: { email: recipientEmail, name: "E2E Recipient", wallet: { create: { balance: 0 } } } });
        await signUp(page, "E2E Sender");

        // The server handles the first request, but its answer never reaches the page
        await page.route("**/api/wallet/transfer", async (route) => {
            expect((await route.fetch()).status()).toBe(200);
            await route.abort();
        }, { times: 1 });

        await page.goto("/transfer");
        await page.getByLabel("Recipient Email").fill(recipientEmail);
        await page.getByLabel("Amount (₹)").fill("100");
        await confirm(page);
        // Includes the whole transfer, on a dev server that may still be compiling the route
        await expect(page.getByText("We couldn't confirm this transfer.")).toBeVisible({ timeout: 45_000 });
    }

    async function confirm(page: Page) {
        await page.getByRole("button", { name: "Review transfer" }).click();
        await page.getByRole("alertdialog", { name: "Confirm transfer" }).getByRole("button", { name: "Confirm" }).click();
    }

    test("sending it again doesn't pay twice", async ({ page }) => {
        test.setTimeout(120_000);
        await sendWithLostReply(page);

        await confirm(page);
    await expect(page).toHaveURL("/dashboard", { timeout: 45_000 });
        await expect(page.getByText("₹9,900.00")).toBeVisible();
    });

    test("a changed amount is held back once, with an explanation", async ({ page }) => {
        test.setTimeout(120_000);
        await sendWithLostReply(page);

        await page.getByLabel("Amount (₹)").fill("200");
        await confirm(page);
        await expect(page.getByText("This one wasn't sent.")).toBeVisible();

        await confirm(page);
    await expect(page).toHaveURL("/dashboard", { timeout: 45_000 });
        await expect(page.getByText("₹9,700.00")).toBeVisible();
    });
});

test("the chat answers, and its transfer moves no money until it is approved", async ({ page }) => {
    test.setTimeout(180_000);
    await signUp(page, "E2E Chat User");
    const slow = { timeout: 45_000 };

    await page.getByRole("button", { name: "Ask" }).click();
    const panel = page.getByRole("dialog", { name: "Ask Ledgerline" });
    // Everything from here to the approval works by keyboard alone
    await expect(panel.getByLabel("Your question")).toBeFocused();
    await page.keyboard.type("What's my balance?");
    await page.keyboard.press("Enter");
    await expect(panel.getByText("Current balance: ₹10,000.00")).toBeVisible(slow);

    await page.keyboard.type("Send ₹200 to Demo Shop");
    await page.keyboard.press("Enter");
    await expect(panel.getByText("No money has moved. This request expires")).toBeVisible(slow);

    // Closing gives the focus back, and the conversation is still there when it opens again
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(page.getByRole("button", { name: "Ask" })).toBeFocused();
    await expect(page.getByText("₹10,000.00")).toBeVisible();
    await page.keyboard.press("Enter");
    await panel.getByRole("link", { name: "Review and approve" }).focus();
    await page.keyboard.press("Enter");

    await expect(page).toHaveURL("/transfer/pending", slow);
    await expect(panel).toBeHidden();
    await expect(page.getByText("Requested by the Ledgerline chat")).toBeVisible(slow);
    await page.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByText("Sent ₹200.00 to Demo Shop")).toBeVisible(slow);

    // The card in the chat now says what happened and can't be used again
    await page.getByRole("button", { name: "Ask" }).click();
    await expect(panel.getByText("Approved. The money was sent.")).toBeVisible(slow);
    await expect(panel.getByRole("link", { name: "Review and approve" })).toBeHidden();

    await panel.getByLabel("Your question").fill("What's my balance?");
    await page.keyboard.press("Enter");
    await expect(panel.getByText("Current balance: ₹9,800.00")).toBeVisible(slow);
});

test("a chat question that fails goes back into the box with a message", async ({ page }) => {
    test.setTimeout(90_000);
    await signUp(page, "E2E Chat Error");
    await page.route("**/api/chat", (route) => route.abort());

    await page.getByRole("button", { name: "Ask" }).click();
    const panel = page.getByRole("dialog", { name: "Ask Ledgerline" });
    await panel.getByRole("button", { name: "What's my balance?" }).click();
    await expect(panel.getByRole("alert")).toContainText("Couldn't get an answer");
    await expect(panel.getByLabel("Your question")).toHaveValue("What's my balance?");
});
