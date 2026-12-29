import path from "path";
import dotenv from "dotenv";
import { defineConfig } from "vitest/config";

export default defineConfig(({mode})=>{
    dotenv.config({path: [".env.local", ".env"], quiet: true});
    return {
        root: path.resolve(__dirname, ".."),
        resolve: {alias: {"@": path.resolve(__dirname, "..")}},
        test: {
            include: ["evals/**/*.eval.ts"],
            // Lets the report through: Vitest otherwise hides what passing tests print
            disableConsoleIntercept: true,
            // Without --mode claude there is no key, so a mistake can't spend money
            env: mode==="claude"? {}: {ANTHROPIC_API_KEY: ""},
        },
    };
});
