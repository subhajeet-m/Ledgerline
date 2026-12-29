import { answerChat } from "@/lib/chat/agent";
import { getChatModel } from "@/lib/chat/model";
import { chatLimiter, chatSiteLimiter } from "@/lib/ratelimit";
import { getCookieSession } from "@/lib/session";
import { chatSchema } from "@/lib/validation/chat.schema";
import { NextRequest, NextResponse } from "next/server";

// Seconds. One question can take several model calls.
export const maxDuration = 60;

// Website login only, so an API token can't spend the site's AI budget
export async function POST(req: NextRequest){
    const session = await getCookieSession();
    if(!session)
        return NextResponse.json({error: "Your session has expired. Reload the page and try again."}, {status: 401});

    const validation = chatSchema.safeParse(await req.json().catch(()=> null));
    if(!validation.success)
        return NextResponse.json({error: "Please send a shorter question or start a new chat."}, {status: 400});

    const {success} = await chatLimiter.limit(String(session.userId));
    if(!success)
        return NextResponse.json({error: "You've asked a lot of questions. Please try again in a while."}, {status: 429});
    // Second, so a user who is already over their own limit can't use up everyone's
    if(!(await chatSiteLimiter.limit("all")).success)
        return NextResponse.json({error: "The assistant has reached its limit for today. Please try again tomorrow. The rest of Ledgerline still works."}, {status: 429});

    try{
        return NextResponse.json(await answerChat(session.userId, validation.data.messages, getChatModel()));
    }
    catch(err){
        console.error("Chat failed", err);
        return NextResponse.json({error: "The assistant isn't available right now. The rest of Ledgerline still works."}, {status: 502});
    }
}
