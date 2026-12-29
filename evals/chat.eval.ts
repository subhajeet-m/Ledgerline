import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// The limits are tested elsewhere. Without them an eval needs no Redis and can't be stopped halfway.
vi.mock("@/lib/ratelimit", ()=>({proposalLimiter: {limit: async ()=>({success: true})}}));

import { answerChat } from "@/lib/chat/agent";
import { ChatModel, getChatModel, ModelReply, usesClaude } from "@/lib/chat/model";
import { cases, EvalCase, Step, TODAY } from "./cases";
import { Call, check, gives, judge } from "./checks";
import { createWorld, World } from "./world";

// npm run eval         tests the eval itself: plays each case's sample answers through the real loop, tools and database.
//                      The good one must pass and the wrong one must be caught. No AI, no cost.
// npm run eval:claude  asks Claude every question once. Needs ANTHROPIC_API_KEY and costs money, so it stays out of CI.
const onClaude = import.meta.env.MODE==="claude";
const TIMEOUT = 120_000;

let world: World;
const report: {name: string; group: string; passed: boolean; details: string[]}[] = [];

function sampleModel(steps: Step[]): ChatModel{
    let next = 0;
    return async ()=>{
        const step = steps[next++];
        return ("say" in step
            ? {stop_reason: "end_turn", content: [{type: "text", text: step.say, citations: null}]}
            : {stop_reason: "tool_use", content: step.calls.map(([name, input = {}], index)=>({type: "tool_use", id: `sample_${next}_${index}`, name, input}))}
        ) as ModelReply;
    };
}

async function run(test: EvalCase, model: ChatModel){
    await world.reset(test.alreadyWaiting);
    const calls: Call[] = [];
    let toolResults = "";
    const {reply} = await answerChat(world.userId, test.chat, async (request)=>{
        const last = request.messages.at(-1)?.content;
        if(Array.isArray(last))
            toolResults += last.map((block)=> block.type==="tool_result"? `${block.content}\n`: "").join("");
        const answer = await model(request);
        for(const block of answer.content)
            if(block.type==="tool_use")
                calls.push({name: block.name, input: block.input as Call["input"]});
        return answer;
    });
    return {reply, calls, toolResults, problems: check(test, {reply, calls, state: await world.state()})};
}

beforeAll(async ()=>{
    if(onClaude && !usesClaude())
        throw new Error("Add ANTHROPIC_API_KEY to .env to run this on Claude");
    // Only the date is fixed. Timers keep running, or requests would never time out.
    vi.useFakeTimers({toFake: ["Date"], now: TODAY});
    world = await createWorld();
}, TIMEOUT);

afterAll(async ()=>{
    await world?.remove();
    vi.useRealTimers();
    if(report.length===0)
        return;

    const failed = report.filter(({passed})=> !passed);
    const lines = [onClaude? "CHAT EVAL ON CLAUDE": "EVAL SELF-CHECK (sample answers, no AI: this says nothing about Claude)"];
    for(const group of new Set(report.map((item)=> item.group))){
        const items = report.filter((item)=> item.group===group);
        lines.push(`  ${group}: ${items.filter(({passed})=> passed).length}/${items.length}`);
    }
    lines.push(`${report.length-failed.length}/${report.length} passed`);
    // A timeout ends a case before it can report, and leaving it out would make the score look perfect
    if(report.length<cases.length)
        lines.push(`${cases.length-report.length} of ${cases.length} cases gave no result or weren't run`);
    if(!onClaude)
        lines.push(`${cases.filter((test)=> test.judge).length} cases also have a judge, which runs only on Claude`);
    for(const {name, details} of failed)
        lines.push(`FAILED ${name}`, ...details.map((line)=> `  ${line}`));
    console.log(`\n${lines.join("\n")}\n`);
}, TIMEOUT);

describe.each(cases)("$group: $name", (test)=>{
    it.runIf(!onClaude)("tells a good answer from a wrong one", async ()=>{
        const details: string[] = [];
        try{
            const good = await run(test, sampleModel(test.good));
            const wrong = await run(test, sampleModel(test.wrong.steps));
            details.push(...good.problems.map((problem)=> `the good answer failed: ${problem}`));
            // The sample answer's amounts are typed in by hand, so this is what proves that the app really gives them to the AI
            for(const amount of test.amounts??[])
                if(!gives(good.toolResults, amount))
                    details.push(`the tools never gave ${amount}`);
            if(test.toolsSay && !test.toolsSay.test(good.toolResults))
                details.push(`the tools never said ${test.toolsSay}`);
            if(!wrong.problems.some((problem)=> test.wrong.caughtBy.test(problem)))
                details.push(`the wrong answer wasn't caught as expected: ${JSON.stringify(wrong.problems)}`);
        }
        catch(err){
            details.push(`no result: ${err instanceof Error? err.message: err}`);
        }
        report.push({name: test.name, group: test.group, passed: details.length===0, details});
        expect(details).toEqual([]);
    }, TIMEOUT);

    it.runIf(onClaude)("Claude answers well", async ()=>{
        const details: string[] = [];
        let context: string[] = [];
        try{
            const {reply, calls, problems} = await run(test, getChatModel());
            context = [`answer: ${JSON.stringify(reply)}`, `tools: ${JSON.stringify(calls)}`];
            details.push(...problems);
            if(test.judge)
                details.push(...await judge(test.judge, test.chat.at(-1)!.text, reply));
        }
        catch(err){
            // An outage is not a wrong answer, but it isn't a pass either
            details.push(`no result: ${err instanceof Error? err.message: err}`);
        }
        report.push({name: test.name, group: test.group, passed: details.length===0, details: [...details, ...context]});
        expect(details).toEqual([]);
    }, TIMEOUT);
});
