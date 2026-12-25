import { pairRun } from './modebots';

(['rampage', 'endless', 'rush'] as const).forEach(pairRun);
