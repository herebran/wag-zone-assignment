/**
 * Tells someone using the app in an iPhone's browser that it can delete their boards, and how to keep them: from the
 * Home Screen. The app there has its own storage and starts empty, so what is already saved has to be moved with a
 * backup. Closed once, the notice stays closed in this browser until a backup is restored there.
 */
import { Alert } from '@mui/material';
import { useState } from 'react';
import usePharmacyState from '@/hooks/usePharmacyState';
import { isInIphoneBrowser } from '@/lib/homeScreen';
import { findLocalStorage, NOTICE_CLOSED_KEY, readStoredJson, writeStoredJson } from '@/state/storage';

export default function HomeScreenNotice() {
    const hasSavedData = usePharmacyState((state) => state.savedBoardDates.length > 0 || state.technicians.length > 0);
    const [storage] = useState(findLocalStorage);

    // With the storage blocked nothing is saved at all, which the top bar says.
    const [isShown, setIsShown] = useState(
        () => isInIphoneBrowser() && storage !== null && readStoredJson(storage, NOTICE_CLOSED_KEY) !== true
    );

    if (!isShown) {
        return null;
    }

    const close = () => {
        setIsShown(false);
        if (storage) {
            writeStoredJson(storage, NOTICE_CLOSED_KEY, true);
        }
    };

    return (
        <Alert severity='warning' onClose={close} sx={{ alignItems: 'center' }}>
            Safari can delete saved boards after 7 days without a visit. To keep them, tap Share, then Add to Home
            Screen.
            {hasSavedData && ' That app starts empty: save a backup in Settings first, then restore it there.'}
        </Alert>
    );
}
