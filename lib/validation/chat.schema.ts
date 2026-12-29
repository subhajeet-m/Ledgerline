import { z } from "zod";

export const MAX_QUESTION_LENGTH = 500;
// Longer answers are cut before they reach the browser, so it can always send them back
export const MAX_REPLY_LENGTH = 8000;
// Odd, because a conversation starts and ends with a question
export const MAX_HISTORY = 19;

// Body of POST /api/chat. The browser holds the conversation and sends it each time; nothing is stored.
// It can therefore change its own history, which gives it nothing: every tool still runs only as the signed-in user.
export const chatSchema = z.object({
    messages: z.array(z.discriminatedUnion("role", [
        z.object({role: z.literal("user"), text: z.string().trim().min(1).max(MAX_QUESTION_LENGTH)}),
        z.object({role: z.literal("assistant"), text: z.string().trim().min(1).max(MAX_REPLY_LENGTH)}),
    ])).min(1).max(MAX_HISTORY)
        .refine((messages)=> messages.every(({role}, index)=> role===(index%2===0? "user": "assistant")) && messages.length%2===1,
            {message: "Start and end with a question"}),
});
