import { useMemo } from 'react';

import type { DatasetItem } from '@/types';

import { detectViewGroups } from '../utils';

export function useDatasetFields(datasetItems: DatasetItem[], viewKey: string) {
  const allFields = useMemo(() => {
    if (!datasetItems || datasetItems.length === 0) return [];
    const keySet = new Set<string>();
    datasetItems.forEach(it => {
      if (it.data && typeof it.data === 'object') {
        Object.keys(it.data as Record<string, unknown>).forEach(k => keySet.add(k));
      }
    });
    return Array.from(keySet);
  }, [datasetItems]);

  const viewGroups = useMemo(() => detectViewGroups(allFields), [allFields]);

  const visibleFields = useMemo(() => {
    if (viewKey === 'all') return allFields;
    if (viewKey === 'overview') {
      const topFields = allFields.filter(f => !f.includes('.') && !f.includes('_'));
      const groupFields = viewGroups.map(g => {
        const gfs = allFields.filter(f => f.startsWith(`${g.prefix  }.`) || f.startsWith(`${g.prefix  }_`));
        return gfs.slice(0, 2);
      }).flat();
      const overview = new Set([...topFields, ...groupFields]);
      return allFields.filter(f => overview.has(f));
    }
    const group = viewGroups.find(g => g.key === viewKey);
    if (group) {
      return allFields.filter(f => f.startsWith(`${group.prefix  }.`) || f.startsWith(`${group.prefix  }_`));
    }
    return allFields;
  }, [viewKey, allFields, viewGroups]);

  return { allFields, viewGroups, visibleFields };
}
