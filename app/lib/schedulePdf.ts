/**
 * Reads the text and the ruled lines out of a PDF, with where each of them sits on its page. lib/schedule.ts finds the
 * week's schedule in that.
 *
 * pdf.js reads the file, in a worker: a script of its own that runs beside the page, so a large file does not freeze
 * the page. Its "legacy" build is used, which also runs in a browser a few years old, as a pharmacy's computer may
 * have.
 *
 * pdf.js is large, so this file is only loaded when a schedule is first opened (components/board/ScheduleDialog.tsx).
 */
import {
    getDocument,
    OPS,
    PDFWorker,
    Util,
    type PageViewport,
    type PDFPageProxy,
} from 'pdfjs-dist/legacy/build/pdf.mjs';
import PdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker';
import type { PageText, PdfPage } from '@/lib/schedule';

/** A schedule has a handful of pages. A file with more is not read past this many. */
const MOST_PAGES = 40;

/** A shape thinner than this and longer than that, in points, is a ruled line. Browsers draw one as a thin box. */
const LINE_THICKNESS = 3;
const LINE_LENGTH = 10;

/**
 * Reads the pages of a PDF file.
 *
 * @throws when the file is not a PDF, or cannot be opened without a password
 */
export async function readPdfPages(file: ArrayBuffer): Promise<PdfPage[]> {
    const port = new PdfWorker();
    const loading = getDocument({ data: file, worker: PDFWorker.create({ port }) });

    try {
        const pdf = await loading.promise;
        const pages: PdfPage[] = [];
        for (let pageNumber = 1; pageNumber <= Math.min(pdf.numPages, MOST_PAGES); pageNumber++) {
            const page = await pdf.getPage(pageNumber);

            // The viewport turns the PDF's own measures, which start at the bottom left and may be rotated, into
            // points from the top left of the page as it is read.
            const viewport = page.getViewport({ scale: 1 });
            const content = await page.getTextContent();
            const texts: PageText[] = [];
            for (const item of content.items) {
                if ('str' in item && item.str.trim() !== '') {
                    const placed = Util.transform(viewport.transform, item.transform) as number[];
                    texts.push({
                        text: item.str,
                        left: placed[4],
                        baseline: placed[5],
                        width: item.width,
                        fontSize: Math.hypot(placed[2], placed[3]),
                    });
                }
            }
            pages.push({ texts, ...(await readRuledLines(page, viewport)) });
        }

        return pages;
    } finally {
        await loading.destroy();
        port.terminate();
    }
}

/**
 * Finds the ruled lines in a page's drawing instructions, and the part of the page that holds what was printed. A
 * browser first limits its drawing to that part (a "clip"), and writes its own header and footer outside it.
 */
async function readRuledLines(page: PDFPageProxy, viewport: PageViewport): Promise<Omit<PdfPage, 'texts'>> {
    const instructions = await page.getOperatorList();
    const rowLines: number[] = [];
    const columnLines: number[] = [];
    let printed: { top: number; bottom: number } | null = null;

    // What turns the measures of an instruction into places on the page. Instructions change it, and put it back.
    let transform = viewport.transform;
    const savedTransforms: number[][] = [];
    let isClip = false;

    instructions.fnArray.forEach((instruction, index) => {
        const values = instructions.argsArray[index] as unknown[];
        switch (instruction) {
            case OPS.save:
                savedTransforms.push(transform);
                break;
            case OPS.transform:
                transform = Util.transform(transform, values) as number[];
                break;
            case OPS.paintFormXObjectBegin:
                // A drawing within the drawing, with measures of its own.
                savedTransforms.push(transform);
                transform = values[0] ? (Util.transform(transform, values[0]) as number[]) : transform;
                break;
            case OPS.restore:
            case OPS.paintFormXObjectEnd:
                transform = savedTransforms.pop() ?? transform;
                break;
            case OPS.clip:
            case OPS.eoClip:
                // The shape to keep within is the next one.
                isClip = true;
                break;
            case OPS.constructPath: {
                const [paint, , shape] = values;
                if (shape) {
                    const box = [Infinity, Infinity, -Infinity, -Infinity];
                    Util.axialAlignedBoundingBox(shape, transform, box);
                    const [left, top, right, bottom] = box;
                    const width = right - left;
                    const height = bottom - top;
                    const isMostOfPage = width > viewport.width / 2 && height > viewport.height / 2;
                    if (isClip && isMostOfPage) {
                        printed ??= { top, bottom };
                    }
                    if (paint !== OPS.endPath && height < LINE_THICKNESS && width > LINE_LENGTH) {
                        rowLines.push(top);
                    }
                    if (paint !== OPS.endPath && width < LINE_THICKNESS && height > LINE_LENGTH) {
                        columnLines.push(left);
                    }
                }
                isClip = false;
                break;
            }
        }
    });

    return { rowLines, columnLines, ...(printed ?? { top: 0, bottom: viewport.height }) };
}
