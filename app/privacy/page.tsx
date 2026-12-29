import LegalPage from "@/components/LegalPage";

export const metadata = {
    title: "Privacy Policy — Ledgerline",
    description: "What Ledgerline, a portfolio demonstration project, actually collects and why.",
};

export default function PrivacyPage(){
    return (
        <LegalPage title="Privacy Policy">
            <p>
                Ledgerline is a personal portfolio and demonstration project. This page describes
                exactly what data the application collects and how it is used — nothing more.
            </p>

            <h2 className="text-lg font-semibold text-foreground">What we collect</h2>
            <p>
                At signup: your name, email address, and password. Your password is hashed
                with bcrypt before it is stored — the plaintext password is never saved or
                logged. When you use the transfer feature, we store the sender and receiver
                wallet IDs, the transfer amount, and a timestamp, as a permanent transaction
                record. No other personal information is collected.
            </p>

            <h2 className="text-lg font-semibold text-foreground">Cookies</h2>
            <p>
                Ledgerline sets exactly two cookies, both strictly necessary for keeping you
                signed in: an access token and a refresh token, each marked httpOnly so they
                cannot be read by JavaScript. Neither is used for tracking or analytics, and
                no analytics or advertising cookies are set anywhere on this site.
            </p>

            <h2 className="text-lg font-semibold text-foreground">Infrastructure providers</h2>
            <p>
                Ledgerline runs on Vercel (hosting), Neon (database), and Upstash (Redis).
                These providers process data only as necessary to run the application. Your
                data is not sold, shared, or used for advertising by Ledgerline or any of these
                providers.
            </p>

            <h2 className="text-lg font-semibold text-foreground">Chat assistant</h2>
            <p>
                If you use the chat, your messages and the wallet details needed to answer them
                (such as your balance, transaction amounts, dates, and the names of people you
                have paid) are sent to Anthropic, which runs the AI model. Ledgerline does not
                store the conversation: it stays in your browser tab until you reload or close it.
                Transfer requests you make in the chat are saved.
            </p>

            <h2 className="text-lg font-semibold text-foreground">Analytics</h2>
            <p>
                Ledgerline uses Vercel Web Analytics to count page views. For each view it records
                the page address, the time, the page you came from, your approximate location
                (country, region, and city), and your browser, operating system, and device type.
                It uses no third-party cookies. Visitors are told apart by a code made from the
                request, not by name or account, and each visit&apos;s session is discarded after
                24 hours. These records are not linked to your Ledgerline account.
            </p>

            <h2 className="text-lg font-semibold text-foreground">Contact</h2>
            <p>
                Questions about this policy can be sent to{" "}
                <a href="mailto:therealsm954@gmail.com" className="underline">therealsm954@gmail.com</a>.
            </p>
        </LegalPage>
    );
}
