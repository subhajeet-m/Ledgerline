import { Ratelimit } from "@upstash/ratelimit";
import { redis } from "./redis";

export const signinLimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(7, "10 m"),
    prefix: "ratelimit:signin"
});

export const transferLimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(10, "60 s"),
    prefix: "ratelimit:transfer"
});

export const proposalLimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(10, "60 s"),
    prefix: "ratelimit:proposal"
});

export const chatLimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(20, "1 h"),
    prefix: "ratelimit:chat"
});

// Shared by all users, because signup is open and many accounts could otherwise run up the AI bill together
export const chatSiteLimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(200, "1 d"),
    prefix: "ratelimit:chat-site"
});
