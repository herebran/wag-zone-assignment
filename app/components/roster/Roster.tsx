/**
 * The Team Members tab: the pharmacy's roster. Anyone on it can be assigned on the board. Each has a role, and can have
 * an abbreviation for the board's cells.
 */
import {
    Button,
    Chip,
    IconButton,
    MenuItem,
    Paper,
    Select,
    Stack,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    Typography,
} from '@mui/material';
import { IconEdit, IconTrash } from '@tabler/icons-react';
import { useSnackbar } from 'notistack';
import { useState, type ReactElement } from 'react';
import ConfirmDialog from '@/components/elements/ConfirmDialog';
import SectionCard from '@/components/elements/SectionCard';
import AddTechnicianForm from '@/components/roster/AddTechnicianForm';
import EditTechnicianDialog from '@/components/roster/EditTechnicianDialog';
import useMobileLayout from '@/hooks/useMobileLayout';
import usePharmacy from '@/hooks/usePharmacy';
import usePharmacyState from '@/hooks/usePharmacyState';
import { formatFullName, ROLES } from '@/lib/names';
import type { RosterOrder, Technician } from '@/lib/records';
import { formatCount } from '@/lib/words';
import { FIXED_WIDTH_FONT, SHEET_COLORS } from '@/theme';

export default function Roster() {
    const pharmacy = usePharmacy();
    const { enqueueSnackbar } = useSnackbar();
    const technicians = usePharmacyState((state) => state.technicians);
    const rosterOrder = usePharmacyState((state) => state.settings.rosterOrder);
    const [editedTechnician, setEditedTechnician] = useState<Technician | null>(null);

    // Kept apart from the open flag, so the dialog still shows the name while it closes.
    const [technicianToDelete, setTechnicianToDelete] = useState<Technician | null>(null);
    const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);

    const askToDelete = (technician: Technician) => {
        setTechnicianToDelete(technician);
        setIsConfirmingDelete(true);
    };

    const deleteTechnician = () => {
        if (technicianToDelete) {
            pharmacy.deleteTechnician(technicianToDelete.id);
            enqueueSnackbar('Deleted');
        }
    };

    return (
        <SectionCard
            title='Pharmacy roster'
            description='Team members available to assign on the board.'
            action={
                technicians.length > 0 && (
                    <Chip size='small' variant='outlined' label={formatCount(technicians.length, 'team member')} />
                )
            }
        >
            <AddTechnicianForm />
            {technicians.length === 0 ? (
                <Typography color='textSecondary' sx={{ py: 3.5, textAlign: 'center' }}>
                    No team members yet. Add your team above, or use "Generate from schedule" on the Zone Board tab.
                </Typography>
            ) : (
                <Paper variant='outlined' sx={{ overflow: 'hidden' }}>
                    <TableContainer>
                        <Table
                            size='small'
                            aria-label='Pharmacy roster'
                            sx={{
                                '& tbody tr:last-of-type td': { borderBottom: 0 },
                                '& th, & td': { px: { xs: 1, sm: 2 } },
                            }}
                        >
                            <TableHead>
                                <TableRow
                                    sx={{
                                        bgcolor: SHEET_COLORS.labelCell,
                                        '& th': {
                                            color: 'text.secondary',
                                            fontSize: '0.72rem',
                                            fontWeight: 700,
                                            letterSpacing: '0.04em',
                                            textTransform: 'uppercase',
                                            py: 1,
                                        },
                                    }}
                                >
                                    <TableCell sx={{ width: '40%' }}>Name</TableCell>
                                    <TableCell sx={{ width: '16%' }}>Abbr.</TableCell>
                                    <TableCell sx={{ width: '18%' }}>Role</TableCell>
                                    <TableCell />
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {technicians.map((technician) => (
                                    <TableRow key={technician.id} hover>
                                        <TableCell>
                                            <RosterName technician={technician} rosterOrder={rosterOrder} />
                                        </TableCell>
                                        <TableCell>
                                            {/* Left empty when there is none, so the list never shows what the edit dialog lacks. */}
                                            {technician.abbreviation !== '' && (
                                                <Chip
                                                    size='small'
                                                    variant='outlined'
                                                    color='primary'
                                                    label={technician.abbreviation}
                                                    sx={{
                                                        minWidth: 44,
                                                        borderRadius: 1,
                                                        fontFamily: FIXED_WIDTH_FONT,
                                                        fontWeight: 700,
                                                    }}
                                                />
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            <Select
                                                size='small'
                                                fullWidth
                                                value={technician.role}
                                                onChange={(event) =>
                                                    pharmacy.setTechnicianRole(technician.id, event.target.value)
                                                }
                                                inputProps={{ 'aria-label': `Role of ${formatFullName(technician)}` }}
                                                sx={{ maxWidth: 170, fontSize: '0.875rem' }}
                                            >
                                                {listRoles(technician.role).map((role) => (
                                                    <MenuItem key={role} value={role}>
                                                        {role}
                                                    </MenuItem>
                                                ))}
                                            </Select>
                                        </TableCell>
                                        <TableCell>
                                            <Stack
                                                direction='row'
                                                spacing={{ xs: 0, sm: 1 }}
                                                sx={{ justifyContent: 'flex-end' }}
                                            >
                                                <RowAction
                                                    label='Edit'
                                                    name={formatFullName(technician)}
                                                    icon={<IconEdit />}
                                                    color='primary'
                                                    onClick={() => setEditedTechnician(technician)}
                                                />
                                                <RowAction
                                                    label='Delete'
                                                    name={formatFullName(technician)}
                                                    icon={<IconTrash />}
                                                    color='error'
                                                    onClick={() => askToDelete(technician)}
                                                />
                                            </Stack>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </TableContainer>
                </Paper>
            )}

            {editedTechnician && (
                <EditTechnicianDialog technician={editedTechnician} onClose={() => setEditedTechnician(null)} />
            )}
            <ConfirmDialog
                isOpen={isConfirmingDelete}
                title='Delete this team member?'
                confirmLabel='Delete'
                isDestructive
                onConfirm={deleteTechnician}
                onClose={() => setIsConfirmingDelete(false)}
            >
                {technicianToDelete && formatFullName(technicianToDelete)} is taken off the roster. The boards that
                assigned them will show them as "removed".
            </ConfirmDialog>
        </SectionCard>
    );
}

/**
 * The roles to pick from. A role from a backup that is not on the list is added, so the technician keeps it until
 * another is picked.
 */
function listRoles(currentRole: string): readonly string[] {
    return ROLES.includes(currentRole) ? ROLES : [...ROLES, currentRole];
}

interface RowActionProps {
    label: string;

    /** Whose row it is, for screen readers. */
    name: string;
    icon: ReactElement;
    color: 'primary' | 'error';
    onClick: () => void;
}

/**
 * A button at the end of a row. On an upright phone it is only its icon, so the row fits the screen.
 */
function RowAction({ label, name, icon, color, onClick }: RowActionProps) {
    const isNarrow = useMobileLayout() === 'portrait';

    if (isNarrow) {
        return (
            <IconButton color={color} aria-label={`${label} ${name}`} onClick={onClick}>
                {icon}
            </IconButton>
        );
    }

    return (
        <Button
            size='small'
            variant='outlined'
            color={color}
            startIcon={icon}
            aria-label={`${label} ${name}`}
            onClick={onClick}
        >
            {label}
        </Button>
    );
}

interface RosterNameProps {
    technician: Technician;
    rosterOrder: RosterOrder;
}

/**
 * A technician's name in the roster. The name the roster is sorted by comes first, in bold.
 */
function RosterName({ technician, rosterOrder }: RosterNameProps) {
    if (rosterOrder === 'lastName') {
        return (
            <>
                <strong>{technician.lastName}</strong>, {technician.firstName}
            </>
        );
    }

    return (
        <>
            <strong>{technician.firstName}</strong> {technician.lastName}
        </>
    );
}
