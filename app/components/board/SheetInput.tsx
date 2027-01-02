/**
 * A text field that sits right on the sheet, inside a table cell. It shows no box until it has the keyboard. What is
 * typed is kept exactly as typed. On a phone a long text goes on to a second line, because the cell is too narrow for it.
 */
import { InputBase } from '@mui/material';
import useMobileLayout from '@/hooks/useMobileLayout';
import { FIXED_WIDTH_FONT } from '@/theme';

export interface SheetInputProps {
    /** The field's name for screen readers: 'F1 under'. */
    label: string;
    value: string;
    placeholder: string;
    onChange: (text: string) => void;

    /** True for a count: centred, bold, and with the number keyboard on a phone. */
    isNumber?: boolean;
}

export default function SheetInput({ label, value, placeholder, onChange, isNumber = false }: SheetInputProps) {
    const isWrapped = useMobileLayout() !== null && !isNumber;

    return (
        <InputBase
            fullWidth
            multiline={isWrapped}
            // The hint is smaller than the text, but the field is sized as if it were not. It always fits on one line.
            maxRows={isWrapped && value === '' ? 1 : undefined}
            value={value}
            placeholder={placeholder}
            // The text itself stays one line: Enter puts the keyboard away, and a pasted line break becomes a space.
            onChange={(event) => onChange(event.target.value.replaceAll('\n', ' '))}
            onKeyDown={(event) => {
                if (isWrapped && event.key === 'Enter') {
                    event.preventDefault();
                    event.currentTarget.blur();
                }
            }}
            slotProps={{
                input: {
                    'aria-label': label,
                    inputMode: isNumber ? 'numeric' : undefined,
                    enterKeyHint: isWrapped ? 'done' : undefined,
                    sx: {
                        px: 0.5,
                        py: 0.25,
                        borderRadius: 0.5,
                        textAlign: isNumber ? 'center' : undefined,
                        '&::placeholder': { fontSize: '0.8rem' },
                        '&:focus': { boxShadow: (theme) => `inset 0 0 0 1px ${theme.palette.primary.main}` },
                    },
                },
            }}
            sx={{
                fontSize: 'inherit',

                // An iPhone zooms in on a field whose text is smaller than this, and stays zoomed in.
                '@media (pointer: coarse)': { fontSize: 16 },
                fontFamily: isNumber ? FIXED_WIDTH_FONT : undefined,
                fontWeight: isNumber ? 700 : undefined,
            }}
        />
    );
}
