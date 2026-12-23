// Gemini er reply'r shuru theke <heard>...</heard> ar [mood] tag alada kora.
// Model je kono ta age dite pare, tai duitai dui order e dhora hoy.

export interface ReplyHead {
    heard: string; // user ki bollo ("" = noise)
    mood: string; // tag er nam ("" = dey ni)
    rest: string; // asol uttor
}

const MOOD = /^\s*\[(\w+)\]\s*/;

// null mane aro lekha asha dorkar
export const parseReplyHead = (buffer: string, isVoice: boolean, end: boolean): ReplyHead | null => {
    let text = buffer.trimStart();
    let mood = "";
    const takeMood = () => {
        const match = text.match(MOOD);
        if (!match) return;
        mood ||= match[1]!;
        text = text.slice(match[0].length);
    };
    takeMood(); // tag heard er age thakte pare

    let heard = "";
    if (isVoice) {
        const match = text.match(/<heard>([\s\S]*?)<\/heard>\s*/);
        if (match) {
            heard = match[1]!.trim();
            text = text.slice(0, match.index) + text.slice(match.index! + match[0].length);
        } else {
            // "<heard>" shuru hoyeche ba hote pare: opekkha. onno kichu dile model tag dey ni
            const waiting = text.includes("<heard") || "<heard>".startsWith(text.slice(0, 7)) || text.startsWith("[");
            if (waiting && !end) return null;
            if (waiting) return { heard: "", mood, rest: "" };
            heard = "(voice message)";
        }
        takeMood(); // tag heard er pore thakte pare
        if (!heard) return { heard: "", mood, rest: "" };
    }

    if (!mood && !end && (text.length < 30 && (text === "" || text.startsWith("[")))) return null;
    return { heard, mood, rest: text };
};
