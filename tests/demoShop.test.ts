import { readFileSync } from "node:fs";
import { Decimal } from "@prisma/client/runtime/client";
import { beforeAll, expect, it, vi } from "vitest";
import { DEMO_SHOP_EMAIL, getDemoShop } from "@/lib/demoShop";
import { prisma } from "@/lib/prisma";
import { executeTransfer } from "@/lib/wallet";

// These tests use the real dev database. The shop stays there afterwards, as the app needs it.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const seed = readFileSync("prisma/seed-demo-shop.sql", "utf8");
const findShop = () => prisma.user.findUniqueOrThrow({ where: { email: DEMO_SHOP_EMAIL }, include: { wallet: true } });

beforeAll(async () => { await prisma.$executeRawUnsafe(seed); });

it("changes nothing when the seed runs again", async () => {
    const before = await findShop();
    await prisma.$executeRawUnsafe(seed);
    const after = await findShop();

    expect(after.id).toBe(before.id);
    expect(after.wallet?.id).toBe(before.wallet?.id);
});

it("has no way to sign in", async () => {
    expect(await findShop()).toMatchObject({ password: null, googleId: null });
});

it("is offered to visitors, without anything private", async () => {
    expect(await getDemoShop()).toEqual({ name: "Demo Shop", email: DEMO_SHOP_EMAIL });
});

it("is neither offered nor seeded over when someone took its email first", async () => {
    const shop = await findShop();
    // The seed's error undoes the whole transaction, so the real shop never has a password
    await expect(prisma.$transaction(async (tx) => {
        await tx.user.update({ where: { id: shop.id }, data: { password: "taken" } });
        await tx.$executeRawUnsafe(seed);
    }, { maxWait: 10_000, timeout: 20_000 })).rejects.toThrow("can sign in");

    expect((await findShop()).password).toBeNull();
});

it("can receive money", async () => {
    const shop = await findShop();
    const visitor = await prisma.user.create({
        data: { email: `${crypto.randomUUID()}@example.com`, name: "Visitor", wallet: { create: { balance: 100 } } },
        include: { wallet: true },
    });
    try {
        const { balance, transactionId } = await executeTransfer(visitor.wallet!.id, shop.wallet!.id, new Decimal(40), crypto.randomUUID());
        expect(balance.toNumber()).toBe(60);

        await prisma.$transaction([
            prisma.transaction.delete({ where: { id: transactionId } }),
            prisma.wallet.update({ where: { id: shop.wallet!.id }, data: { balance: { decrement: 40 } } }),
        ]);
    } finally {
        await prisma.wallet.delete({ where: { userId: visitor.id } });
        await prisma.user.delete({ where: { id: visitor.id } });
    }
});
