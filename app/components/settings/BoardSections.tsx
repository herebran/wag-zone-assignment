/**
 * The switches for the sections under the zone grid, for a pharmacy that does not use one. A section that is off is
 * left out of the board, the print and the export. What a board has in it is kept.
 */
import { Stack } from '@mui/material';
import SettingSwitch from '@/components/elements/SettingSwitch';
import usePharmacy from '@/hooks/usePharmacy';
import usePharmacyState from '@/hooks/usePharmacyState';
import type { Settings } from '@/lib/records';

interface Section {
    setting: 'hasPhlomometer' | 'hasIc3Calls' | 'hasNotes';
    name: string;
    description: string;
}

const SECTIONS: readonly Section[] = [
    { setting: 'hasPhlomometer', name: 'Phlomometer', description: 'F1 / F4 / FILL / REV threshold grid' },
    { setting: 'hasIc3Calls', name: 'Call for IC3', description: 'F1 / FILL threshold and assignment table' },
    { setting: 'hasNotes', name: 'Other notes and priorities', description: 'What / When / Who task list' },
];

export default function BoardSections() {
    const pharmacy = usePharmacy();
    const settings = usePharmacyState((state) => state.settings);

    const setSection = (setting: Section['setting'], isOn: boolean) => {
        const changes: Partial<Settings> = { [setting]: isOn };
        pharmacy.updateSettings(changes);
    };

    return (
        <Stack spacing={1.5}>
            {SECTIONS.map((section) => (
                <SettingSwitch
                    key={section.setting}
                    name={section.name}
                    description={section.description}
                    isOn={settings[section.setting]}
                    onChange={(isOn) => setSection(section.setting, isOn)}
                />
            ))}
        </Stack>
    );
}
