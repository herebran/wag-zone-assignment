/**
 * The Settings' card for backups: saves everything in the browser as a .json file, and restores from one. The browser
 * keeps the data on this device only, so a backup is how it is kept safe and moved to another one.
 */
import { Button, Stack } from '@mui/material';
import { IconFileDownload, IconFileUpload } from '@tabler/icons-react';
import { useSnackbar } from 'notistack';
import { useRef, useState, type ChangeEvent } from 'react';
import RestoreBackupDialog from '@/components/backup/RestoreBackupDialog';
import SectionCard from '@/components/elements/SectionCard';
import usePharmacy from '@/hooks/usePharmacy';
import { nameBackupFile, BackupError, readBackup, type Backup } from '@/lib/backup';
import { toIsoDate } from '@/lib/dates';
import { downloadText } from '@/lib/download';

export default function BackupCard() {
    const pharmacy = usePharmacy();
    const { enqueueSnackbar } = useSnackbar();
    const [backupToRestore, setBackupToRestore] = useState<Backup | null>(null);
    const fileInput = useRef<HTMLInputElement>(null);

    const downloadBackup = () => {
        const fileName = nameBackupFile(toIsoDate(pharmacy.now()));
        const text = JSON.stringify(pharmacy.createBackup(), null, 2);
        void downloadText(fileName, text, 'application/json').then((isSaved) => {
            if (isSaved) {
                enqueueSnackbar(`Backup saved as ${fileName}`);
            }
        });
    };

    const chooseFile = () => {
        fileInput.current?.click();
    };

    const readFile = (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];

        // Clear the field, so picking the same file again still counts as a change.
        event.target.value = '';
        if (!file) {
            return;
        }

        file.text().then(
            (text) => {
                try {
                    setBackupToRestore(readBackup(text));
                } catch (error) {
                    enqueueSnackbar(error instanceof BackupError ? error.message : 'That file could not be read.', {
                        variant: 'error',
                    });
                }
            },
            () => enqueueSnackbar('That file could not be read.', { variant: 'error' })
        );
    };

    const restoreBackup = () => {
        if (!backupToRestore) {
            return;
        }

        pharmacy.restoreBackup(backupToRestore);
        setBackupToRestore(null);
        enqueueSnackbar('Backup restored');
    };

    return (
        <>
            <SectionCard
                title='Backup & restore'
                description='Your roster, settings and boards are only in this browser. Save a backup to keep a copy or switch devices.'
                hasWideAction
                action={
                    // On an upright phone they are under the text, and share the row.
                    <Stack direction='row' spacing={1.25} sx={{ '& > button': { flex: { xs: 1, sm: 'none' } } }}>
                        <Button variant='contained' startIcon={<IconFileDownload />} onClick={downloadBackup}>
                            Save backup
                        </Button>
                        <Button variant='outlined' startIcon={<IconFileUpload />} onClick={chooseFile}>
                            Restore…
                        </Button>
                    </Stack>
                }
            />
            <input
                ref={fileInput}
                type='file'
                accept='.json,application/json'
                hidden
                aria-label='Backup file to restore'
                onChange={readFile}
            />
            {backupToRestore && (
                <RestoreBackupDialog
                    backup={backupToRestore}
                    onRestore={restoreBackup}
                    onClose={() => setBackupToRestore(null)}
                />
            )}
        </>
    );
}
