import {BrowserWindow, ipcMain} from "electron";

import {type TitleBarColors, WINDOW_CHANNELS} from "./api.ts";

export const registerWindowHandlers = () => {
    ipcMain.on(WINDOW_CHANNELS.setTitleBarColors, (event, colors: TitleBarColors) => {
        const win = BrowserWindow.fromWebContents(event.sender);
        if (win && process.platform !== "darwin") {
            win.setTitleBarOverlay({color: colors.color, symbolColor: colors.symbolColor});
        }
    });
};
