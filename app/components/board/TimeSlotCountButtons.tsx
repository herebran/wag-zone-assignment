/**
 * The buttons under the zone grid that add a time slot at its end and take the last one off.
 */
import { Button, Stack } from '@mui/material';
import { IconMinus, IconPlus } from '@tabler/icons-react';
import usePharmacy from '@/hooks/usePharmacy';
import usePharmacyState from '@/hooks/usePharmacyState';
import { addTimeSlot, removeLastTimeSlot } from '@/lib/board';

export default function TimeSlotCountButtons() {
    const pharmacy = usePharmacy();
    const timeSlotCount = usePharmacyState((state) => state.board.timeSlots.length);

    return (
        <Stack direction='row' spacing={1} sx={{ justifyContent: 'flex-end', mt: 1 }}>
            <Button
                size='small'
                variant='outlined'
                startIcon={<IconPlus />}
                onClick={() => pharmacy.changeBoard(addTimeSlot)}
            >
                Add time slot
            </Button>
            <Button
                size='small'
                variant='outlined'
                startIcon={<IconMinus />}
                disabled={timeSlotCount <= 1}
                onClick={() => pharmacy.changeBoard(removeLastTimeSlot)}
            >
                Remove last
            </Button>
        </Stack>
    );
}
