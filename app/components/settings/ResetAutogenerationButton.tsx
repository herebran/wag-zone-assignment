import { Button } from '@mui/material';
import { IconRestore } from '@tabler/icons-react';
import { useSnackbar } from 'notistack';
import usePharmacy from '@/hooks/usePharmacy';
import usePharmacyState from '@/hooks/usePharmacyState';
import { DEFAULT_SETTINGS } from '@/lib/settings';

/**
 * Puts all of "Board generation" back to the defaults. It sits in the panel's header, since it resets the whole panel,
 * and is greyed out while nothing differs from them.
 */
export default function ResetAutogenerationButton() {
    const pharmacy = usePharmacy();
    const { enqueueSnackbar } = useSnackbar();
    const autogeneration = usePharmacyState((state) => state.settings.autogeneration);

    const isDefault = JSON.stringify(autogeneration) === JSON.stringify(DEFAULT_SETTINGS.autogeneration);

    const restoreDefaults = () => {
        pharmacy.updateSettings({ autogeneration: DEFAULT_SETTINGS.autogeneration });
        enqueueSnackbar('Defaults restored');
    };

    return (
        <Button
            variant='outlined'
            size='small'
            startIcon={<IconRestore />}
            disabled={isDefault}
            onClick={restoreDefaults}
        >
            Reset to defaults
        </Button>
    );
}
