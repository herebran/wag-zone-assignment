/**
 * A titled panel on the Team Members and Settings tabs: a title, a line saying what the panel is for, and its controls.
 */
import { Card, CardContent, CardHeader, Divider } from '@mui/material';
import type { ReactNode } from 'react';

export interface SectionCardProps {
    title: string;

    /** Shown under the title. Says what the panel's controls do. */
    description?: ReactNode;

    /** On the right of the title: a button for the whole panel, or a count. */
    action?: ReactNode;
    children: ReactNode;
}

export default function SectionCard({ title, description, action, children }: SectionCardProps) {
    return (
        <Card variant='outlined' component='section'>
            <CardHeader
                title={title}
                subheader={description}
                action={action}
                slotProps={{
                    title: { variant: 'subtitle1', component: 'h2', sx: { fontWeight: 700 } },
                    subheader: { variant: 'body2' },
                    action: { sx: { m: 0, ml: 2, alignSelf: 'center' } },
                }}
            />
            <Divider />
            <CardContent>{children}</CardContent>
        </Card>
    );
}
