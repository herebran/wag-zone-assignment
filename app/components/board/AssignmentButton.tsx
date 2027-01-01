/**
 * An assignment cell on a phone. The whole cell is one button, which opens the roster in a sheet with a box to tick for
 * each person. The names have no delete button of their own: on a phone it would be too small to hit, or to miss.
 */
import { Box, ButtonBase, Checkbox, Chip, Divider, FormControlLabel, FormGroup, Typography } from '@mui/material';
import { IconPlus } from '@tabler/icons-react';
import { useState } from 'react';
import type { AssignmentCellProps } from '@/components/board/AssignmentCell';
import BottomSheet from '@/components/elements/BottomSheet';
import usePharmacy from '@/hooks/usePharmacy';
import usePharmacyState from '@/hooks/usePharmacyState';
import { assignTechnician, EVERYONE_NAME, setNoteForEveryone, unassignTechnician } from '@/lib/board';
import { findTechnician, formatBoardName, formatRosterName } from '@/lib/names';
import { formatTimeRange } from '@/lib/times';

export type AssignmentButtonProps = AssignmentCellProps;

export default function AssignmentButton(props: AssignmentButtonProps) {
    const { target, technicianIds, isForEveryone = false, label, isLead = false } = props;
    const technicians = usePharmacyState((state) => state.technicians);
    const nameStyle = usePharmacyState((state) => state.settings.nameStyle);
    const clockFormat = usePharmacyState((state) => state.settings.clockFormat);
    const slot = usePharmacyState((state) =>
        target.kind === 'zone' ? state.board.timeSlots[target.slotIndex] : undefined
    );
    const [isOpen, setIsOpen] = useState(false);
    const isInGrid = target.kind === 'zone';

    const names = isForEveryone
        ? [EVERYONE_NAME]
        : technicianIds.map((technicianId) => formatBoardName(findTechnician(technicians, technicianId), nameStyle));

    return (
        <>
            <ButtonBase
                aria-haspopup='dialog'
                aria-label={names.length > 0 ? `${label}: ${names.join(', ')}` : `Assign a team member to ${label}`}
                onClick={() => setIsOpen(true)}
                sx={{
                    // Reach over the whole table cell, which is taller than the names when another cell in its row is.
                    position: 'static',
                    '&::after': { content: '""', position: 'absolute', inset: 0 },
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: isInGrid ? 'center' : 'flex-start',
                    gap: isInGrid ? 0.375 : 0.5,
                    width: '100%',
                    minHeight: isInGrid ? 22 : 32,
                }}
            >
                {names.map((name, index) => (
                    <Chip
                        key={technicianIds[index] ?? name}
                        component='span'
                        size='small'
                        variant='outlined'
                        color={isLead ? 'primary' : 'default'}
                        label={name}
                        sx={{
                            maxWidth: '100%',
                            height: isInGrid ? 22 : undefined,
                            bgcolor: 'background.paper',
                            fontSize: isInGrid ? '0.75rem' : undefined,
                            fontWeight: 700,
                            '& .MuiChip-label': { px: 0.75 },
                        }}
                    />
                ))}
                {names.length === 0 && <IconPlus size={16} opacity={0.5} />}
            </ButtonBase>
            <BottomSheet
                isOpen={isOpen}
                title={`Assign to ${label}`}
                description={slot && formatTimeRange(slot.startTime, slot.endTime, clockFormat, true)}
                onClose={() => setIsOpen(false)}
            >
                <AssignmentChoices {...props} />
            </BottomSheet>
        </>
    );
}

/**
 * The roster as boxes to tick, several at a time. Someone deleted from the roster who is still assigned here comes
 * first, so they can be taken off.
 */
function AssignmentChoices({ target, technicianIds, isForEveryone = false }: AssignmentCellProps) {
    const pharmacy = usePharmacy();
    const technicians = usePharmacyState((state) => state.technicians);
    const rosterOrder = usePharmacyState((state) => state.settings.rosterOrder);

    const removedIds = technicianIds.filter((technicianId) => !findTechnician(technicians, technicianId));

    const setAssigned = (technicianId: number, isAssigned: boolean) => {
        const change = isAssigned ? assignTechnician : unassignTechnician;
        pharmacy.changeBoard((board) => change(board, target, technicianId));
    };

    return (
        <Box>
            {target.kind === 'note' && (
                <>
                    <Choice
                        label={EVERYONE_NAME}
                        isChecked={isForEveryone}
                        onChange={(isChecked) =>
                            pharmacy.changeBoard((board) => setNoteForEveryone(board, target.noteIndex, isChecked))
                        }
                    />
                    <Divider />
                </>
            )}
            <FormGroup sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
                {removedIds.map((technicianId) => (
                    <Choice
                        key={technicianId}
                        label={formatBoardName(undefined, 'firstLast')}
                        isChecked
                        onChange={(isChecked) => setAssigned(technicianId, isChecked)}
                    />
                ))}
                {technicians.map((technician) => (
                    <Choice
                        key={technician.id}
                        label={formatRosterName(technician, rosterOrder)}
                        isChecked={technicianIds.includes(technician.id)}
                        onChange={(isChecked) => setAssigned(technician.id, isChecked)}
                    />
                ))}
            </FormGroup>
            {technicians.length === 0 && (
                <Typography color='textSecondary' sx={{ py: 2 }}>
                    No team members yet. Add them on the Team Members tab.
                </Typography>
            )}
        </Box>
    );
}

interface ChoiceProps {
    label: string;
    isChecked: boolean;
    onChange: (isChecked: boolean) => void;
}

function Choice({ label, isChecked, onChange }: ChoiceProps) {
    return (
        <FormControlLabel
            control={<Checkbox checked={isChecked} onChange={(event) => onChange(event.target.checked)} />}
            label={label}
            sx={{ minHeight: 48, mr: 0 }}
        />
    );
}
