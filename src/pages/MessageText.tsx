import {parseParagraphs, type SpanKind} from "../data/formatting.ts";
import {Box} from "../ui/Box.tsx";
import {useTheme} from "../ui/theme/ThemeProvider.tsx";
import {resolveSx, type Sx} from "../ui/theme/sx.ts";
import type {Theme} from "../ui/theme/theme.ts";

/** gpuix has no italics, so actions are set apart by color instead, and emphasis inside speech by weight. */
const spanStyle = (theme: Theme, kind: SpanKind): Sx => {
    switch (kind) {
        case "dialog":
            return {color: "text.dialogue"};
        case "emphasis":
            return {color: "text.dialogue", fontWeight: theme.typography.fontWeightBold};
        case "action":
            return {color: "text.action"};
        case "narration":
            return {color: "text.primary"};
    }
};

/**
 * A message body with its roleplay formatting. gpuix cannot mix styles inside one text element and text in a row never
 * wraps, so each paragraph is a wrapping row with a text element per word. The many elements are affordable because the
 * messages sit in a virtual list, which only builds the ones in view.
 */
export const MessageText = ({text, testId}: {text: string; testId?: string}) => {
    const theme = useTheme();
    const body = theme.typography.body;

    return (
        <Box style={{gap: 1}} testId={testId}>
            {/* Blank lines are dropped since the gap already separates the paragraphs. */}
            {parseParagraphs(text)
                .filter(paragraph => paragraph.length > 0)
                .map((paragraph, paragraphIndex) => (
                    <Box key={paragraphIndex} style={{flexDirection: "row", flexWrap: "wrap", columnGap: 0.5}}>
                        {paragraph.map((word, wordIndex) => (
                            <Box key={wordIndex} style={{flexDirection: "row"}}>
                                {word.map((span, spanIndex) => (
                                    <text
                                        key={spanIndex}
                                        style={resolveSx(theme, {
                                            fontFamily: theme.typography.fontFamily,
                                            ...body,
                                            ...spanStyle(theme, span.kind)
                                        })}
                                    >
                                        {span.text}
                                    </text>
                                ))}
                            </Box>
                        ))}
                    </Box>
                ))}
        </Box>
    );
};
