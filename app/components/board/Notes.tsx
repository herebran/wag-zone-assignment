/**
 * Other notes and priorities: what needs doing, when, and who does it. The sheet's printed rows come first, with a
 * fixed "what". The pharmacy can add its own rows below them and remove them again.
 */
import {
    Box,
    IconButton,
    inputBaseClasses,
    Stack,
    Table,
    TableBody,
    TableCell,
    tableCellClasses,
    TableHead,
    TableRow,
    Typography,
} from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';
import { IconPlus, IconX } from '@tabler/icons-react';
import { memo } from 'react';
import AssignmentCell from '@/components/board/AssignmentCell';
import SheetInput from '@/components/board/SheetInput';
import { SECTION_TABLE_STYLES } from '@/components/board/sheetStyles';
import TableButtons from '@/components/board/TableButtons';
import useMobileLayout from '@/hooks/useMobileLayout';
import usePharmacy from '@/hooks/usePharmacy';
import { addNote, removeNote, setNoteText } from '@/lib/board';
import type { Note } from '@/lib/records';

/**
 * On a phone the button takes the whole height at the end of the cell, so a thumb can hit it. It stops just short
 * of the note's text, because a tap on the text is there to change it.
 */
const MOBILE_REMOVE_BUTTON = {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    py: 0,
    pl: 1,
    pr: { xs: 0.75, sm: 1.25 },
    borderRadius: 0,
} satisfies SxProps<Theme>;

/** The room the text leaves for the button's icon. */
const MOBILE_REMOVE_ROOM = { xs: 'calc(0.9rem + 10px)', sm: 'calc(0.9rem + 8px)' };

/**
 * How wide the columns are. On an upright phone "Exception counts", the longest task, just fits on one line, and so does
 * "Opening" under When. Who gets the rest. A screen under 360 pixels has no room for that, so the task takes two lines.
 */
const WHAT_COLUMN = {
    width: '32%',
    '@media (min-width: 360px) and (max-width: 599.95px)': { width: 117 },
} satisfies SxProps<Theme>;
const WHEN_COLUMN = { width: { xs: '26%', sm: '22%' }, minWidth: { xs: 80, sm: 0 } } satisfies SxProps<Theme>;

/** Low rows, all as tall as one with a name in it. An upright phone has taller ones, for a thumb. */
const COMPACT_ROWS = {
    [`& .${tableCellClasses.body}`]: { height: 29, py: 0.25 },
} satisfies SxProps<Theme>;

/** A phone on its side has little height. A field there has room of its own above and below its text, so that goes too. */
const LANDSCAPE_ROWS = {
    [`& .${tableCellClasses.root}`]: { py: 0.25 },
    [`& .${inputBaseClasses.multiline}`]: { py: 0 },
    '& tbody button': { minHeight: 28 },
} satisfies SxProps<Theme>;

export interface NotesProps {
    notes: readonly Note[];
}

function Notes({ notes }: NotesProps) {
    const pharmacy = usePharmacy();
    const mobileLayout = useMobileLayout();
    const isMobileDevice = mobileLayout !== null;

    const setText = (noteIndex: number, field: 'what' | 'when', text: string) => {
        pharmacy.changeBoard((board) => setNoteText(board, noteIndex, field, text), `note:${noteIndex}:${field}`);
    };

    return (
        <Box component='section'>
            <Typography variant='sheetSection' sx={{ mb: 1 }}>
                Other notes and priorities:
            </Typography>
            <Table
                size='small'
                aria-label='Other notes and priorities'
                sx={[
                    SECTION_TABLE_STYLES,
                    { [`& .${tableCellClasses.root}`]: { pl: { xs: 0.5, sm: 1 }, pr: { xs: 0.25, sm: 1 } } },
                    mobileLayout === null && COMPACT_ROWS,
                    mobileLayout === 'landscape' && LANDSCAPE_ROWS,
                ]}
            >
                <TableHead>
                    <TableRow>
                        <TableCell sx={WHAT_COLUMN}>What:</TableCell>
                        <TableCell sx={WHEN_COLUMN}>When:</TableCell>
                        <TableCell>Who:</TableCell>
                    </TableRow>
                </TableHead>
                <TableBody>
                    {notes.map((note, noteIndex) => {
                        const noteName = note.what.trim() || `note ${noteIndex + 1}`;

                        return (
                            // oxlint-disable-next-line react/no-array-index-key -- a note has no id, only its place in the list
                            <TableRow key={noteIndex}>
                                {note.isFixed ? (
                                    <TableCell component='th' scope='row'>
                                        {note.what}
                                    </TableCell>
                                ) : (
                                    <TableCell sx={{ position: 'relative' }}>
                                        <Stack
                                            direction='row'
                                            spacing={0.5}
                                            sx={{ alignItems: 'center', pr: isMobileDevice ? MOBILE_REMOVE_ROOM : 0 }}
                                        >
                                            <SheetInput
                                                label={`What, note ${noteIndex + 1}`}
                                                placeholder='Add task…'
                                                value={note.what}
                                                onChange={(text) => setText(noteIndex, 'what', text)}
                                            />
                                            <IconButton
                                                size='small'
                                                aria-label={`Remove ${noteName}`}
                                                onClick={() =>
                                                    pharmacy.changeBoard((board) => removeNote(board, noteIndex))
                                                }
                                                sx={[
                                                    { p: 0.25, fontSize: '0.9rem' },
                                                    isMobileDevice && MOBILE_REMOVE_BUTTON,
                                                ]}
                                            >
                                                <IconX />
                                            </IconButton>
                                        </Stack>
                                    </TableCell>
                                )}
                                <TableCell>
                                    <SheetInput
                                        label={`When, ${noteName}`}
                                        placeholder='When'
                                        value={note.when}
                                        onChange={(text) => setText(noteIndex, 'when', text)}
                                    />
                                </TableCell>
                                <TableCell sx={{ position: 'relative' }}>
                                    <AssignmentCell
                                        target={{ kind: 'note', noteIndex }}
                                        technicianIds={note.technicianIds}
                                        isForEveryone={note.isForEveryone}
                                        label={noteName}
                                    />
                                </TableCell>
                            </TableRow>
                        );
                    })}
                </TableBody>
            </Table>
            <TableButtons
                actions={[{ label: 'Add row', icon: <IconPlus />, onClick: () => pharmacy.changeBoard(addNote) }]}
            />
        </Box>
    );
}

export default memo(Notes);
