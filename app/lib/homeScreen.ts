/**
 * Whether an iPhone has the app open in its browser or from its Home Screen. Only an iPhone and an iPad tell, through
 * `navigator.standalone`. Anywhere else both answers are false.
 */

/** In the browser, which can delete what the app saved after 7 days without a visit. */
export function isInIphoneBrowser(): boolean {
    return readStandalone() === false;
}

/** From the Home Screen, where what the app saves is kept, apart from the browser's. */
export function isHomeScreenApp(): boolean {
    return readStandalone() === true;
}

function readStandalone(): unknown {
    return 'standalone' in navigator ? navigator.standalone : undefined;
}
