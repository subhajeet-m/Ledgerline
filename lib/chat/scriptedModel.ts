import type Anthropic from "@anthropic-ai/sdk";
import type { ChatModel, ModelReply } from "./model";

// Stands in for Claude until there is an API key. It knows a few questions and asks for the matching tool in Claude's
// own reply format, so the loop, the tools, the limits and the page all run for real. It doesn't understand language.

const HELP = "I'm a scripted demo for now. Try \"What's my balance?\", \"What did I spend this month?\", "
    +"\"Show my recent transactions\" or \"Send ₹200 to Demo Shop\".";

const say = (text: string)=>({content: [{type: "text", text, citations: null}], stop_reason: "end_turn"}) as ModelReply;
const callTool = (name: string, input: object)=>({
    content: [{type: "tool_use", id: `scripted_${crypto.randomUUID()}`, name, input}],
    stop_reason: "tool_use",
}) as ModelReply;

function chooseTool(question: string): ModelReply{
    const transfer = /\b(?:send|pay|transfer)\s+(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)\s*(?:rupees|rs\.?|inr)?\s+to\s+(.+?)[.!?]*$/i.exec(question.trim());
    if(transfer)
        return callTool("propose_transfer", {amount: transfer[1].replaceAll(",", ""), recipientName: transfer[2]});
    if(/\bbalance\b|how much (?:money )?do i have/i.test(question))
        return callTool("get_balance", {});
    if(/\b(?:spend|spent|spending|summary)\b/i.test(question))
        return callTool("summarize_spending", {});
    if(/\b(?:transactions?|activity|payments?|received)\b/i.test(question))
        return callTool("list_transactions", {limit: 5, ...(/\breceived\b/i.test(question) && {direction: "received"})});
    return say(HELP);
}

type Row = {direction: string; counterparty: string; amount: string; date: string};

function describe(result: string, isError: boolean): string{
    if(isError)
        return result.split("\n")[0];
    if(result.includes("<request>"))
        return "I've made the request. No money has moved yet: check the details and approve it on the Pending page.";
    const rows = /<transactions>\n([\s\S]*)\n<\/transactions>/.exec(result);
    if(rows)
        return ["Your latest transactions:", ...rows[1].split("\n").map((line)=>{
            const {direction, counterparty, amount, date} = JSON.parse(line) as Row;
            return `${date.slice(0, 10)}: ₹${amount} ${direction==="sent"? "to": "from"} ${counterparty}`;
        })].join("\n");
    // Balance and totals are plain lines. The list of people is left out.
    return result.split("\nPeople paid most")[0];
}

export const scriptedModel: ChatModel = async ({messages})=>{
    const last = messages.at(-1)?.content??"";
    if(typeof last==="string")
        return chooseTool(last);
    const result = last.find((block): block is Anthropic.Beta.Messages.BetaToolResultBlockParam=> block.type==="tool_result");
    return say(result && typeof result.content==="string"? describe(result.content, result.is_error??false): HELP);
};
