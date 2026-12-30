/**
 * Downloads a file the app made: the board as text or as a PDF, or a backup.
 */
import { isHomeScreenApp } from '@/lib/homeScreen';

/**
 * Downloads a file through a temporary link. An app opened from an iPhone's Home Screen may not download anything, so
 * there the iPhone's share sheet opens instead, which can save the file.
 *
 * @returns false when the share sheet was closed without a choice
 */
export async function downloadFile(fileName: string, file: Blob): Promise<boolean> {
    const files = [new File([file], fileName, { type: file.type })];
    if (isHomeScreenApp() && navigator.canShare?.({ files })) {
        try {
            await navigator.share({ files });
            return true;
        } catch (error) {
            if (error instanceof DOMException && error.name === 'AbortError') {
                return false;
            }
        }
    }

    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();

    URL.revokeObjectURL(url);
    return true;
}

/**
 * Downloads a text as a file.
 *
 * @param mediaType the kind of file, like 'text/plain' or 'application/json'
 * @returns false when the share sheet was closed without a choice
 */
export function downloadText(fileName: string, text: string, mediaType: string): Promise<boolean> {
    return downloadFile(fileName, new Blob([text], { type: mediaType }));
}
