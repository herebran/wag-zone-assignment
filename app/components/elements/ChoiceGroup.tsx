/**
 * A setting with a few choices, one of which is on: a row of buttons, with a hint below for the one that is on.
 */
import { Stack, ToggleButton, ToggleButtonGroup, toggleButtonGroupClasses, Typography } from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';
import useMobileLayout from '@/hooks/useMobileLayout';
import type { SettingChoice } from '@/lib/settings';

/** The most choices whose names fit side by side on a phone. */
const MOBILE_ROW_LIMIT = 3;

/** Two buttons to a row, apart from each other. Material UI joins buttons in a single row only. */
const TWO_COLUMN_STYLES = {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: 1,
    width: '100%',
    [`& .${toggleButtonGroupClasses.grouped}`]: { m: 0, border: 1, borderColor: 'divider', borderRadius: 1 },
} satisfies SxProps<Theme>;

export interface ChoiceGroupProps<Value extends string | number> {
    /** The group's name for screen readers: 'Time format'. */
    label: string;
    choices: readonly SettingChoice<Value>[];
    value: Value;
    onChange: (value: Value) => void;
}

export default function ChoiceGroup<Value extends string | number>({
    label,
    choices,
    value,
    onChange,
}: ChoiceGroupProps<Value>) {
    const chosen = choices.find((choice) => choice.value === value);
    const mobileLayout = useMobileLayout();
    const hasTwoColumns = mobileLayout !== null && choices.length > MOBILE_ROW_LIMIT;

    // Clicking the choice that is on would turn it off. Ignore that, so one choice is always on.
    const choose = (_event: unknown, chosenValue: Value | null) => {
        if (chosenValue !== null) {
            onChange(chosenValue);
        }
    };

    return (
        <Stack spacing={1} sx={{ alignItems: 'flex-start' }}>
            <ToggleButtonGroup
                exclusive
                size='small'
                color='primary'
                value={value}
                onChange={choose}
                aria-label={label}
                sx={hasTwoColumns ? TWO_COLUMN_STYLES : undefined}
            >
                {choices.map((choice) => (
                    // A little narrower on a phone on its side, where the cards have half of the page each.
                    <ToggleButton
                        key={choice.value}
                        value={choice.value}
                        sx={{ px: mobileLayout === 'landscape' ? 1.25 : 1.75 }}
                    >
                        {choice.label}
                    </ToggleButton>
                ))}
            </ToggleButtonGroup>
            {chosen && (
                <Typography variant='body2' color='textSecondary'>
                    {chosen.hint}
                </Typography>
            )}
        </Stack>
    );
}
