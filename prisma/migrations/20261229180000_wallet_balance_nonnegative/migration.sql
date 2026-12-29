-- The app already refuses to overspend. This makes the database refuse too, whatever code runs.
-- If a wallet is already below zero, this fails and changes nothing.
ALTER TABLE "Wallet" ADD CONSTRAINT "Wallet_balance_nonnegative" CHECK ("balance" >= 0);
