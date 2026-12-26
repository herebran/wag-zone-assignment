/**
 * Reads the text out of a PDF, with where each piece of it sits on its page. lib/schedule.ts finds the week's schedule
 * in that.
 *
 * pdf.js reads the file, in a worker: a script of its own that runs beside the page, so a large file does not freeze
 * the page. Its "legacy" build is used, which also runs in a browser a few years old, as a pharmacy's computer may
 * have.
 *
 * pdf.js is large, so this file is only loaded when a schedule is first opened (components/board/ScheduleDialog.tsx).
 */
import { getDocument, PDFWorker, Util } from 'pdfjs-dist/legacy/build/pdf.mjs';
import PdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker';
import type { PageText } from '@/lib/schedule';

/** A schedule has a handful of pages. A file with more is not read past this many. */
const MOST_PAGES = 40;

/**
 * Reads the pieces of text in a PDF file.
 *
 * @throws when the file is not a PDF, or cannot be opened without a password
 */
export async function readPdfText(file: ArrayBuffer): Promise<PageText[]> {
    const port = new PdfWorker();
    const loading = getDocument({ data: file, worker: PDFWorker.create({ port }) });

    try {
        const pdf = await loading.promise;
        const texts: PageText[] = [];
        for (let pageNumber = 1; pageNumber <= Math.min(pdf.numPages, MOST_PAGES); pageNumber++) {
            const page = await pdf.getPage(pageNumber);

            // The viewport turns the PDF's own measures, which start at the bottom left and may be rotated, into
            // points from the top left of the page as it is read.
            const viewport = page.getViewport({ scale: 1 });
            const content = await page.getTextContent();
            for (const item of content.items) {
                if ('str' in item && item.str.trim() !== '') {
                    const placed = Util.transform(viewport.transform, item.transform) as number[];
                    texts.push({
                        pageIndex: pageNumber - 1,
                        text: item.str,
                        left: placed[4],
                        baseline: placed[5],
                        width: item.width,
                        fontSize: Math.hypot(placed[2], placed[3]),
                    });
                }
            }
        }

        return texts;
    } finally {
        await loading.destroy();
        port.terminate();
    }
}
