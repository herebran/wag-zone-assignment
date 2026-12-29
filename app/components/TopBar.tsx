/**
 * The bar across the top of the page: the app's name, whether changes are saved, and the Print, Export and Backup
 * buttons. On a phone it is one row with at most one icon in place of the buttons: Export on the Zone Board, Backup in
 * the Settings. There is no Print: Export has the board as a PDF.
 */
import { AppBar, Box, Button, Container, IconButton, Stack, Toolbar, Tooltip, Typography } from '@mui/material';
import { IconFileExport, IconPrinter, IconUsers } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import BackupMenu from '@/components/backup/BackupMenu';
import type { PageNavigationProps } from '@/components/PageNavigation';
import StorageStatus from '@/components/StorageStatus';
import useMobileLayout from '@/hooks/useMobileLayout';
import { MOBILE_GUTTERS, SAFE_AREA } from '@/theme';

export interface TopBarProps {
    /** The bar's content is kept as wide as the page's content. */
    contentWidth: number;

    /** The open tab. Print and Export only work on the Zone Board. */
    tab: PageNavigationProps['tab'];

    /** The page's tabs, on a phone held sideways. */
    children?: ReactNode;
    onExport: () => void;
}

export default function TopBar({ contentWidth, tab, children, onExport }: TopBarProps) {
    const mobileLayout = useMobileLayout();
    const isMobileDevice = mobileLayout !== null;
    const isBoardShown = tab === 'board';

    const exportAction = (
        <BoardAction label='Export' icon={<IconFileExport />} isEnabled={isBoardShown} onClick={onExport} />
    );

    return (
        // A phone held sideways has little height, so there the bar scrolls away with the page.
        <AppBar position={mobileLayout === 'landscape' ? 'static' : 'sticky'} elevation={1} sx={{ pt: SAFE_AREA.top }}>
            <Container
                maxWidth={false}
                disableGutters={isMobileDevice}
                sx={{ maxWidth: contentWidth, ...(isMobileDevice ? MOBILE_GUTTERS : {}) }}
            >
                <Toolbar
                    disableGutters
                    variant={isMobileDevice ? 'dense' : 'regular'}
                    sx={{ flexWrap: 'wrap', gap: isMobileDevice ? 0.5 : 1.25, py: isMobileDevice ? 0 : 1 }}
                >
                    <Stack direction='row' spacing={1.25} sx={{ alignItems: 'center', mr: 'auto' }}>
                        <Box
                            aria-hidden
                            sx={{
                                display: 'grid',
                                placeItems: 'center',
                                width: 30,
                                height: 30,
                                borderRadius: 1.5,
                                bgcolor: 'common.white',
                                color: 'primary.main',
                                fontSize: 21,
                            }}
                        >
                            <IconUsers size={20} />
                        </Box>
                        {/* A phone does not show the sheet's own title, so this is the page's heading there. */}
                        <Typography
                            variant='subtitle1'
                            component={isMobileDevice ? 'h1' : 'span'}
                            noWrap
                            sx={{ fontWeight: 700 }}
                        >
                            Zone Assignment
                        </Typography>
                    </Stack>
                    {children}
                    <StorageStatus />
                    {isMobileDevice ? (
                        // As wide as a button even when empty, so the tabs beside it stay where they are.
                        <Box sx={{ minWidth: 40 }}>
                            {exportAction}
                            {tab === 'settings' && <BackupMenu />}
                        </Box>
                    ) : (
                        <>
                            <BoardAction
                                label='Print'
                                icon={<IconPrinter />}
                                isEnabled={isBoardShown}
                                onClick={() => window.print()}
                            />
                            {exportAction}
                            <BackupMenu />
                        </>
                    )}
                </Toolbar>
            </Container>
        </AppBar>
    );
}

interface BoardActionProps {
    label: string;
    icon: ReactNode;
    isEnabled: boolean;
    onClick: () => void;
}

/**
 * A button that acts on the board. On the other tabs it is greyed out and a tooltip says where it works. Otherwise
 * someone on the Team Members tab might expect Print to print the roster. A phone shows no tooltip on a tap, so there
 * the button is left out on the other tabs.
 */
function BoardAction({ label, icon, isEnabled, onClick }: BoardActionProps) {
    const isMobileDevice = useMobileLayout() !== null;

    if (isMobileDevice) {
        return (
            isEnabled && (
                <IconButton color='inherit' aria-label={label} onClick={onClick}>
                    {icon}
                </IconButton>
            )
        );
    }

    return (
        <Tooltip title={isEnabled ? '' : `Switch to the Zone Board tab to ${label.toLowerCase()}`}>
            {/* A disabled button gets no mouse events, so the tooltip is attached to a span around it. */}
            <span>
                <Button
                    color='inherit'
                    variant='outlined'
                    size='small'
                    startIcon={icon}
                    disabled={!isEnabled}
                    onClick={onClick}
                    sx={{
                        '&.Mui-disabled': {
                            borderColor: 'rgba(255, 255, 255, 0.3)',
                            color: 'rgba(255, 255, 255, 0.5)',
                        },
                    }}
                >
                    {label}
                </Button>
            </span>
        </Tooltip>
    );
}
