import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadText } from '@/lib/download';
import { openOnIphone } from '@/testing/mobileScreen';

describe('downloadText', () => {
    const share = vi.fn<(data: ShareData) => Promise<void>>();
    const canShare = vi.fn<(data: ShareData) => boolean>();
    const clickLink = vi.fn<() => void>();
    let leaveIphone: () => void;

    const save = () => downloadText('backup.json', '{}', 'application/json');

    beforeEach(() => {
        Object.assign(navigator, { share, canShare });
        share.mockResolvedValue();
        canShare.mockReturnValue(true);
        vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(clickLink);
        vi.stubGlobal(
            'URL',
            Object.assign(URL, { createObjectURL: () => 'blob:file', revokeObjectURL: () => undefined })
        );
        leaveIphone = openOnIphone(true);
    });

    afterEach(() => {
        leaveIphone();
        Reflect.deleteProperty(navigator, 'share');
        Reflect.deleteProperty(navigator, 'canShare');
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        vi.clearAllMocks();
    });

    it("opens the share sheet from an iPhone's Home Screen, and tells when it was closed", async () => {
        expect(await save()).toBe(true);
        const file = share.mock.calls[0][0].files?.[0];
        expect(file).toMatchObject({ name: 'backup.json', type: 'application/json' });

        share.mockRejectedValue(new DOMException('Closed', 'AbortError'));
        expect(await save()).toBe(false);
        expect(clickLink).not.toHaveBeenCalled();
    });

    it('downloads when the share sheet cannot take the file', async () => {
        canShare.mockReturnValue(false);
        expect(await save()).toBe(true);
        expect(clickLink).toHaveBeenCalledTimes(1);

        canShare.mockReturnValue(true);
        share.mockRejectedValue(new DOMException('Not allowed', 'NotAllowedError'));
        expect(await save()).toBe(true);
        expect(clickLink).toHaveBeenCalledTimes(2);
    });

    it('downloads in every browser, one that can share too', async () => {
        leaveIphone();
        expect(await save()).toBe(true);
        expect(share).not.toHaveBeenCalled();
        expect(clickLink).toHaveBeenCalledTimes(1);
    });
});
