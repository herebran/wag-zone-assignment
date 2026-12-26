/**
 * A setting that is on or off: a switch, the setting's name in bold, and a line under it saying what it does.
 */
import { FormControlLabel, Stack, Switch, Typography } from '@mui/material';

export interface SettingSwitchProps {
    /** What the switch turns on: 'Short times'. */
    name: string;

    /** What that means, under the name. */
    description: string;
    isOn: boolean;
    onChange: (isOn: boolean) => void;
}

export default function SettingSwitch({ name, description, isOn, onChange }: SettingSwitchProps) {
    return (
        // The switch level with the name, not between it and the line under it.
        <FormControlLabel
            disableTypography
            sx={{ alignItems: 'flex-start' }}
            control={<Switch checked={isOn} onChange={(event) => onChange(event.target.checked)} sx={{ mt: -0.5 }} />}
            label={
                <Stack component='span'>
                    <Typography variant='body2' component='span' sx={{ fontWeight: 700 }}>
                        {name}
                    </Typography>
                    <Typography variant='body2' component='span' color='textSecondary'>
                        {description}
                    </Typography>
                </Stack>
            }
        />
    );
}
