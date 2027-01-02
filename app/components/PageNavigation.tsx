/**
 * The way between the page's three tabs. An upright phone has them in a bar at the bottom, near the thumb. A phone held
 * sideways has no height to spare, so they go in the top bar. Everywhere else they are in a white box above the
 * content.
 */
import { BottomNavigation, BottomNavigationAction, Paper, Tab, Tabs } from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';
import { IconLayoutGrid, IconSettings, IconUsers } from '@tabler/icons-react';
import type { ReactElement } from 'react';
import type { MobileLayout } from '@/hooks/useMobileLayout';
import { BOTTOM_NAVIGATION_HEIGHT, SAFE_AREA } from '@/theme';

type TabName = 'board' | 'technicians' | 'settings';

const TABS: readonly { name: TabName; label: string; icon: ReactElement }[] = [
    { name: 'board', label: 'Zone Board', icon: <IconLayoutGrid size={20} /> },
    { name: 'technicians', label: 'Team Members', icon: <IconUsers size={20} /> },
    { name: 'settings', label: 'Settings', icon: <IconSettings size={20} /> },
];

/** The tabs above the content, in a box like the board's toolbar. */
const BOX_STYLES = {
    mb: 2,
    border: 1,
    borderColor: 'divider',
    borderRadius: 1,
    bgcolor: 'background.paper',

    // Material UI leaves room for an icon above the label. These icons are beside it.
    '& .MuiTab-root': { minHeight: 52, py: 0 },
} satisfies SxProps<Theme>;

export interface PageNavigationProps {
    /** The open tab. */
    tab: TabName;
    mobileLayout: MobileLayout | null;
    onChange: (tab: TabName) => void;
}

export default function PageNavigation({ tab, mobileLayout, onChange }: PageNavigationProps) {
    if (mobileLayout === 'portrait') {
        return (
            <Paper
                square
                elevation={3}
                sx={{ position: 'fixed', inset: 'auto 0 0', zIndex: 'appBar', pb: SAFE_AREA.bottom }}
            >
                <BottomNavigation
                    component='nav'
                    showLabels
                    value={tab}
                    onChange={(_event, chosenTab: TabName) => onChange(chosenTab)}
                    aria-label='Zone Assignment'
                    sx={{ height: BOTTOM_NAVIGATION_HEIGHT }}
                >
                    {TABS.map(({ name, label, icon }) => (
                        <BottomNavigationAction
                            key={name}
                            value={name}
                            label={label}
                            icon={icon}
                            id={`${name}-tab`}
                            aria-current={name === tab ? 'page' : undefined}
                            sx={{ minWidth: 0, px: 0.5, whiteSpace: 'nowrap' }}
                        />
                    ))}
                </BottomNavigation>
            </Paper>
        );
    }

    const isInTopBar = mobileLayout === 'landscape';

    return (
        <Tabs
            value={tab}
            onChange={(_event, chosenTab: TabName) => onChange(chosenTab)}
            aria-label='Zone Assignment'
            textColor={isInTopBar ? 'inherit' : 'primary'}
            slotProps={{ indicator: { sx: { bgcolor: isInTopBar ? 'common.white' : undefined } } }}
            sx={isInTopBar ? { mx: 'auto' } : BOX_STYLES}
        >
            {TABS.map(({ name, label, icon }) => (
                <Tab
                    key={name}
                    value={name}
                    label={label}
                    icon={isInTopBar ? undefined : icon}
                    iconPosition='start'
                    id={`${name}-tab`}
                    aria-controls={`${name}-panel`}
                    sx={isInTopBar ? { px: 1.5 } : undefined}
                />
            ))}
        </Tabs>
    );
}
