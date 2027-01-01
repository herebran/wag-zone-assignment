/**
 * A panel that comes up from the bottom of a phone's screen, near the thumb: a title, a Done button and its controls.
 * What is picked in it is saved right away, so tapping outside closes it just as well as Done.
 */
import { Box, Button, Divider, Drawer, Stack, Typography } from '@mui/material';
import { useId, type ReactNode } from 'react';
import { SAFE_AREA } from '@/theme';

export interface BottomSheetProps {
    isOpen: boolean;
    title: string;

    /** A line under the title. */
    description?: string;
    children: ReactNode;
    onClose: () => void;
}

export default function BottomSheet({ isOpen, title, description, children, onClose }: BottomSheetProps) {
    const titleId = useId();

    return (
        <Drawer
            anchor='bottom'
            open={isOpen}
            onClose={onClose}
            slotProps={{
                paper: {
                    role: 'dialog',
                    'aria-modal': true,
                    'aria-labelledby': titleId,
                    sx: { maxWidth: 640, maxHeight: '85%', mx: 'auto', borderRadius: '12px 12px 0 0' },
                },
            }}
        >
            <Stack direction='row' spacing={2} sx={{ alignItems: 'center', px: 2, py: 1.25 }}>
                <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                    <Typography id={titleId} variant='subtitle1' component='h2' sx={{ fontWeight: 700 }}>
                        {title}
                    </Typography>
                    {description && (
                        <Typography variant='body2' color='textSecondary'>
                            {description}
                        </Typography>
                    )}
                </Box>
                <Button variant='contained' onClick={onClose}>
                    Done
                </Button>
            </Stack>
            <Divider />
            <Stack sx={{ overflowY: 'auto', px: 2, pt: 1, pb: `calc(12px + ${SAFE_AREA.bottom})` }}>{children}</Stack>
        </Drawer>
    );
}
