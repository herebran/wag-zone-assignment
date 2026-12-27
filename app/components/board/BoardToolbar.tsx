/**
 * The controls above the sheet: the board's date, the list of saved boards, the zones in use, undo and redo, the button
 * that generates boards from a schedule, and the Board actions menu, which copies another day over the board, clears
 * it or deletes it.
 */
import {
    Button,
    ButtonGroup,
    Divider,
    ListItemIcon,
    ListItemText,
    Menu,
    MenuItem,
    Paper,
    Stack,
    TextField,
} from '@mui/material';
import {
    IconArrowBackUp,
    IconArrowForwardUp,
    IconChevronDown,
    IconCopy,
    IconEraser,
    IconTrash,
    IconWand,
} from '@tabler/icons-react';
import { bindMenu, bindTrigger, usePopupState } from 'material-ui-popup-state/hooks';
import { useSnackbar } from 'notistack';
import { useId, useState } from 'react';
import BoardDatePicker from '@/components/board/BoardDatePicker';
import CopyBoardDialog from '@/components/board/CopyBoardDialog';
import ScheduleDialog from '@/components/board/ScheduleDialog';
import ZonesMenu from '@/components/board/ZonesMenu';
import ConfirmDialog from '@/components/elements/ConfirmDialog';
import usePharmacy from '@/hooks/usePharmacy';
import usePharmacyState from '@/hooks/usePharmacyState';
import { formatBoardDate } from '@/lib/dates';

/** How many saved boards the lists show, newest first. Older ones are reached by date. */
const LISTED_BOARD_COUNT = 60;

export default function BoardToolbar() {
    const pharmacy = usePharmacy();
    const { enqueueSnackbar } = useSnackbar();
    const boardDate = usePharmacyState((state) => state.boardDate);
    const isBoardSaved = usePharmacyState((state) => state.isBoardSaved);
    const savedBoardDates = usePharmacyState((state) => state.savedBoardDates);
    const canUndo = usePharmacyState((state) => state.canUndo);
    const canRedo = usePharmacyState((state) => state.canRedo);
    const [openDialog, setOpenDialog] = useState<'clear' | 'delete' | 'copy' | 'schedule' | null>(null);
    const actionsButtonId = useId();
    const actionsMenu = usePopupState({ variant: 'popover', popupId: useId() });

    const closeDialog = () => setOpenDialog(null);

    // Always list the open day's board, even when it is too old for the list, so the list can show it as selected.
    const listedDates = savedBoardDates.slice(0, LISTED_BOARD_COUNT);
    if (isBoardSaved && !listedDates.includes(boardDate)) {
        listedDates.push(boardDate);
    }
    const copySourceDates = savedBoardDates.filter((date) => date !== boardDate).slice(0, LISTED_BOARD_COUNT);

    const openCopyDialog = () => {
        actionsMenu.close();
        if (copySourceDates.length === 0) {
            enqueueSnackbar('There are no other saved boards to copy from yet.', { variant: 'error' });
            return;
        }

        setOpenDialog('copy');
    };

    const openClearDialog = () => {
        actionsMenu.close();
        setOpenDialog('clear');
    };

    const openDeleteDialog = () => {
        actionsMenu.close();
        setOpenDialog('delete');
    };

    const clearBoard = () => {
        pharmacy.clearBoard();
        enqueueSnackbar('Board cleared');
    };

    const deleteBoard = () => {
        pharmacy.deleteBoard();
        enqueueSnackbar('Board deleted');
    };

    return (
        <Paper variant='outlined' sx={{ p: 1.5 }}>
            <Stack
                direction='row'
                spacing={1.25}
                useFlexGap
                // Make the buttons as tall as the fields next to them.
                sx={{ flexWrap: 'wrap', alignItems: 'center', '& .MuiButton-root': { height: 40 } }}
            >
                <BoardDatePicker />
                <TextField
                    select
                    size='small'
                    label='Saved boards'
                    value={isBoardSaved ? boardDate : ''}
                    disabled={listedDates.length === 0}
                    onChange={(event) => pharmacy.openBoard(event.target.value)}
                    slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}
                    sx={{ width: 210 }}
                >
                    <MenuItem value='' disabled>
                        {listedDates.length === 0 ? 'None yet' : 'Pick a saved board'}
                    </MenuItem>
                    {listedDates.map((date) => (
                        <MenuItem key={date} value={date}>
                            {formatBoardDate(date)}
                        </MenuItem>
                    ))}
                </TextField>
                <ZonesMenu />
                <Divider orientation='vertical' flexItem sx={{ display: { xs: 'none', lg: 'block' } }} />
                <ButtonGroup variant='outlined' aria-label='Undo and redo'>
                    <Button
                        disabled={!canUndo}
                        aria-label='Undo'
                        title='Undo (Ctrl+Z)'
                        aria-keyshortcuts='Control+Z'
                        onClick={pharmacy.undo}
                        sx={{ minWidth: 40, px: 1 }}
                    >
                        <IconArrowBackUp size={20} />
                    </Button>
                    <Button
                        disabled={!canRedo}
                        aria-label='Redo'
                        title='Redo (Ctrl+Y)'
                        aria-keyshortcuts='Control+Y'
                        onClick={pharmacy.redo}
                        sx={{ minWidth: 40, px: 1 }}
                    >
                        <IconArrowForwardUp size={20} />
                    </Button>
                </ButtonGroup>
                <Stack direction='row' spacing={1.25} useFlexGap sx={{ ml: { lg: 'auto' }, flexWrap: 'wrap' }}>
                    <Button variant='contained' startIcon={<IconWand />} onClick={() => setOpenDialog('schedule')}>
                        Generate from schedule…
                    </Button>
                    <Button
                        id={actionsButtonId}
                        variant='outlined'
                        endIcon={<IconChevronDown />}
                        {...bindTrigger(actionsMenu)}
                    >
                        Board actions
                    </Button>
                </Stack>
            </Stack>

            <Menu
                {...bindMenu(actionsMenu)}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                slotProps={{ list: { 'aria-labelledby': actionsButtonId } }}
            >
                <MenuItem onClick={openCopyDialog}>
                    <ListItemIcon>
                        <IconCopy size={20} />
                    </ListItemIcon>
                    <ListItemText primary='Copy from…' />
                </MenuItem>
                <MenuItem onClick={openClearDialog}>
                    <ListItemIcon>
                        <IconEraser size={20} />
                    </ListItemIcon>
                    <ListItemText primary='Clear board' />
                </MenuItem>
                <Divider />
                <MenuItem disabled={!isBoardSaved} onClick={openDeleteDialog} sx={{ color: 'error.main' }}>
                    <ListItemIcon sx={{ color: 'inherit' }}>
                        <IconTrash size={20} />
                    </ListItemIcon>
                    <ListItemText primary='Delete this board' />
                </MenuItem>
            </Menu>

            <ConfirmDialog
                isOpen={openDialog === 'clear'}
                title='Clear this board?'
                confirmLabel='Clear board'
                onConfirm={clearBoard}
                onClose={closeDialog}
            >
                Every time, assignment, number and note on this board is taken off. You can undo this with Ctrl+Z.
            </ConfirmDialog>
            <ConfirmDialog
                isOpen={openDialog === 'delete'}
                title='Delete this board?'
                confirmLabel='Delete board'
                isDestructive
                onConfirm={deleteBoard}
                onClose={closeDialog}
            >
                The saved board for {formatBoardDate(boardDate)} is deleted for good. This cannot be undone.
            </ConfirmDialog>
            {openDialog === 'copy' && <CopyBoardDialog sourceDates={copySourceDates} onClose={closeDialog} />}
            {openDialog === 'schedule' && <ScheduleDialog onClose={closeDialog} />}
        </Paper>
    );
}
