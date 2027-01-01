/**
 * The Settings tab: how the pharmacy uses the board. A setting applies to every day's board. It changes how boards are
 * shown, printed, exported and generated from a schedule, and never removes anything from a board.
 */
import { Grid, Stack } from '@mui/material';
import BackupCard from '@/components/backup/BackupCard';
import ChoiceGroup from '@/components/elements/ChoiceGroup';
import SectionCard from '@/components/elements/SectionCard';
import SettingSwitch from '@/components/elements/SettingSwitch';
import Autogeneration from '@/components/settings/Autogeneration';
import BoardSections from '@/components/settings/BoardSections';
import OperatingHours from '@/components/settings/OperatingHours';
import ResetAutogenerationButton from '@/components/settings/ResetAutogenerationButton';
import useMobileLayout from '@/hooks/useMobileLayout';
import usePharmacy from '@/hooks/usePharmacy';
import usePharmacyState from '@/hooks/usePharmacyState';
import { NAME_STYLES, ROSTER_ORDERS } from '@/lib/settings';

export default function Settings() {
    const pharmacy = usePharmacy();
    const settings = usePharmacyState((state) => state.settings);

    // A phone on its side has little height, so its cards are in two columns, as on a wide screen.
    const columnSize = useMobileLayout() === 'landscape' ? 6 : { xs: 12, lg: 6 };

    return (
        <Grid container spacing={2.25}>
            <Grid size={12}>
                <BackupCard />
            </Grid>
            <Grid size={columnSize}>
                <Stack spacing={2.25} sx={{ height: '100%' }}>
                    <SectionCard
                        title='Board display'
                        description='How technician names appear in the zone cells. Text export always uses full names, and the original board (PDF) always uses abbreviations.'
                    >
                        <ChoiceGroup
                            label='Names on the board'
                            choices={NAME_STYLES}
                            value={settings.nameStyle}
                            onChange={(nameStyle) => pharmacy.updateSettings({ nameStyle })}
                        />
                    </SectionCard>
                    <SectionCard
                        title='Roster & assignment order'
                        description='Sets the sort order for the Team Members tab and the assignment menu.'
                    >
                        <ChoiceGroup
                            label='Roster order'
                            choices={ROSTER_ORDERS}
                            value={settings.rosterOrder}
                            onChange={(rosterOrder) => pharmacy.updateSettings({ rosterOrder })}
                        />
                    </SectionCard>
                    <SectionCard
                        title='Board sections'
                        shouldFill
                        description="Turn off sections your pharmacy doesn't use. Applies to the board, printing, and export."
                    >
                        <BoardSections />
                    </SectionCard>
                </Stack>
            </Grid>
            <Grid size={columnSize}>
                <Stack spacing={2.25} sx={{ height: '100%' }}>
                    <SectionCard
                        title='Operating hours'
                        description="Controls which times appear in the board's time lists."
                    >
                        <OperatingHours />
                    </SectionCard>
                    <SectionCard
                        title='Original board (PDF)'
                        shouldFill
                        description='How times are written on the original board when you export it.'
                    >
                        <SettingSwitch
                            name='Short times'
                            description='Write on-the-hour times without minutes (5 PM - 7 PM instead of 5:00 PM - 7:00 PM) so they print larger. Times with minutes (5:15 PM) and 24-hour times (17:00) stay unchanged.'
                            isOn={settings.hasShortPdfTimes}
                            onChange={(hasShortPdfTimes) => pharmacy.updateSettings({ hasShortPdfTimes })}
                        />
                    </SectionCard>
                </Stack>
            </Grid>
            <Grid size={12}>
                <SectionCard
                    title='Board generation'
                    description='Choose how "Generate from schedule" builds new boards. Changes only affect future boards.'
                    action={<ResetAutogenerationButton />}
                    hasWideAction
                >
                    <Autogeneration />
                </SectionCard>
            </Grid>
        </Grid>
    );
}
