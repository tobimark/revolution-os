import type { ComponentProps } from 'react';
import { BusinessFlowPanel } from '../../../logistics-model/BusinessFlowPanel';
export function BusinessEventDrawer(props: ComponentProps<typeof BusinessFlowPanel>) {
 return <BusinessFlowPanel {...props} expanded />;
}
