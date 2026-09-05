import {toMarkdown} from "../data/formatting.ts";
import {useTheme} from "../ui/theme/ThemeProvider.tsx";
import {toMessageTheme} from "../ui/theme/theme.ts";

/**
 * A message body with its roleplay formatting, drawn by the native markdown element. That is one host node however long
 * the message, where a tree of styled text elements made frames too slow to keep up with typing, and it is the only way
 * to get italics out of gpuix.
 */
export const MessageText = ({text, testId}: {text: string; testId?: string}) => {
    const theme = useTheme();

    return <markdown source={toMarkdown(text)} theme={toMessageTheme(theme)} testId={testId} />;
};
