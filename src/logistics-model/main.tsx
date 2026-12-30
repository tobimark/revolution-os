import { FeatureDraftProvider } from '../features/digital-twin/state/featureDrafts';
import { createRoot } from 'react-dom/client';
import App from './App';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import '@fontsource/barlow-condensed/500.css';
import '../features/digital-twin/ui/tokens.css';
import './styles.css';
import '../features/digital-twin/shell/workspace.css';
import '../features/digital-twin/inventory/inventory.css';
import '../features/digital-twin/data/data.css';
import '../features/digital-twin/planning/planning.css';
import '../features/digital-twin/simulation/simulation.css';
import '../features/digital-twin/demo/showcase.css';

createRoot(document.getElementById('root')!).render(<FeatureDraftProvider><App /></FeatureDraftProvider>);
