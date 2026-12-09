import React from 'react';
import { Compass } from 'lucide-react';
import { LaneCardConfig } from './laneTypes';
import { LaneVialCard } from './LaneVialCard';
import { VialDisplayMode } from '../../../services/storage/userSettings';

export interface LaneVialsSectionProps {
  lanesConfig: LaneCardConfig[];
  totalTrackedGames: number;
  vialDisplayMode: VialDisplayMode;
}

export const LaneVialsSection: React.FC<LaneVialsSectionProps> = ({
  lanesConfig,
  totalTrackedGames,
  vialDisplayMode,
}) => {
  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <Compass className="w-4 h-4 text-deadlock-accent" />
        <h3 className="text-xs font-bold uppercase tracking-wider text-deadlock-steam">
          Lane Performance & Outcome Vials
        </h3>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {lanesConfig.map((laneConf) => (
          <LaneVialCard
            key={laneConf.key}
            laneConfig={laneConf}
            totalTrackedGames={totalTrackedGames}
            displayMode={vialDisplayMode}
          />
        ))}
      </div>
    </div>
  );
};
