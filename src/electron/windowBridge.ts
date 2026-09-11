// The window's own title bar is hidden and the renderer draws one, see TitleBar.tsx. Windows still paints the minimize,
// maximize and close buttons over it, and only main can recolor those to match the theme. The preload exposes this on
// window.appWindow and main.ts answers it.

/** The height of the overlay buttons and thereby of the bar the renderer draws behind them. */
export const titleBarHeight = 36;

export type TitleBarColors = {
    /** Behind the buttons. */
    color: string;
    /** The button glyphs. */
    symbolColor: string;
};

export type WindowBridge = {
    setTitleBarColors: (colors: TitleBarColors) => void;
};

export const windowChannels = {setTitleBarColors: "window:setTitleBarColors"};
