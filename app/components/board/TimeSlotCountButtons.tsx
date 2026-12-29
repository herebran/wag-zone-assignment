/**
 * The buttons under the zone grid that add a time slot at its end and take the last one off.
 */
import { IconMinus, IconPlus } from '@tabler/icons-react';
import TableButtons from '@/components/board/TableButtons';
import usePharmacy from '@/hooks/usePharmacy';
import usePharmacyState from '@/hooks/usePharmacyState';
import { addTimeSlot, removeLastTimeSlot } from '@/lib/board';

export default function TimeSlotCountButtons() {
    const pharmacy = usePharmacy();
    const timeSlotCount = usePharmacyState((state) => state.board.timeSlots.length);

    return (
        <TableButtons
            actions={[
                {
                    label: 'Add time slot',
                    icon: <IconPlus />,
                    onClick: () => pharmacy.changeBoard(addTimeSlot),
                },
                {
                    label: 'Remove last',
                    icon: <IconMinus />,
                    isDisabled: timeSlotCount <= 1,
                    onClick: () => pharmacy.changeBoard(removeLastTimeSlot),
                },
            ]}
        />
    );
}
