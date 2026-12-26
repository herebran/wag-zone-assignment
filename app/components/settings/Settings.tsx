/**
 * The Settings tab: how the pharmacy uses the board. A setting applies to every day's board. It changes how boards are
 * shown, printed, exported and generated from a schedule, and never removes anything from a board.
 */
import { FormControlLabel, Grid, Stack, Switch, Typography } from '@mui/material';
import ChoiceGroup from '@/components/elements/ChoiceGroup';
import SectionCard from '@/components/elements/SectionCard';
import Autogeneration from '@/components/settings/Autogeneration';
import BoardSections from '@/components/settings/BoardSections';
import OperatingHours from '@/components/settings/OperatingHours';
import ResetAutogenerationButton from '@/components/settings/ResetAutogenerationButton';
import usePharmacy from '@/hooks/usePharmacy';
import usePharmacyState from '@/hooks/usePharmacyState';
import { NAME_STYLES, ROSTER_ORDERS } from '@/lib/settings';

export default function Settings() {
    const pharmacy = usePharmacy();
    const settings = usePharmacyState((state) => state.settings);

    return (
        <Grid container spacing={2.25}>
            <Grid size={{ xs: 12, lg: 6 }}>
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
                        description='Sets the sort order for the Technicians tab and the assignment menu.'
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
            <Grid size={{ xs: 12, lg: 6 }}>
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
                        <FormControlLabel
                            disableTypography
                            sx={{ alignItems: 'flex-start' }}
                            control={
                                <Switch
                                    checked={settings.hasShortPdfTimes}
                                    onChange={(event) =>
                                        pharmacy.updateSettings({ hasShortPdfTimes: event.target.checked })
                                    }
                                    sx={{ mt: -0.5 }}
                                />
                            }
                            label={
                                <Stack component='span'>
                                    <Typography variant='body2' component='span' sx={{ fontWeight: 700 }}>
                                        Short times
                                    </Typography>
                                    <Typography variant='body2' component='span' color='textSecondary'>
                                        Write on-the-hour times without minutes (5 PM - 7 PM instead of 5:00 PM - 7:00
                                        PM) so they print larger. Times with minutes (5:15 PM) and 24-hour times (17:00)
                                        stay unchanged.
                                    </Typography>
                                </Stack>
                            }
                        />
                    </SectionCard>
                </Stack>
            </Grid>
            <Grid size={12}>
                <SectionCard
                    title='Board generation'
                    description='Choose how "Generate from schedule" builds new boards. Changes only affect future boards.'
                    action={<ResetAutogenerationButton />}
                >
                    <Autogeneration />
                </SectionCard>
            </Grid>
        </Grid>
    );
}
