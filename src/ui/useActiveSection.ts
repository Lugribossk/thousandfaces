import {type RefObject, useEffect, useState} from "react";

/** Marks an element as a section the hook can find, by the id used in the list of sections. */
export const sectionAttribute = "data-section";

const findSection = (container: HTMLElement, id: string) =>
    container.querySelector<HTMLElement>(`[${sectionAttribute}="${id}"]`);

const jumpDurationMs = 200;

/**
 * Scrolls to the position in a fixed time whatever the distance, unlike the browser's smooth scrolling, which crawls
 * over long pages. Eases out so the arrival is soft.
 */
const animateScroll = (container: HTMLElement, to: number) => {
    const from = container.scrollTop;
    const start = performance.now();
    const step = (now: number) => {
        const progress = Math.min(1, (now - start) / jumpDurationMs);
        const eased = 1 - (1 - progress) ** 3;
        container.scrollTop = from + (to - from) * eased;
        if (progress < 1) {
            requestAnimationFrame(step);
        }
    };
    requestAnimationFrame(step);
};

/**
 * Which of the sections in the scrolling container is being read: the last one whose top has passed a third of the way
 * down, except that the ends of the scroll range pick the first and last section, since short ones there would never
 * get their turn otherwise. Returns the active id and a function that scrolls a section to the top.
 */
export const useActiveSection = (
    containerRef: RefObject<HTMLElement | null>,
    sectionIds: readonly string[]
): {active: string | undefined; jumpTo: (id: string) => void} => {
    const [active, setActive] = useState<string | undefined>(sectionIds[0]);
    const idsKey = sectionIds.join("\n");

    useEffect(() => {
        const container = containerRef.current;
        if (!container) {
            return;
        }
        const ids = idsKey.split("\n");
        const update = () => {
            const scrolls = container.scrollHeight > container.clientHeight;
            const atBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 1;
            if (container.scrollTop <= 0) {
                setActive(ids[0]);
                return;
            }
            if (scrolls && atBottom) {
                setActive(ids.at(-1));
                return;
            }
            const top = container.getBoundingClientRect().top;
            const threshold = container.clientHeight / 3;
            let current = ids[0];
            for (const id of ids) {
                const section = findSection(container, id);
                if (section && section.getBoundingClientRect().top - top <= threshold) {
                    current = id;
                }
            }
            setActive(current);
        };
        update();
        container.addEventListener("scroll", update, {passive: true});
        // Growing text fields move the sections without scrolling.
        const observer = new ResizeObserver(update);
        observer.observe(container);
        for (const child of container.children) {
            observer.observe(child);
        }
        return () => {
            container.removeEventListener("scroll", update);
            observer.disconnect();
        };
    }, [containerRef, idsKey]);

    const jumpTo = (id: string) => {
        const container = containerRef.current;
        const section = container && findSection(container, id);
        if (container && section) {
            const margin = parseFloat(getComputedStyle(section).scrollMarginTop) || 0;
            const offset = section.getBoundingClientRect().top - container.getBoundingClientRect().top - margin;
            animateScroll(container, container.scrollTop + offset);
        }
    };

    return {active, jumpTo};
};
