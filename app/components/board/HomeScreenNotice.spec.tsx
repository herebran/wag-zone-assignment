import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openOnIphone, showOnMobile } from '@/testing/mobileScreen';
import { addSampleTechnicians, renderApp } from '@/testing/renderApp';

const NOTICE = /^Safari can delete saved boards after 7 days/;
let leaveIphone: (() => void) | undefined;

function openApp(isFromHomeScreen: boolean, prepare?: typeof addSampleTechnicians) {
    showOnMobile('portrait');
    leaveIphone = openOnIphone(isFromHomeScreen);

    return renderApp({ prepare });
}

describe('HomeScreenNotice', () => {
    afterEach(() => {
        leaveIphone?.();
        leaveIphone = undefined;
        vi.restoreAllMocks();
        localStorage.clear();
    });

    it("says in an iPhone's browser how to keep the boards, and stays closed once closed", async () => {
        const { user } = openApp(false);
        expect(screen.getByText(NOTICE)).toHaveTextContent(/then Add to Home Screen\.$/);

        await user.click(screen.getByRole('button', { name: 'Close' }));
        expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();

        cleanup();
        renderApp();
        expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
    });

    it('says how to move what is already saved, since the app there starts empty', () => {
        openApp(false, addSampleTechnicians);
        expect(screen.getByText(NOTICE)).toHaveTextContent(/save a backup in Settings first, then restore it there\.$/);
    });

    it('is not there from the Home Screen, or on a phone that is not an iPhone', () => {
        openApp(true, addSampleTechnicians);
        expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();

        cleanup();
        leaveIphone?.();
        renderApp();
        expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
    });
});
