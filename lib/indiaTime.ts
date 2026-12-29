const INDIA_OFFSET_MS = 5.5*60*60*1000;

// Matches the from and to filters, so a late-night payment gets the right day
export const toIndiaTime = (time: Date | string | number)=>
    `${new Date(new Date(time).getTime()+INDIA_OFFSET_MS).toISOString().slice(0, 19)}+05:30`;

export const indiaDay = (time: Date | string | number)=> toIndiaTime(time).slice(0, 10);

// Without dates this is the current month so far. With only an end date, it starts on the 1st of that month.
export function resolvePeriod(from: string | undefined, to: string | undefined, now: number){
    const end = to??indiaDay(now);
    return {from: from??`${end.slice(0, 7)}-01`, to: end};
}
