/**
 * The buttons under a table, which add a row to it or take one off. On a computer they are small and at the right. On a
 * phone they are one white bar as wide as the table, tall enough for a thumb.
 */
import { Button, Divider, Paper, Stack } from '@mui/material';
import type { ReactElement } from 'react';
import useMobileLayout from '@/hooks/useMobileLayout';

interface TableAction {
    label: string;
    icon: ReactElement;
    isDisabled?: boolean;
    onClick: () => void;
}

export interface TableButtonsProps {
    actions: readonly TableAction[];
}

export default function TableButtons({ actions }: TableButtonsProps) {
    const isMobileDevice = useMobileLayout() !== null;

    const buttons = actions.map(({ label, icon, isDisabled, onClick }) => (
        <Button
            key={label}
            size='small'
            variant={isMobileDevice ? 'text' : 'outlined'}
            fullWidth={isMobileDevice}
            startIcon={icon}
            disabled={isDisabled}
            onClick={onClick}
            // With the bar's border, as tall as the bars above the table.
            sx={isMobileDevice ? { height: 38 } : undefined}
        >
            {label}
        </Button>
    ));

    if (isMobileDevice) {
        return (
            <Paper variant='outlined' sx={{ mt: 1 }}>
                <Stack direction='row' divider={<Divider orientation='vertical' flexItem />}>
                    {buttons}
                </Stack>
            </Paper>
        );
    }

    return (
        <Stack direction='row' spacing={1} sx={{ justifyContent: 'flex-end', mt: 1 }}>
            {buttons}
        </Stack>
    );
}
