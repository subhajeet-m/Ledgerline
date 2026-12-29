-- Creates the Demo Shop, the built-in account new visitors can send demo money to. Safe to run more than once.
--   npx prisma db execute --file prisma/seed-demo-shop.sql
-- The email and name must match lib/demoShop.ts.
DO $$
DECLARE
    shop "User"%ROWTYPE;
BEGIN
    INSERT INTO "User" ("email", "name") VALUES ('demo-shop@ledgerline.example', 'Demo Shop')
    ON CONFLICT ("email") DO NOTHING;

    SELECT * INTO STRICT shop FROM "User" WHERE "email" = 'demo-shop@ledgerline.example';

    -- Signup doesn't check that people own their email, so someone could have taken this one first
    IF shop."password" IS NOT NULL OR shop."googleId" IS NOT NULL THEN
        RAISE EXCEPTION 'demo-shop@ledgerline.example belongs to an account that can sign in. Nothing was changed.';
    END IF;

    INSERT INTO "Wallet" ("userId", "balance", "updatedAt") VALUES (shop."id", 0, now())
    ON CONFLICT ("userId") DO NOTHING;
END $$;
