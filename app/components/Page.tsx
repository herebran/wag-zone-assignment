/**
 * The page: the top bar, the three tabs (Zone Board, Technicians, Settings) with the open one's content, and the
 * footer. The printable sheet is also here, hidden from the screen.
 */
import { Box, Container, IconButton, Stack, Typography } from '@mui/material';
import { IconBrandGithub } from '@tabler/icons-react';
import { useSnackbar } from 'notistack';
import { useEffect, useState } from 'react';
import ExportDialog from '@/components/board/ExportDialog';
import PrintSheet from '@/components/board/PrintSheet';
import ZoneBoard from '@/components/board/ZoneBoard';
import OfflineStatus from '@/components/OfflineStatus';
import PageNavigation, { type PageNavigationProps } from '@/components/PageNavigation';
import Roster from '@/components/roster/Roster';
import Settings from '@/components/settings/Settings';
import TopBar from '@/components/TopBar';
import useMobileLayout from '@/hooks/useMobileLayout';
import usePharmacy from '@/hooks/usePharmacy';
import usePharmacyState from '@/hooks/usePharmacyState';
import { BOTTOM_NAVIGATION_HEIGHT, MOBILE_GUTTERS, SAFE_AREA } from '@/theme';
import { version } from '../../package.json';

/** The most width the content takes, in pixels. It is wide enough for the grid's eight stations. */
const CONTENT_WIDTH = 1420;

/** The version, then the commit the site was built from when the build knew it: "v1.0.0 (51925e8)". */
const VERSION_LABEL = __GIT_COMMIT__ ? `v${version} (${__GIT_COMMIT__})` : `v${version}`;

/** On an upright phone each part of the page takes the height left on the screen, so the board can fill it. */
const FILL_STYLES = { display: 'flex', flexDirection: 'column', flexGrow: 1 } as const;

/** Where the site's code is, linked from the footer. */
const REPOSITORY_URL = 'https://github.com/herebran/wag-zone-assignment';

export default function Page() {
    const pharmacy = usePharmacy();
    const { enqueueSnackbar } = useSnackbar();
    const storageStatus = usePharmacyState((state) => state.storageStatus);
    const [tab, setTab] = useState<PageNavigationProps['tab']>('board');
    const [isExporting, setIsExporting] = useState(false);
    const mobileLayout = useMobileLayout();
    const isMobileDevice = mobileLayout !== null;

    // Another tab of the browser saves to the same storage. Show what it saves here too, so neither tab overwrites the
    // other with an old board.
    useEffect(() => {
        const readChange = (event: StorageEvent) => pharmacy.readChangeFromStorage(event.key);

        window.addEventListener('storage', readChange);
        return () => window.removeEventListener('storage', readChange);
    }, [pharmacy]);

    // The top bar already says when a change was not saved, but that is easy to miss. Also show a notification that
    // stays until it is closed.
    useEffect(() => {
        if (storageStatus === 'failed') {
            // A phone has the Backup button in the Settings only.
            const advice = isMobileDevice ? 'Open Settings and save a backup now' : 'Save a backup now';
            enqueueSnackbar(
                `The browser could not save that change: its storage for this page is full. ${advice} so nothing is lost.`,
                { variant: 'error', persist: true }
            );
        }
    }, [storageStatus, isMobileDevice, enqueueSnackbar]);

    const navigation = <PageNavigation tab={tab} mobileLayout={mobileLayout} onChange={setTab} />;
    const gutters = mobileLayout ? MOBILE_GUTTERS : undefined;
    const fillStyles = mobileLayout === 'portrait' ? FILL_STYLES : undefined;

    // An upright phone's tabs are buttons in a bar, not a list of tabs, so the content is not a tab's panel there.
    const panelProps = mobileLayout === 'portrait' ? {} : { role: 'tabpanel', 'aria-labelledby': `${tab}-tab` };

    // A phone has little room, so the footer is only in the Settings there.
    const isFooterShown = mobileLayout === null || tab === 'settings';

    return (
        <>
            <Box
                sx={{
                    ...fillStyles,
                    minHeight: fillStyles && '100dvh',

                    // After the display above, which would otherwise win on paper too.
                    displayPrint: 'none',

                    // Keep the end of the page clear of the bar at the bottom.
                    pb:
                        mobileLayout === 'portrait'
                            ? `calc(${BOTTOM_NAVIGATION_HEIGHT + 16}px + ${SAFE_AREA.bottom})`
                            : 8,
                }}
            >
                <TopBar contentWidth={CONTENT_WIDTH} tab={tab} onExport={() => setIsExporting(true)}>
                    {mobileLayout === 'landscape' && navigation}
                </TopBar>
                <Container
                    component='main'
                    maxWidth={false}
                    disableGutters={mobileLayout !== null}
                    sx={{ maxWidth: CONTENT_WIDTH, pt: mobileLayout ? 1.25 : 1.5, ...gutters, ...fillStyles }}
                >
                    {mobileLayout === null && navigation}
                    <Box id={`${tab}-panel`} {...panelProps} sx={fillStyles}>
                        {tab === 'board' && <ZoneBoard />}
                        {tab === 'technicians' && <Roster />}
                        {tab === 'settings' && <Settings />}
                    </Box>
                </Container>
                {isFooterShown && (
                    <Container
                        component='footer'
                        maxWidth={false}
                        disableGutters={mobileLayout !== null}
                        sx={{ maxWidth: CONTENT_WIDTH, mt: mobileLayout ? 2 : 4, ...gutters }}
                    >
                        <Stack
                            direction='row'
                            spacing={2}
                            sx={{ justifyContent: 'space-between', alignItems: 'center', color: 'text.secondary' }}
                        >
                            <Typography variant='caption'>
                                All data is stored locally in this browser and never leaves your device.
                            </Typography>
                            <Stack direction='row' spacing={0.5} sx={{ alignItems: 'center', flexShrink: 0 }}>
                                <IconButton
                                    size='small'
                                    color='inherit'
                                    href={REPOSITORY_URL}
                                    target='_blank'
                                    rel='noopener noreferrer'
                                    aria-label='Source code on GitHub'
                                >
                                    <IconBrandGithub />
                                </IconButton>
                                <Typography variant='caption'>{VERSION_LABEL}</Typography>
                            </Stack>
                        </Stack>
                    </Container>
                )}
                {mobileLayout === 'portrait' && navigation}
            </Box>
            <PrintSheet />
            {isExporting && <ExportDialog onClose={() => setIsExporting(false)} />}
            <OfflineStatus />
        </>
    );
}
