/**
 * The controls above the sheet: the board's date, the list of saved boards, the zones in use, undo and redo, the
 * buttons that copy another day over the board or generate boards from a schedule, and a menu that clears or deletes
 * the board. On a phone it is one bar: the date, undo and redo, and the menu, which has the rest in it.
 */
import {
    Button,
    ButtonGroup,
    buttonGroupClasses,
    Divider,
    dividerClasses,
    ListItemIcon,
    ListItemText,
    Menu,
    MenuItem,
    Paper,
    Stack,
    TextField,
} from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';
import {
    IconArrowBackUp,
    IconArrowForwardUp,
    IconCalendarSearch,
    IconChevronDown,
    IconColumns3,
    IconCopy,
    IconDotsVertical,
    IconEraser,
    IconTrash,
    IconWand,
} from '@tabler/icons-react';
import { bindMenu, bindTrigger, usePopupState, type PopupState } from 'material-ui-popup-state/hooks';
import { useSnackbar } from 'notistack';
import { useId, useState, type ReactElement } from 'react';
import BoardDatePicker from '@/components/board/BoardDatePicker';
import CopyBoardDialog from '@/components/board/CopyBoardDialog';
import ScheduleDialog from '@/components/board/ScheduleDialog';
import ZonesMenu from '@/components/board/ZonesMenu';
import ConfirmDialog from '@/components/elements/ConfirmDialog';
import useMobileLayout from '@/hooks/useMobileLayout';
import usePharmacy from '@/hooks/usePharmacy';
import usePharmacyState from '@/hooks/usePharmacyState';
import { formatBoardDate } from '@/lib/dates';
import { OPTIONAL_ZONES } from '@/lib/zones';

/** How many saved boards the lists show, newest first. Older ones are reached by date. */
const LISTED_BOARD_COUNT = 60;

/** Where the menu under the last button opens, and on a phone the lists that take its place. */
const MORE_MENU_PLACE = {
    anchorOrigin: { vertical: 'bottom', horizontal: 'right' },
    transformOrigin: { vertical: 'top', horizontal: 'right' },
} as const;

/** The most height a menu can have. Material UI leaves 96 pixels free, too much of a phone on its side. */
const FULL_MENU_HEIGHT = 'calc(100% - 32px)';

/** The menu on a phone on its side: tighter rows and lines, so that all of it shows. */
const LANDSCAPE_MENU_LIST = {
    py: 0.5,
    [`&& .${dividerClasses.root}`]: { my: 0.5 },
} satisfies SxProps<Theme>;

/** The controls in a row, on a computer. The buttons are as tall as the fields next to them. */
const ROW_STYLES = {
    flexWrap: 'wrap',
    alignItems: 'center',
    '& .MuiButton-root': { height: 40 },
} satisfies SxProps<Theme>;

/** The controls joined into one bar, on a phone. The bar is 40 pixels tall, two of them its border. */
const MOBILE_BAR_STYLES = {
    alignItems: 'center',
    '& .MuiButton-root, & .MuiPickersInputBase-root': { height: 38 },

    // The line between undo and redo, in the colour of the other lines.
    [`& .${buttonGroupClasses.root} .${buttonGroupClasses.grouped}.${buttonGroupClasses.firstButton}`]: {
        borderColor: 'divider',
    },
} satisfies SxProps<Theme>;

/** An action that is a button or a field on a computer, and in the menu on a phone. */
interface MobileAction {
    label: string;
    icon: ReactElement;
    isDisabled?: boolean;
    onClick: () => void;
}

export default function BoardToolbar() {
    const pharmacy = usePharmacy();
    const { enqueueSnackbar } = useSnackbar();
    const boardDate = usePharmacyState((state) => state.boardDate);
    const isBoardSaved = usePharmacyState((state) => state.isBoardSaved);
    const savedBoardDates = usePharmacyState((state) => state.savedBoardDates);
    const canUndo = usePharmacyState((state) => state.canUndo);
    const canRedo = usePharmacyState((state) => state.canRedo);
    const hiddenZones = usePharmacyState((state) => state.settings.hiddenZones);
    const mobileLayout = useMobileLayout();
    const isMobileDevice = mobileLayout !== null;
    const isLandscape = mobileLayout === 'landscape';
    const buttonVariant = isMobileDevice ? 'text' : 'outlined';
    const [openDialog, setOpenDialog] = useState<'clear' | 'delete' | 'copy' | 'schedule' | null>(null);
    const moreButtonId = useId();
    const moreMenu = usePopupState({ variant: 'popover', popupId: useId() });
    const zonesButtonId = useId();
    const zonesMenu = usePopupState({ variant: 'popover', popupId: useId() });
    const savedBoardsMenu = usePopupState({ variant: 'popover', popupId: useId() });

    const closeDialog = () => setOpenDialog(null);

    // Always list the open day's board, even when it is too old for the list, so the list can show it as selected.
    const listedDates = savedBoardDates.slice(0, LISTED_BOARD_COUNT);
    if (isBoardSaved && !listedDates.includes(boardDate)) {
        listedDates.push(boardDate);
    }
    const shownZoneCount = OPTIONAL_ZONES.filter((key) => !hiddenZones.includes(key)).length;
    const zonesLabel = `Zones ${shownZoneCount}/${OPTIONAL_ZONES.length}`;
    const copySourceDates = savedBoardDates.filter((date) => date !== boardDate).slice(0, LISTED_BOARD_COUNT);

    const openCopyDialog = () => {
        moreMenu.close();
        if (copySourceDates.length === 0) {
            enqueueSnackbar('There are no other saved boards to copy from yet.', { variant: 'error' });
            return;
        }

        setOpenDialog('copy');
    };

    const openScheduleDialog = () => {
        moreMenu.close();
        setOpenDialog('schedule');
    };

    // On a phone these two open from the menu, in its place under the same button.
    const openInPlaceOfMenu = (menu: PopupState) => {
        menu.open(moreMenu.anchorEl);
        moreMenu.close();
    };

    const openSavedBoard = (date: string) => {
        savedBoardsMenu.close();
        pharmacy.openBoard(date);
    };

    const openClearDialog = () => {
        moreMenu.close();
        setOpenDialog('clear');
    };

    const openDeleteDialog = () => {
        moreMenu.close();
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

    // What a phone's row has no room for.
    const mobileActions: MobileAction[] = [
        {
            label: 'Saved boards…',
            icon: <IconCalendarSearch size={20} />,
            isDisabled: listedDates.length === 0,
            onClick: () => openInPlaceOfMenu(savedBoardsMenu),
        },
        {
            label: `${zonesLabel}…`,
            icon: <IconColumns3 size={20} />,
            onClick: () => openInPlaceOfMenu(zonesMenu),
        },
        { label: 'Copy from…', icon: <IconCopy size={20} />, onClick: openCopyDialog },
        { label: 'Generate from schedule…', icon: <IconWand size={20} />, onClick: openScheduleDialog },
    ];

    return (
        <Paper variant='outlined' sx={isMobileDevice ? undefined : { p: 1.5 }}>
            <Stack
                direction='row'
                spacing={isMobileDevice ? 0 : 1.25}
                divider={isMobileDevice && <Divider orientation='vertical' flexItem />}
                useFlexGap
                sx={isMobileDevice ? MOBILE_BAR_STYLES : ROW_STYLES}
            >
                <BoardDatePicker />
                {!isMobileDevice && (
                    <>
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
                        <Button
                            id={zonesButtonId}
                            variant='outlined'
                            startIcon={<IconColumns3 />}
                            endIcon={<IconChevronDown />}
                            {...bindTrigger(zonesMenu)}
                        >
                            {zonesLabel}
                        </Button>
                        <Divider orientation='vertical' flexItem sx={{ display: { xs: 'none', lg: 'block' } }} />
                    </>
                )}
                <ButtonGroup variant={buttonVariant} aria-label='Undo and redo'>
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
                    {!isMobileDevice && (
                        <>
                            <Button variant='outlined' startIcon={<IconCopy />} onClick={openCopyDialog}>
                                Copy from…
                            </Button>
                            <Button variant='outlined' startIcon={<IconWand />} onClick={openScheduleDialog}>
                                Generate from schedule…
                            </Button>
                        </>
                    )}
                    <Button
                        id={moreButtonId}
                        variant={buttonVariant}
                        aria-label='More board actions'
                        title='More board actions'
                        {...bindTrigger(moreMenu)}
                        sx={{ minWidth: 40, px: 1 }}
                    >
                        <IconDotsVertical size={20} />
                    </Button>
                </Stack>
            </Stack>

            <Menu
                {...bindMenu(moreMenu)}
                {...MORE_MENU_PLACE}
                slotProps={{
                    paper: { sx: { maxHeight: FULL_MENU_HEIGHT } },
                    list: {
                        'aria-labelledby': moreButtonId,
                        dense: isLandscape,
                        sx: isLandscape ? LANDSCAPE_MENU_LIST : undefined,
                    },
                }}
            >
                {isMobileDevice &&
                    mobileActions.map(({ label, icon, isDisabled, onClick }) => (
                        <MenuItem key={label} disabled={isDisabled} onClick={onClick}>
                            <ListItemIcon>{icon}</ListItemIcon>
                            <ListItemText primary={label} />
                        </MenuItem>
                    ))}
                {isMobileDevice && <Divider />}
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
            <ZonesMenu menu={zonesMenu} buttonId={isMobileDevice ? moreButtonId : zonesButtonId} />
            <Menu
                {...bindMenu(savedBoardsMenu)}
                {...MORE_MENU_PLACE}
                slotProps={{
                    paper: { sx: { maxHeight: `min(360px, ${FULL_MENU_HEIGHT})` } },
                    list: { 'aria-label': 'Saved boards' },
                }}
            >
                {listedDates.map((date) => (
                    <MenuItem key={date} selected={date === boardDate} onClick={() => openSavedBoard(date)}>
                        {formatBoardDate(date)}
                    </MenuItem>
                ))}
            </Menu>

            <ConfirmDialog
                isOpen={openDialog === 'clear'}
                title='Clear this board?'
                confirmLabel='Clear board'
                onConfirm={clearBoard}
                onClose={closeDialog}
            >
                Every time, assignment, number and note on this board is taken off. You can undo this
                {isMobileDevice ? '.' : ' with Ctrl+Z.'}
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
