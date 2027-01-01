/**
 * Other notes and priorities: what needs doing, when, and who does it. The sheet's printed rows come first, with a
 * fixed "what". The pharmacy can add its own rows below them and remove them again.
 */
import {
    Box,
    IconButton,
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
const MOBILE_REMOVE_ROOM = 'calc(0.9rem + 8px)';

export interface NotesProps {
    notes: readonly Note[];
}

function Notes({ notes }: NotesProps) {
    const pharmacy = usePharmacy();
    const isMobileDevice = useMobileLayout() !== null;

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
                sx={[SECTION_TABLE_STYLES, { [`& .${tableCellClasses.root}`]: { px: { xs: 0.5, sm: 1 } } }]}
            >
                <TableHead>
                    <TableRow>
                        <TableCell sx={{ width: { xs: '32%', sm: '34%' } }}>What:</TableCell>
                        <TableCell sx={{ width: { xs: '31%', sm: '26%' } }}>When:</TableCell>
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
                                                placeholder='add a task…'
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
                                        placeholder='when'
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
