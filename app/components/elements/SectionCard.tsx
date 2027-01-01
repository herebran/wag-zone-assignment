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

    /** True for an action too wide to share the row with the description on an upright phone. It goes under it there. */
    hasWideAction?: boolean;

    /** Grows to the bottom of its column, so cards side by side end level. */
    shouldFill?: boolean;

    /** Left out of a panel whose only controls are its action. */
    children?: ReactNode;
}

export default function SectionCard({
    title,
    description,
    action,
    hasWideAction = false,
    shouldFill = false,
    children,
}: SectionCardProps) {
    return (
        <Card variant='outlined' component='section' sx={{ flexGrow: shouldFill ? 1 : 0 }}>
            <CardHeader
                title={title}
                subheader={description}
                action={action}
                sx={hasWideAction ? { flexWrap: { xs: 'wrap', sm: 'nowrap' } } : undefined}
                slotProps={{
                    content: hasWideAction ? { sx: { flexBasis: { xs: '100%', sm: 'auto' } } } : undefined,
                    title: { variant: 'subtitle1', component: 'h2', sx: { fontWeight: 700 } },
                    subheader: { variant: 'body2' },
                    action: {
                        sx: hasWideAction
                            ? {
                                  m: 0,
                                  mt: { xs: 1.25, sm: 0 },
                                  ml: { xs: 0, sm: 2 },
                                  width: { xs: '100%', sm: 'auto' },
                                  alignSelf: 'center',
                              }
                            : { m: 0, ml: 2, alignSelf: 'center' },
                    },
                }}
            />
            {children && (
                <>
                    <Divider />
                    {/* What is inside can go by the card's width (`'@440'` in `sx`), not the screen's. */}
                    <CardContent sx={{ containerType: 'inline-size' }}>{children}</CardContent>
                </>
            )}
        </Card>
    );
}
