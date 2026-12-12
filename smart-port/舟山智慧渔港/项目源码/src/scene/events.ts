import { useMemo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import { entityEvent, useUI } from '../store';
import type { EntityKind } from '../types';

export function useEntityEvents(kind: EntityKind, id: string) {
  const setHover = useUI((s) => s.setHover);
  const select = useUI((s) => s.select);
  const focusEntity = useUI((s) => s.focusEntity);
  return useMemo(
    () => ({
      onPointerOver: (e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        entityEvent.t = performance.now();
        setHover({ kind, id });
      },
      onPointerOut: (e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        if (useUI.getState().hover?.id === id) setHover(null);
      },
      onClick: (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        entityEvent.t = performance.now();
        if (e.delta < 5) select({ kind, id });
      },
      onDoubleClick: (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        entityEvent.t = performance.now();
        focusEntity(kind, id);
      },
    }),
    [kind, id, setHover, select, focusEntity],
  );
}
