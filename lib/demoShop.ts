import { prisma } from "./prisma";

// Created by prisma/seed-demo-shop.sql. Addresses ending in .example can't exist, so nobody can own this one.
export const DEMO_SHOP_EMAIL = "demo-shop@ledgerline.example";

export type DemoShop = {name: string; email: string};

// Null where the seed hasn't been run, so the page never suggests an account that isn't there.
// An account that can sign in is somebody's own, not the shop.
export async function getDemoShop(): Promise<DemoShop | null>{
    return prisma.user.findFirst({
        where: {email: DEMO_SHOP_EMAIL, password: null, googleId: null, wallet: {isNot: null}},
        select: {name: true, email: true},
    });
}
