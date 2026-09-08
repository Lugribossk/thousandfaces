import {useEffect, useRef} from "react";

/** How close to the end the list must be, in pixels, to keep following new content. */
const followTailThreshold = 40;

/** Scrolls the list to its end as the content grows, until the user scrolls up to read something. */
export const useFollowTail = (content: unknown) => {
    const ref = useRef<HTMLDivElement>(null);
    const following = useRef(true);

    const onScroll = () => {
        const list = ref.current;
        if (list) {
            following.current = list.scrollHeight - list.scrollTop - list.clientHeight < followTailThreshold;
        }
    };

    useEffect(() => {
        const list = ref.current;
        if (list && following.current) {
            list.scrollTop = list.scrollHeight;
        }
    }, [content]);

    return {ref, onScroll};
};
