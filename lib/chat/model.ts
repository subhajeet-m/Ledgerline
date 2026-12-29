import Anthropic from "@anthropic-ai/sdk";
import { scriptedModel } from "./scriptedModel";
import { chatTools } from "./tools";

type Message = Anthropic.Beta.Messages.BetaMessageParam;
export type ModelRequest = {system: string; messages: Message[]; allowTools: boolean; signal: AbortSignal};
export type ModelReply = Pick<Anthropic.Beta.Messages.BetaMessage, "content" | "stop_reason">;
export type ChatModel = (request: ModelRequest)=> Promise<ModelReply>;

const DEFAULT_MODEL = "claude-opus-5-6";
// Includes the model's thinking, so it is far more than a short answer needs. It also caps what one step can cost.
const MAX_TOKENS = 4096;

const claude: ChatModel = async ({system, messages, allowTools, signal})=>
    new Anthropic({maxRetries: 1}).beta.messages.create({
        model: process.env.CHAT_MODEL||DEFAULT_MODEL,
        max_tokens: MAX_TOKENS,
        output_config: {effort: "low"},
        system,
        messages,
        tools: chatTools.map(({name, description, inputSchema})=>({name, description, input_schema: inputSchema})),
        tool_choice: {type: allowTools? "auto": "none"},
        // If a safety check wrongly declines a question, Anthropic retries it on another Claude model
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
    }, {signal});

// Adding the key is the only step needed to switch from the scripted stand-in to Claude
export const usesClaude = ()=> Boolean(process.env.ANTHROPIC_API_KEY);
export const getChatModel = (): ChatModel=> usesClaude()? claude: scriptedModel;
