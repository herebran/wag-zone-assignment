/**
 * The Zone Board tab on a phone. The sheet's sections are tabs instead of one long page: the zones, the metrics (the
 * Phlomometer and the calls for IC3) and the notes. One that is turned off in the settings has no tab.
 */
import { Paper, Stack, Tab, Tabs } from '@mui/material';
import { useState } from 'react';
import BoardToolbar from '@/components/board/BoardToolbar';
import Ic3Calls from '@/components/board/Ic3Calls';
import MobileZoneTable from '@/components/board/MobileZoneTable';
import MobileZoneTimeline from '@/components/board/MobileZoneTimeline';
import Notes from '@/components/board/Notes';
import Phlomometer from '@/components/board/Phlomometer';
import TimeSlotCountButtons from '@/components/board/TimeSlotCountButtons';
import type { MobileLayout } from '@/hooks/useMobileLayout';
import usePharmacyState from '@/hooks/usePharmacyState';

type SectionName = 'zones' | 'metrics' | 'notes';

export interface MobileBoardProps {
    mobileLayout: MobileLayout;
}

export default function MobileBoard({ mobileLayout }: MobileBoardProps) {
    const board = usePharmacyState((state) => state.board);
    const settings = usePharmacyState((state) => state.settings);
    const [chosenSection, setChosenSection] = useState<SectionName>('zones');

    // Kept here, so it is still picked after a look at another section or a turn of the phone.
    const [zoneFilterName, setZoneFilterName] = useState<string | null>(null);

    const isLandscape = mobileLayout === 'landscape';
    const hasMetrics = settings.hasPhlomometer || settings.hasIc3Calls;

    // The section that was open can be turned off since.
    const isChosenShown = { zones: true, metrics: hasMetrics, notes: settings.hasNotes }[chosenSection];
    const section = isChosenShown ? chosenSection : 'zones';

    return (
        // The date's label sits on the top edge of its field, so it needs more room under the top bar.
        <Stack spacing={1} sx={{ flexGrow: 1, pt: 0.75 }}>
            <Stack direction={isLandscape ? 'row' : 'column'} spacing={1}>
                <BoardToolbar />
                {(hasMetrics || settings.hasNotes) && (
                    <Tabs
                        variant='fullWidth'
                        value={section}
                        onChange={(_event, chosen: SectionName) => setChosenSection(chosen)}
                        aria-label='Sections of the board'
                        sx={{
                            flexGrow: 1,
                            minHeight: 40,
                            border: 1,
                            borderColor: 'divider',
                            borderRadius: 1,
                            bgcolor: 'background.paper',

                            // The border's two pixels come off the tabs, so the box is as tall as the toolbar's buttons.
                            '& .MuiTab-root': { minWidth: 0, minHeight: 38, px: 1, py: 0 },
                        }}
                    >
                        <Tab value='zones' label='Zones' />
                        {hasMetrics && <Tab value='metrics' label='Metrics' />}
                        {settings.hasNotes && <Tab value='notes' label='Notes' />}
                    </Tabs>
                )}
            </Stack>
            {section === 'zones' && (
                <Stack sx={{ flexGrow: 1 }}>
                    {isLandscape ? (
                        <MobileZoneTimeline timeSlots={board.timeSlots} settings={settings} />
                    ) : (
                        <MobileZoneTable
                            timeSlots={board.timeSlots}
                            settings={settings}
                            filterName={zoneFilterName}
                            onFilterChange={setZoneFilterName}
                        />
                    )}
                    <TimeSlotCountButtons />
                </Stack>
            )}
            {section === 'metrics' && (
                <Paper variant='outlined' sx={{ p: 1.5 }}>
                    <Stack spacing={2.75}>
                        {settings.hasPhlomometer && <Phlomometer phlomometer={board.phlomometer} />}
                        {settings.hasIc3Calls && <Ic3Calls ic3Calls={board.ic3Calls} />}
                    </Stack>
                </Paper>
            )}
            {section === 'notes' && (
                <Paper variant='outlined' sx={{ p: 1.5 }}>
                    <Notes notes={board.notes} />
                </Paper>
            )}
        </Stack>
    );
}
